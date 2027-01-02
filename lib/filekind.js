// What a file that is no text is, and which tool can do something with it. "Looks binary; not shown" left a model with
// nothing to go on.
import path from 'node:path';
import { imageSize } from './zip.js';

const PICTURE = { png: 'PNG', jpg: 'JPEG', jpeg: 'JPEG', gif: 'GIF', webp: 'WebP', bmp: 'BMP', ico: 'icon', tif: 'TIFF', tiff: 'TIFF', avif: 'AVIF', heic: 'HEIC' };
const SOUND = new Set(['mp3', 'wav', 'ogg', 'oga', 'flac', 'm4a', 'aac', 'opus', 'wma', 'aiff', 'mid', 'midi']);
const VIDEO = new Set(['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v', 'wmv', 'mpg', 'mpeg']);
const ARCHIVE = new Set(['zip', '7z', 'rar', 'gz', 'tgz', 'tar', 'bz2', 'xz', 'zst', 'jar', 'apk', 'nupkg', 'vsix', 'whl']);
export const isDatabase = (buf) => buf.length >= 16 && buf.subarray(0, 15).toString('latin1') === 'SQLite format 3';
export function pictureKind(buf, ext = '') {
  if (buf.length > 12) {
    if (buf.readUInt32BE(0) === 0x89504e47) return 'PNG'; if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'JPEG'; if (buf.subarray(0, 4).toString('latin1') === 'GIF8') return 'GIF';
    if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'WebP';
  }
  return PICTURE[ext] || '';
}
const size = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

// What write_file writes is text. An .xlsx made of text can't be opened by any program, and the model still says "Your Excel file is ready!" (qwen3.5:4b, 2027-01-02).
const MADE_BY = { xlsx: 'create_spreadsheet', xlsm: 'create_spreadsheet', docx: 'create_document', docm: 'create_document', pptx: 'create_presentation', pptm: 'create_presentation', pdf: 'create_pdf' };
// -> why this text can't be that file, '' when it can
export function neverText(name, content) {
  const ext = path.extname(String(name)).slice(1).toLowerCase(); const text = String(content ?? '').trim(); const tool = MADE_BY[ext]; if (!text || (ext === 'pdf' && text.startsWith('%PDF')) || !(tool || (PICTURE[ext] && !/^(?:tiff?|avif|heic|ico)$/.test(ext)))) return '';
  return `${name} was not written: a .${ext} file isn't text, and no program could open it. ${tool ? `Make it with ${tool}${ext === 'pdf' ? '' : ' (or change one that is there with edit_document)'}.` : 'Make a picture with create_image, or write it as .svg.'}`;
}

// name: the path as the model wrote it. remote: true when the file came from the web and was not saved to disk (T59).
// -> one sentence for the answer.
export function notText(name, buf, bytes = buf.length, { remote = false } = {}) {
  const ext = path.extname(String(name)).slice(1).toLowerCase(); const what = `${name} is`; const pic = pictureKind(buf, ext);
  if (isDatabase(buf)) return `${what} an SQLite database (${size(bytes)}).${remote ? ' It was not saved to disk.' : ' See its tables and search them with read_database.'}`;
  if (pic) { const d = imageSize(buf); return `${what} a picture (${pic}${d ? `, ${d.w}×${d.h}` : ''}, ${size(bytes)}), not text.${remote ? ' It was not saved to disk.' : ' Look at it with look_at_image, or take the text out of it with read_image_text.'}`; }
  if (SOUND.has(ext)) return `${what} a sound file (${size(bytes)}), not text.${remote ? ' It was not saved to disk, so download it first if you need to inspect or edit it.' : ' Cut or convert it with edit_media. To hear what is in it, the user can attach it to the chat.'}`;
  if (VIDEO.has(ext)) return `${what} a video (${size(bytes)}), not text.${remote ? ' It was not saved to disk, so download it first if you need to inspect or edit it.' : ' Cut or convert it with edit_media. To see what is in it, the user can attach it to the chat.'}`;
  const office = { x: 'an Excel', d: 'a Word', p: 'a PowerPoint' }[/^(?:xls|doc|ppt)[xm]$/.test(ext) ? ext[0] : '']; if (office && !remote) return `${what} ${office} file (${size(bytes)}), not text. read_file shows its text, edit_document changes it (cells, paragraphs, slides).`;
  if (ARCHIVE.has(ext) || (buf[0] === 0x50 && buf[1] === 0x4b)) return `${what} an archive (${size(bytes)}), not text.${remote ? ` It was not saved to disk${process.env.COMEDY_PHONE === '1' ? '.' : ': download_file saves it (the user is asked), and then it can be opened.'}` : ` List what is in it with ${buf[0] === 0x50 && buf[1] === 0x4b ? 'zip_files, which also unpacks it, or with ' : ''}run_command: tar -tf "${path.basename(String(name))}".`}`;
  return `${what} no text file (${size(bytes)}${ext ? `, .${ext}` : ''}), so it is not shown.`;
}
