// The task list (todo_write) as pure functions: shared by the app, the terminal and ACP.
// Steps can be pending, in progress, completed or skipped. Removing a step takes it off the list;
// skipping leaves it in place with a short reason and leaves it out of the counts and progress.

export const STEP_STATES = ['pending', 'in_progress', 'completed', 'skipped'];

const STATUS_ALIASES = {
  in_progress: 'in_progress', active: 'in_progress', doing: 'in_progress', started: 'in_progress',
  completed: 'completed', complete: 'completed', done: 'completed',
  skipped: 'skipped', skip: 'skipped', cancelled: 'skipped', canceled: 'skipped', dropped: 'skipped', not_needed: 'skipped',
};

function statusOf(raw) {
  const key = String(raw ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return Object.hasOwn(STATUS_ALIASES, key) ? STATUS_ALIASES[key] : 'pending';
}

// The content of a raw entry: the entry itself when it is a string, or the first non-empty of
// content / text / title / task on an object.
function contentOf(entry) {
  if (typeof entry === 'string') return entry.trim();
  if (!entry || typeof entry !== 'object') return '';
  for (const key of ['content', 'text', 'title', 'task']) {
    const v = entry[key];
    if (v !== undefined && v !== null && String(v).trim()) return String(v).trim();
  }
  return '';
}

// A clean copy of a task list: entries without content are dropped, status aliases become one of
// STEP_STATES, and a skipped step may keep its reason (trimmed, at most 200 characters).
export function cleanSteps(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const entry of raw) {
    const content = contentOf(entry);
    if (!content) continue;
    const status = statusOf(entry?.status);
    const step = { content, status };
    if (status === 'skipped') {
      const reason = String(entry?.reason ?? '').trim().slice(0, 200);
      if (reason) step.reason = reason;
    }
    out.push(step);
  }
  return out;
}

// A step is open when it is neither done nor skipped.
export function isOpen(step) {
  const status = statusOf(step?.status);
  return status !== 'completed' && status !== 'skipped';
}
export function openSteps(list) {
  return (Array.isArray(list) ? list : []).filter(isOpen);
}

// Counts without the skipped steps: total is the number of steps that still count (done + open).
export function stepCounts(list) {
  const arr = Array.isArray(list) ? list : [];
  let done = 0;
  let skipped = 0;
  let open = 0;
  for (const step of arr) {
    const status = statusOf(step?.status);
    if (status === 'completed') done++;
    else if (status === 'skipped') skipped++;
    else open++;
  }
  return { total: done + open, done, skipped, open };
}

const normText = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const quoted = (list) => { // at most five, each cut short: the model wrote them, it knows them by their first words
  const some = list.slice(0, 5).map((x) => JSON.stringify(String(x).length > 80 ? `${String(x).slice(0, 80)}…` : String(x)));
  return some.join(', ') + (list.length > some.length ? ` and ${list.length - some.length} more` : '');
};
const stepNumber = (name) => {
  if (typeof name === 'number') return Number.isInteger(name) && name > 0 ? name : null;
  const m = /^(?:#\s*|step\s*#?\s*)?(\d+)$/i.exec(String(name ?? '').trim());
  return m ? Number(m[1]) || null : null;
};
const targetOf = (raw, withReason = false) => {
  let name = raw;
  let reason = '';
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    name = raw.step ?? raw.content ?? raw.name ?? raw.task ?? '';
    if (withReason) reason = String(raw.reason ?? '').trim().slice(0, 200);
  }
  if (typeof name === 'number') name = String(name);
  return { name: String(name ?? '').trim(), reason };
};
// One target or a list of them. A step whose text has commas may arrive cut at them (public/toolrepair.js makes a list of
// a plain text): put together again, it is the one step it names.
function targetList(v, steps) {
  if (!Array.isArray(v)) return v === undefined || v === null ? [] : [v];
  if (v.length > 1 && v.every((x) => typeof x === 'string')) {
    const pieces = (s) => normText(s).split(/\s*,\s*/).join(', ');
    const whole = pieces(v.join(', '));
    if (steps.some((step) => pieces(step.content) === whole)) return [steps.find((step) => pieces(step.content) === whole).content];
  }
  return v;
}

// Finds the one step a name points at in `steps`. A number (1-based) is resolved against `old`, the
// list before this call. Text matches exact, then ignoring case and extra spaces, then (for queries
// of 4+ characters) a unique step whose text contains the query or is contained in it.
function findStep(name, steps, old) {
  let query = String(name ?? '').trim();
  if (!query) return null;
  const n = stepNumber(name);
  if (n !== null) {
    const previous = old[n - 1];
    if (!previous) return null;
    query = previous.content;
  }
  let hits = steps.map((step, i) => ({ step, i })).filter(({ step }) => step.content === query);
  if (hits.length === 1) return hits[0].i;
  if (hits.length > 1) return null;
  const wanted = normText(query);
  if (!wanted) return null;
  hits = steps.map((step, i) => ({ step, i })).filter(({ step }) => normText(step.content) === wanted);
  if (hits.length === 1) return hits[0].i;
  if (hits.length > 1) return null;
  if (wanted.length >= 4) {
    hits = steps.map((step, i) => ({ step, i })).filter(({ step }) => {
      const text = normText(step.content);
      return text.includes(wanted) || (text.length >= 4 && wanted.includes(text));
    });
    if (hits.length === 1) return hits[0].i;
  }
  return null;
}

// Applies a todo_write call to the current list without changing either input.
// args.todos, when given, replaces the list (open steps no longer there are "removed"); args.remove
// and args.skip then act on that list, with step numbers resolved against the old list.
export function changeSteps(now, args = {}) {
  const old = cleanSteps(now);
  const a = args && typeof args === 'object' ? args : {};
  let steps;
  const removed = [];
  const skipped = [];
  const missed = [];
  if (Array.isArray(a.todos)) {
    steps = cleanSteps(a.todos);
    const present = new Set(steps.map((step) => step.content));
    const noted = new Set();
    for (const step of old) {
      if (isOpen(step) && !present.has(step.content) && !noted.has(step.content)) { removed.push(step.content); noted.add(step.content); }
    }
  } else {
    steps = old.map((step) => ({ ...step }));
  }
  for (const raw of targetList(a.remove, steps)) {
    const { name } = targetOf(raw);
    if (!name) continue;
    const at = findStep(name, steps, old);
    if (at === null) { missed.push(name); continue; }
    const [gone] = steps.splice(at, 1);
    if (gone && !removed.includes(gone.content)) removed.push(gone.content);
  }
  for (const raw of targetList(a.skip, steps)) {
    const { name, reason } = targetOf(raw, true);
    if (!name) continue;
    const at = findStep(name, steps, old);
    if (at === null) { missed.push(name); continue; }
    const step = steps[at];
    if (step.status === 'completed') continue; // a completed step stays completed
    step.status = 'skipped';
    if (reason) step.reason = reason;
    if (!skipped.includes(step.content)) skipped.push(step.content);
  }
  return { steps, removed, skipped, missed };
}

// What the model reads back after a todo_write call.
export function stepsAnswer(change = {}) {
  const c = change && typeof change === 'object' ? change : {};
  const counts = stepCounts(c.steps);
  let out = `Task list updated (${counts.done}/${counts.total} done${counts.skipped ? `, ${counts.skipped} skipped` : ''}).`;
  const removed = Array.isArray(c.removed) ? c.removed : [];
  const missed = Array.isArray(c.missed) ? c.missed : [];
  if (removed.length) out += ` Taken off: ${quoted(removed)}.`;
  if (missed.length) out += ` Not found: ${quoted(missed)}.`;
  return out;
}

// Plain lists with one type each: some providers refuse an anyOf next to a description, and small models fill in a plain
// list more often right. What comes in anyway (a number, one step instead of a list) is read too (changeSteps).
export const TODO_TOOL = {
  description: 'Create or update the task list shown to the user. Send the full list in todos when steps change. A step that turns out not to be needed: take it off with remove, or leave it on the list as skipped with skip and a short reason; neither needs todos. Never mark a step completed that was not done.',
  parameters: {
    type: 'object',
    properties: {
      todos: {
        type: 'array',
        description: 'The full list, in order. Leave it out when you only take steps off or skip them',
        items: {
          type: 'object',
          properties: {
            content: { type: 'string', description: 'What the step is' },
            status: { type: 'string', enum: STEP_STATES },
            reason: { type: 'string', description: 'Only for a skipped step: why' },
          },
          required: ['content', 'status'],
        },
      },
      remove: {
        type: 'array',
        description: 'Steps to take off the list, each by its number (1 = first) or its text',
        items: { type: 'string' },
      },
      skip: {
        type: 'array',
        description: 'Steps to skip: they stay on the list, with the reason, and count as settled',
        items: {
          type: 'object',
          properties: {
            step: { type: 'string', description: 'Its number (1 = first) or its text' },
            reason: { type: 'string', description: 'Why, in a few words' },
          },
          required: ['step'],
        },
      },
    },
  },
};
