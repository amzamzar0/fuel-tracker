/**
 * Shrinks a photo to at most `maxSide` pixels on its longest side and returns a JPEG data URL.
 * A phone photo of 3-5 MB becomes roughly 150-400 KB, still easy to read, and small enough
 * to keep hundreds in the app and in backups.
 */
export async function resizePhoto(file: File, maxSide = 1600, quality = 0.72): Promise<string> {
  // imageOrientation keeps portrait photos the right way up.
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not process the photo.');
  ctx.fillStyle = '#fff'; // transparent images (screenshots, PDFs saved as PNG) get a white background
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', quality);
}

/** A smaller copy of a stored photo for sending to AI: plenty to read a receipt, and quicker and cheaper to send. */
export async function shrinkForAI(dataUrl: string, maxSide = 1200, quality = 0.7): Promise<string> {
  const blob = await (await fetch(dataUrl)).blob();
  return resizePhoto(new File([blob], 'receipt.jpg', { type: blob.type }), maxSide, quality);
}
