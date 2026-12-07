/* eslint-disable no-console -- command-line helper */
// Build an AEM Assets metadata import CSV that links the product images to their Commerce SKUs.
// Format copied from a working AEM Commerce metadata import file:
//   assetPath,commerce:isCommerce,commerce:skus,commerce:roles,commerce:positions
//   CRLF line endings, no trailing newline, multiple roles separated by ";", isCommerce "yes".
// Usage: node build-aem-metadata-import.cjs <image-mapping.csv> <damFolder> <out.csv> [exclude.txt]
// exclude.txt: file names to leave out (placeholder-images.txt from detect-placeholder-images.cjs).
const fs = require('fs');

const [mappingFile, damFolder, outFile, excludeFile] = process.argv.slice(2);
const exclude = new Set(excludeFile ? fs.readFileSync(excludeFile, 'utf8').split('\n').filter(Boolean) : []);

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const [header, ...data] = parseCsv(fs.readFileSync(mappingFile, 'utf8'));
const col = (n) => header.indexOf(n);
const folder = damFolder.replace(/\/+$/, '');
const cell = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

const lines = ['assetPath,commerce:isCommerce,commerce:skus,commerce:roles,commerce:positions'];
data.filter((r) => r[col('file')] && !exclude.has(r[col('file')])).forEach((r) => {
  const roles = r[col('roles')].split(',').map((s) => s.trim()).filter(Boolean).join(';');
  lines.push([`${folder}/${r[col('file')]}`, 'yes', r[col('sku')], roles, r[col('position')]].map(cell).join(','));
});
fs.writeFileSync(outFile, lines.join('\r\n'));
console.log(`${lines.length - 1} assets -> ${outFile}`);
