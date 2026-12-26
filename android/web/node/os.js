// (networkInterfaces says only whether there is a network at all: lib/netcheck.js asks.)
import { call } from './phone.js';
const me = call('device'); // { home, tmp, model, release, arch, ram, cores }
export const homedir = () => me.home; export const tmpdir = () => me.tmp; export const hostname = () => me.model || 'Android';
export const platform = () => 'linux'; export const type = () => 'Linux'; export const release = () => me.release; export const arch = () => me.arch; export const EOL = '\n';
export const totalmem = () => me.ram; export const freemem = () => call('device').free || 0; export const cpus = () => Array.from({ length: me.cores || 4 }, () => ({ model: me.model, speed: 0, times: { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 } }));
export const uptime = () => performance.now() / 1000; export const loadavg = () => [0, 0, 0]; export const networkInterfaces = () => (navigator.onLine ? { wlan0: [{ address: '10.0.0.2', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '10.0.0.2/24' }] } : {}); export const userInfo = () => ({ username: 'me', homedir: me.home, shell: '', uid: 10000, gid: 10000 }); export const version = () => me.release; export const machine = () => me.arch; export const availableParallelism = () => me.cores || 4;
export const constants = { signals: {}, errno: {} }; export const setPriority = () => {}; export const getPriority = () => 0;
export default { homedir, tmpdir, hostname, platform, type, release, arch, EOL, totalmem, freemem, cpus, uptime, loadavg, networkInterfaces, userInfo, version, machine, availableParallelism, constants, setPriority, getPriority };
