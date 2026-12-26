/*
  Reads the text in a receipt photo on the phone itself, using Tesseract (open-source text recognition).
  - Free and private: the photo never leaves the phone.
  - The reader (about 7 MB) is served by this app from /ocr/ and downloaded the first time it's used,
    then kept, so later reads work offline.
  - Loaded only when needed, so it doesn't slow down opening the app.
*/
export type ReadProgress = (status: string, fraction?: number) => void;

export async function readTextOnPhone(imageDataUrl: string, onProgress?: ReadProgress): Promise<string> {
  const { createWorker, OEM } = await import('tesseract.js');
  const base = new URL('ocr/', document.baseURI).href;
  onProgress?.('Getting the receipt reader ready…');
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: `${base}worker.min.js`,
    corePath: base,
    langPath: base,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress?.('Reading the receipt…', m.progress);
      else if (/loading/.test(m.status)) onProgress?.('Getting the receipt reader ready…', m.progress);
    },
  });
  try {
    const { data } = await worker.recognize(imageDataUrl);
    return data.text ?? '';
  } finally {
    // Frees the memory straight away (it's a lot for a phone). The files stay saved for next time.
    await worker.terminate();
  }
}
