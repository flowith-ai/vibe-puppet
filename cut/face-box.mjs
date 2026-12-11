// The box the face parts are cut from (cut.mjs --face-crop): a square around the face cut with the whole picture,
// about twice its size (the ears, the brows, a third eye and the hairline in it), kept inside the picture.
import sharp from 'sharp';

export async function faceBox(masterPng, faceBasePng, k = 2.1) {
  const meta = await sharp(masterPng).metadata();
  const { data, info } = await sharp(faceBasePng).ensureAlpha().resize(meta.width, meta.height, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  for (let y = 0; y < info.height; y += 2) for (let x = 0; x < info.width; x += 2) if (data[(y * info.width + x) * 4 + 3] > 128) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) throw new Error(`${faceBasePng} is empty`);
  const side = Math.min(meta.width, meta.height, Math.round(k * Math.max(x1 - x0, y1 - y0) / 8) * 8);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return [Math.round(Math.max(0, Math.min(meta.width - side, cx - side / 2))), Math.round(Math.max(0, Math.min(meta.height - side, cy - side / 2))), side, side];
}
