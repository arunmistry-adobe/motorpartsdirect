/* eslint-disable no-console -- command-line helper */
// Detect product images that are MPD's "NO IMAGE AVAILABLE" placeholder (byte-identical copies)
// and write an AEM Assets metadata import that makes them ineligible for Commerce.
// Usage: node detect-placeholder-images.cjs <images-dir> <placeholder-image> <damFolder>
//   <out.csv> <list.txt>
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const [imagesDir, placeholder, damFolder, unlinkCsv, listFile] = process.argv.slice(2);
const md5 = (f) => crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex');

const target = md5(placeholder);
const files = fs.readdirSync(imagesDir).filter((f) => !f.startsWith('.')).sort()
  .filter((f) => md5(path.join(imagesDir, f)) === target);

const folder = damFolder.replace(/\/+$/, '');
// Same format as the working AEM Commerce metadata import (CRLF, no trailing newline).
const lines = ['assetPath,commerce:isCommerce', ...files.map((f) => `${folder}/${f},no`)];
fs.writeFileSync(unlinkCsv, lines.join('\r\n'));
fs.writeFileSync(listFile, `${files.join('\n')}\n`);
console.log(`${files.length} placeholder images -> ${unlinkCsv}`);
