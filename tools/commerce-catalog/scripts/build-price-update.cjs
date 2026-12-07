/* eslint-disable no-console -- command-line helper */
// Build a Commerce product import that sets each product's price to MPD's VAT-inclusive price
// (price_inc_vat_on_source in source-reference.csv), for stores whose catalog prices are
// entered including tax (UK VAT 20%).
// Usage: node build-price-update.cjs <source-reference.csv> <out.csv>
const fs = require('fs');

const [sourceFile, outFile] = process.argv.slice(2);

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

const [header, ...data] = parseCsv(fs.readFileSync(sourceFile, 'utf8'));
const col = (n) => header.indexOf(n);
const cell = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

const problems = [];
// product_type and attribute_set_code are required by the importer even for updates.
const lines = ['sku,store_view_code,attribute_set_code,product_type,price'];
data.filter((r) => r[col('sku')]).forEach((r) => {
  const sku = r[col('sku')];
  const incVat = Number(r[col('price_inc_vat_on_source')]);
  const exVat = Number(r[col('price')]);
  if (!(incVat > 0)) { problems.push(`${sku}: no VAT-inclusive price`); return; }
  if (Math.abs(incVat / 1.2 - exVat) > 0.02) problems.push(`${sku}: ${incVat} is not ${exVat} + 20%`);
  lines.push([sku, '', 'Default', 'simple', incVat.toFixed(2)].map(cell).join(','));
});
fs.writeFileSync(outFile, `${lines.join('\n')}\n`);
console.log(`${lines.length - 1} prices -> ${outFile}`);
if (problems.length) console.log(`Check:\n${problems.join('\n')}`);
