import { cpSync, mkdirSync } from 'node:fs';

const target = 'public/admin/vendor';
mkdirSync(target, { recursive: true });
for (const filename of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
  cpSync(`node_modules/pdfjs-dist/legacy/build/${filename}`, `${target}/${filename}`);
}
for (const folder of ['standard_fonts', 'cmaps', 'wasm']) {
  cpSync(`node_modules/pdfjs-dist/${folder}`, `${target}/${folder}`, { recursive: true });
}
cpSync('node_modules/pdfjs-dist/LICENSE', `${target}/pdfjs-LICENSE.txt`);
cpSync('node_modules/papaparse/papaparse.min.js', `${target}/papaparse.min.js`);
cpSync('node_modules/papaparse/LICENSE', `${target}/papaparse-LICENSE.txt`);
