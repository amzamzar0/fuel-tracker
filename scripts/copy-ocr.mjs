// Copies the on-phone text reader (Tesseract) into public/ocr/ so the app serves it itself:
// no outside website is contacted, and once downloaded it works offline.
// Runs automatically before `npm run dev` and `npm run build`.
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';

const out = 'public/ocr';
mkdirSync(out, { recursive: true });
const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  // Only the "LSTM" engines are needed. The phone downloads just one of these three (about 3.9 MB).
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  // English, compact but accurate (about 2.9 MB).
  ['node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
];
for (const [from, to] of files) {
  if (!existsSync(from)) throw new Error(`Missing ${from}. Run npm install first.`);
  copyFileSync(from, `${out}/${to}`);
}
console.log(`Copied text reader to ${out}/`);
