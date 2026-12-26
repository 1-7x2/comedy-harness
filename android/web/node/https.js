import { Agent, createServer, globalAgent, requestWith } from './http.js';
export const request = requestWith('https:'); export const get = (...a) => { const r = request(...a); r.end(); return r; };
export { Agent, createServer, globalAgent };
export default { request, get, Agent, createServer, globalAgent };
