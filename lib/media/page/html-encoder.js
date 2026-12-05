// In-page WebCodecs encoder page for HTML mode (receives JPEG screenshots from Node).
import { base64ToUint8, createVideoEncoderSession } from '/page/encode.js';

let session = null;

globalThis.__comedyHtmlEncoderInit = async (opts) => {
  session = await createVideoEncoderSession(opts);
  return true;
};

globalThis.__comedyHtmlEncoderPush = async (i, base64Jpeg) => {
  const bytes = base64ToUint8(base64Jpeg);
  const blob = new Blob([bytes], { type: 'image/jpeg' });
  const bitmap = await createImageBitmap(blob);
  try {
    await session.addFrame(i, bitmap);
  } finally {
    bitmap.close();
  }
};

globalThis.__comedyHtmlEncoderFinish = async () => session.finish();
