// The model menu's "Recently Used" (public/app.js shows it, server.js keeps it in settings.recentModels): the last few
// models that answered, newest first, each once, with when it answered.
export const RECENT_MODELS = 5;

export function recentWith(list, { provider, name }, at = Date.now()) {
  const was = Array.isArray(list) ? list.filter((x) => x && typeof x.provider === 'string' && typeof x.name === 'string') : [];
  return [{ provider, name, at }, ...was.filter((x) => !(x.provider === provider && x.name === name))].slice(0, RECENT_MODELS);
}
