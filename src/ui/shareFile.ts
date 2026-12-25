/**
 * Hands a file to the phone: the iPhone share sheet where available (so you can pick
 * Calendar, Files, Mail...), otherwise a normal download.
 */
export async function shareOrDownload(filename: string, content: BlobPart, mimeType: string): Promise<void> {
  const file = new File([content], filename, { type: mimeType });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return;
    }
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError') return; // the person closed the share sheet
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
