// No plain sockets on the phone: a connection fails as one does where nothing listens. What asks the web goes through http.js.
import { EventEmitter } from './events.js';
import { Duplex } from './stream.js';
const refused = () => Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED', errno: -111, syscall: 'connect' });
export class Socket extends Duplex { constructor() { super({ write: (c, e, done) => done(refused()) }); this.quietly = true; } connect() { setTimeout(() => this.destroy(refused()), 0); return this; } setTimeout() { return this; } setNoDelay() { return this; } setKeepAlive() { return this; } ref() { return this; } unref() { return this; } }
export const connect = () => new Socket().connect(); export const createConnection = connect;
export const isIPv4 = (s) => /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|$)){4}$/.test(String(s)); export const isIPv6 = (s) => { const x = String(s).split('%')[0]; if (!x.includes(':')) return false; try { return !!new URL(`http://[${x}]/`); } catch { return false; } }; export const isIP = (s) => (isIPv4(s) ? 4 : isIPv6(s) ? 6 : 0);
export const createServer = () => Object.assign(new EventEmitter(), { listen() { setTimeout(() => this.emit?.('error', Object.assign(new Error('listen EACCES'), { code: 'EACCES' })), 0); return this; }, close(done) { done?.(); }, address: () => null, ref() {}, unref() {} });
export default { Socket, connect, createConnection, createServer, isIP, isIPv4, isIPv6 };
