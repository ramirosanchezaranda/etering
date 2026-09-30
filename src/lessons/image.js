// ── Photo helper for Word Cam ──────────────────────────────────────────────
// Phone photos are several MB; the API accepts a few hundred KB comfortably.
// Downscale to `maxSide` pixels and re-encode as JPEG before uploading.

export async function fileToJpegDataUrl(file, { maxSide = 1024, quality = 0.8 } = {}) {
  if (!file || !file.type.startsWith('image/')) throw new Error('Pick an image file.');

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("This image format isn't supported by your browser. Try a JPEG or PNG.");
  });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  return canvas.toDataURL('image/jpeg', quality);
}
