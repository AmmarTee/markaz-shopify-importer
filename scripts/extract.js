import { readFileSync, writeFileSync } from 'fs';

const html = readFileSync('page.html', 'utf8');
const s = html.replace(/\\"/g, '"').replace(/\\\\/g, '\\');

// Anchor on each supplierProductCode occurrence, then walk outward to the
// enclosing { } by balancing braces. Robust to varying key order.
const products = [];
const seen = new Set();
let idx = 0;
while ((idx = s.indexOf('"supplierProductCode"', idx)) !== -1) {
  // walk back to the opening brace of this object
  let start = idx;
  let depth = 0;
  for (let i = idx; i >= 0; i--) {
    if (s[i] === '}') depth++;
    else if (s[i] === '{') {
      if (depth === 0) { start = i; break; }
      depth--;
    }
  }
  // walk forward to the matching closing brace
  let end = idx;
  depth = 0;
  for (let i = start; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') {
      depth--;
      if (depth === 0) { end = i; break; }
    }
  }
  const chunk = s.slice(start, end + 1);
  try {
    const p = JSON.parse(chunk);
    if (p.id && !seen.has(p.id)) {
      seen.add(p.id);
      products.push(p);
    }
  } catch { /* skip */ }
  idx = end + 1;
}

console.log(`Extracted ${products.length} unique products`);
writeFileSync('products-raw.json', JSON.stringify(products, null, 2));
