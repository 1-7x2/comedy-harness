// Zero-dependency WAV encoder and decoder (PCM 8/16/24/32-bit int and 32-bit IEEE float).
// Node module returning Buffer from encodeWav and Float32Array channels from decodeWav.

const FORMAT_PCM = 1;
const FORMAT_IEEE_FLOAT = 3;
const FORMAT_EXTENSIBLE = 0xfffe;

function sanitizeClamp(x) {
  if (!Number.isFinite(x)) return 0;
  return x < -1 ? -1 : x > 1 ? 1 : x;
}

// Encodes stereo (or mono) Float32Array audio into a RIFF/WAVE Buffer.
// opts.bits: 16 | 24 | 32 (32 writes 32-bit IEEE float, matching standard DAW export).
export function encodeWav({ left, right, sampleRate = 48000 }, opts = {}) {
  if (!left || typeof left.length !== 'number') {
    throw new TypeError('encodeWav requires a left channel Float32Array');
  }
  const bits = opts.bits === 24 || opts.bits === 32 ? opts.bits : 16;
  const srRaw = Number(sampleRate);
  const sr = Number.isFinite(srRaw) ? Math.max(1000, Math.min(384000, Math.round(srRaw))) : 48000;
  const channels = opts.channels === 1 || !right ? 1 : 2;
  const frames = right && channels === 2 ? Math.min(left.length, right.length) : left.length;
  const bytesPerSample = bits / 8;
  const blockAlign = channels * bytesPerSample;
  const byteRate = sr * blockAlign;
  const dataBytes = frames * blockAlign;
  const formatTag = bits === 32 ? FORMAT_IEEE_FLOAT : FORMAT_PCM;

  const buf = Buffer.allocUnsafe(44 + dataBytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(formatTag, 20);
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(byteRate, 28);
  buf.writeUInt16LE(blockAlign, 32);
  buf.writeUInt16LE(bits, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);

  let off = 44;
  if (bits === 16) {
    for (let i = 0; i < frames; i++) {
      const l = Math.max(-32768, Math.min(32767, Math.round(sanitizeClamp(left[i]) * 32767)));
      buf.writeInt16LE(l, off);
      off += 2;
      if (channels === 2) {
        const r = Math.max(-32768, Math.min(32767, Math.round(sanitizeClamp(right[i]) * 32767)));
        buf.writeInt16LE(r, off);
        off += 2;
      }
    }
  } else if (bits === 24) {
    for (let i = 0; i < frames; i++) {
      const l = Math.max(-8388608, Math.min(8388607, Math.round(sanitizeClamp(left[i]) * 8388607)));
      buf[off] = l & 0xff;
      buf[off + 1] = (l >> 8) & 0xff;
      buf[off + 2] = (l >> 16) & 0xff;
      off += 3;
      if (channels === 2) {
        const r = Math.max(-8388608, Math.min(8388607, Math.round(sanitizeClamp(right[i]) * 8388607)));
        buf[off] = r & 0xff;
        buf[off + 1] = (r >> 8) & 0xff;
        buf[off + 2] = (r >> 16) & 0xff;
        off += 3;
      }
    }
  } else {
    for (let i = 0; i < frames; i++) {
      buf.writeFloatLE(sanitizeClamp(left[i]), off);
      off += 4;
      if (channels === 2) {
        buf.writeFloatLE(sanitizeClamp(right[i]), off);
        off += 4;
      }
    }
  }

  return buf;
}

// Decodes PCM 8/16/24/32-bit int and 32/64-bit IEEE float WAV buffers into stereo Float32Arrays.
export function decodeWav(input) {
  let buf;
  if (Buffer.isBuffer(input)) buf = input;
  else if (input instanceof Uint8Array) buf = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  else if (input instanceof ArrayBuffer) buf = Buffer.from(input);
  else throw new TypeError('decodeWav expects a Buffer, Uint8Array, or ArrayBuffer');

  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Invalid WAV header (missing RIFF/WAVE signature)');
  }

  let audioFormat = 0;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataStart = -1;
  let dataSize = 0;

  let pos = 12;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    const body = pos + 8;

    if (id === 'fmt ' && size >= 16 && body + 16 <= buf.length) {
      audioFormat = buf.readUInt16LE(body);
      channels = buf.readUInt16LE(body + 2);
      sampleRate = buf.readUInt32LE(body + 4);
      bitsPerSample = buf.readUInt16LE(body + 14);
      // WAVE_FORMAT_EXTENSIBLE carries the real PCM/Float tag in SubFormat bytes 0..1.
      if (audioFormat === FORMAT_EXTENSIBLE && size >= 40 && body + 26 <= buf.length) {
        audioFormat = buf.readUInt16LE(body + 24);
      }
      if (dataStart >= 0) break;
    } else if (id === 'data') {
      dataStart = body;
      dataSize = Math.min(size, buf.length - body);
      if (channels > 0) break;
    }

    // RIFF chunks are word-aligned (padded by 1 byte when chunk size is odd).
    pos = body + size + (size & 1);
  }

  if (dataStart < 0 || channels === 0 || sampleRate === 0 || bitsPerSample === 0) {
    throw new Error('WAV missing valid fmt or data chunk');
  }
  if (audioFormat !== FORMAT_PCM && audioFormat !== FORMAT_IEEE_FLOAT) {
    throw new Error(`Unsupported WAV format tag: ${audioFormat}`);
  }
  if (audioFormat === FORMAT_IEEE_FLOAT && bitsPerSample !== 32 && bitsPerSample !== 64) {
    throw new Error(`Unsupported IEEE float bit depth: ${bitsPerSample}`);
  }
  if (audioFormat === FORMAT_PCM && bitsPerSample !== 8 && bitsPerSample !== 16 && bitsPerSample !== 24 && bitsPerSample !== 32) {
    throw new Error(`Unsupported PCM bit depth: ${bitsPerSample}`);
  }

  const bytesPerSample = Math.ceil(bitsPerSample / 8);
  const frameStride = channels * bytesPerSample;
  if (frameStride <= 0) throw new Error('Invalid WAV frame stride');
  const frames = Math.floor(dataSize / frameStride);

  const left = new Float32Array(frames);
  const right = new Float32Array(frames);

  const readSample = (offset) => {
    if (audioFormat === FORMAT_IEEE_FLOAT) {
      if (bitsPerSample === 32) {
        const v = buf.readFloatLE(offset);
        return Number.isFinite(v) ? v : 0;
      }
      if (bitsPerSample === 64) {
        const v = buf.readDoubleLE(offset);
        return Number.isFinite(v) ? v : 0;
      }
      throw new Error(`Unsupported IEEE float bit depth: ${bitsPerSample}`);
    }
    // PCM integer formats
    if (bitsPerSample === 8) {
      return (buf[offset] - 128) / 128;
    }
    if (bitsPerSample === 16) {
      return buf.readInt16LE(offset) / 32768;
    }
    if (bitsPerSample === 24) {
      let v = buf[offset] | (buf[offset + 1] << 8) | (buf[offset + 2] << 16);
      if (v & 0x800000) v |= ~0xffffff; // sign-extend 24-bit signed integer
      return v / 8388608;
    }
    if (bitsPerSample === 32) {
      return buf.readInt32LE(offset) / 2147483648;
    }
    throw new Error(`Unsupported PCM bit depth: ${bitsPerSample}`);
  };

  for (let i = 0; i < frames; i++) {
    const base = dataStart + i * frameStride;
    const l = readSample(base);
    left[i] = l;
    right[i] = channels >= 2 ? readSample(base + bytesPerSample) : l;
  }

  return { left, right, sampleRate };
}
