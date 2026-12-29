// How a model says where something is on a picture, for the computer tool. Shared by the app (app.js), the terminal
// (cli.js) and the tool itself (lib/computer).
//
// Vision models learned one of two ways: in the picture's own pixels (Claude, GPT, Qwen2.5-VL), or from 0 to 1000 in
// both directions, whatever the picture's size (Qwen3-VL and Qwen3.5, Gemma, Gemini, GLM-4.5V, InternVL). Asked for the
// other way, a model still answers in its own. Asked for pixels, the four local models tried on 18 buttons, boxes and
// menus clicked beside every one of them; with the same numbers read as 0 to 1000, qwen3.5 hit all 18. So the tool
// asks each model in the way it learned, and reads its numbers that way.
//
// A model that cannot see pictures gets the screen as text, with a number for every control, and points with those.

const THOUSAND = [
  /qwen[ _-]?2[ _-]?vl/, // (Qwen2.5-VL changed to pixels, Qwen3-VL changed back)
  /qwen[ _-]?3[ _-]?(?:vl|omni)/,
  /qwen[ _-]?3\.?[5-9](?!\d*b)/, // from Qwen3.5 on every model sees; Ollama calls the family qwen35
  /qwen[ _-]?[4-9](?!\d*b)/,
  /gemma[ _-]?(?:3n?|[4-9])(?!\d*b)/,
  /gemini/,
  /glm[ _-]?\d(?:\.\d)?v/,
  /intern[ _-]?(?:vl|s1)/,
  /minicpm[ _-]?[vo]/,
];

// 'px' or '1000'. The family is Ollama's name for what a model was built on, so a model with a name of its own counts
// like the one it was made from.
export function pointsOf(model) {
  const said = `${model?.name || ''} ${model?.label || ''} ${model?.family || ''}`.toLowerCase();
  return THOUSAND.some((re) => re.test(said)) ? '1000' : 'px';
}

// The sentence about coordinates in the tool's description, for each kind of model. 'list': it cannot see.
export const POINT_WORDS = {
  px: 'Coordinates are the pixels of your picture of the whole screen; a close-up has rulers in the same numbers.',
  1000: 'Coordinates go from 0 to 1000 in both directions, whatever the size of your newest picture: [0, 0] is its top left, [1000, 1000] its bottom right.',
  list: 'You get the screen as text: a number for every control, and the words between them.',
};
// The sentence about what comes back after an action: the screen as it is then, for a model that can look at it.
export const LOOK_WORDS = {
  px: 'Every action waits until the screen is still, tells what it changed and comes with a new picture of the whole screen: look at it before you go on. Take no screenshot after an action.',
  list: 'Every action waits until the screen is still and tells what it changed.',
};
// What a parameter says instead for a kind of model. Null: that model has no use for it.
const OTHER_WORDS = {
  1000: {
    coordinate: '[x, y] from 0 to 1000, without target or ref. For a place that is no control, like a spot in a picture.',
    region: 'zoom, measure: [x, y, width, height], 0 to 1000. window resize: the new box.',
    grid: null,
    marks: null,
  },
  list: { coordinate: null, region: null, scale: null, grid: null, marks: null, to: 'drag: [ref] of where to let go.' },
};

// What the tool has to know about the model that calls it (lib/computer): whether it sees pictures, how it counts on
// them, and whether it runs on this PC. The app and the terminal send it along with a call.
export const sightOf = (model, sees, local) => ({ sees: !!sees, points: pointsOf(model), local: !!local });

const made = new WeakMap(); // def -> Map(kind -> definition object): schema.js remembers its short form by the object
// The computer tool for one kind of model (def: the one in extra-tools.js, which is written for pixels).
export function computerDef(def, kind) {
  if (!def || !Object.hasOwn(OTHER_WORDS, kind)) return def;
  let byKind = made.get(def);
  if (!byKind) { byKind = new Map(); made.set(def, byKind); }
  let d = byKind.get(kind);
  if (d) return d;
  const wordsMap = OTHER_WORDS[kind];
  const properties = {};
  for (const [name, p] of Object.entries(def.parameters?.properties || {})) {
    const words = Object.hasOwn(wordsMap, name) ? wordsMap[name] : undefined;
    if (words === null) continue;
    properties[name] = words ? { ...p, description: words } : p;
  }
  const pointText = Object.hasOwn(POINT_WORDS, kind) ? POINT_WORDS[kind] : POINT_WORDS.px;
  const lookText = Object.hasOwn(LOOK_WORDS, kind) ? LOOK_WORDS[kind] : LOOK_WORDS.px;
  d = { ...def, description: String(def.description || '').replace(POINT_WORDS.px, pointText).replace(LOOK_WORDS.px, lookText), parameters: { ...def.parameters, properties } };
  byKind.set(kind, d);
  return d;
}
// The tools of a request ({ type, function } or bare), with the computer tool in the words for this model.
export function fitTools(tools, model, sees) {
  const kind = sees ? pointsOf(model) : 'list';
  return (tools || []).map((t) => {
    const d = t.function || t;
    if (d.name !== 'computer') return t;
    const fit = computerDef(d, kind);
    return fit === d ? t : t.function ? { ...t, function: fit } : fit;
  });
}
