import { promises } from './fs.js';
export const { stat, lstat, access, readFile, writeFile, appendFile, readdir, mkdir, rm, unlink, rmdir, rename, copyFile, cp, realpath, readlink, symlink, chmod, utimes, truncate, mkdtemp, statfs, open } = promises;
export default promises;
