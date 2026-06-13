import { readFileSync, writeFileSync } from 'fs';

const products = JSON.parse(readFileSync('products-raw.json', 'utf8')).slice(0, 50);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36';
const MAX_IMAGES = 12;

// ---------- Pricing (PKR, dropshipping) ----------
// cost = Markaz price; selling = cost * 1.30; compare-at = selling * 1.30 (fake discount)
// Round up to charm pricing ending in 9 (nearest 10 - 1).
const charm = (x) => Math.max(10, Math.ceil(x / 10) * 10);
const pricing = (cost) => {
  const price = charm(cost * 1.30);        // ~30%+ margin
  const compareAt = charm(price * 1.30);   // shows ~23% off
  return { cost: cost.toFixed(2), price: price.toFixed(2), compareAt: compareAt.toFixed(2) };
};

// ---------- Image probing ----------
const fullBase = (url) => {
  const full = (url || '').replace('/thumbnails/', '/');
  const m = full.match(/^(.*-product-)\d+(\.[a-z]+)$/i);
  return m ? { prefix: m[1], ext: m[2] } : null;
};
async function exists(url) {
  try { return (await fetch(url, { method: 'HEAD', headers: { 'User-Agent': UA } })).status === 200; }
  catch { return false; }
}
async function imagesFor(p) {
  const parts = fullBase(p.image);
  if (!parts) return p.image ? [p.image.replace('/thumbnails/', '/')] : [];
  const urls = [];
  for (let n = 1; n <= MAX_IMAGES; n++) {
    const url = `${parts.prefix}${n}${parts.ext}`;
    if (await exists(url)) urls.push(url); else break;
  }
  return urls;
}
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx], idx); }
  }));
  return out;
}

// ---------- CSV (user-provided column set) ----------
const COLUMNS = [
  'Title','URL handle','Description','Vendor','Product category','Type','Tags',
  'Published on online store','Status','SKU','Barcode',
  'Option1 name','Option1 value','Option1 Linked To','Option2 name','Option2 value','Option2 Linked To',
  'Option3 name','Option3 value','Option3 Linked To',
  'Price','Compare-at price','Cost per item','Charge tax','Tax code',
  'Unit price total measure','Unit price total measure unit','Unit price base measure','Unit price base measure unit',
  'Inventory tracker','Inventory quantity','Continue selling when out of stock',
  'Weight value (grams)','Weight unit for display','Requires shipping','Fulfillment service',
  'Product image URL','Image position','Image alt text','Variant image URL','Gift card',
  'SEO title','SEO description','Color (product.metafields.shopify.color-pattern)',
  'Google Shopping / Google product category','Google Shopping / Gender','Google Shopping / Age group',
  'Google Shopping / Manufacturer part number (MPN)','Google Shopping / Ad group name','Google Shopping / Ads labels',
  'Google Shopping / Condition','Google Shopping / Custom product',
  'Google Shopping / Custom label 0','Google Shopping / Custom label 1','Google Shopping / Custom label 2',
  'Google Shopping / Custom label 3','Google Shopping / Custom label 4',
];
const COL = Object.fromEntries(COLUMNS.map((c, i) => [c, i]));

const slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);
const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

console.log(`Probing images for ${products.length} products...`);
const imageSets = await mapLimit(products, 8, (p) => imagesFor(p));

const rows = [COLUMNS.join(',')];
let totalImages = 0;

products.forEach((p, pi) => {
  const handle = slugify(p.name) + '-' + p.id;
  const { cost, price, compareAt } = pricing(Number(p.price) || 0);
  const images = imageSets[pi].length ? imageSets[pi] : [''];
  totalImages += imageSets[pi].length;

  images.forEach((imgUrl, ii) => {
    const row = new Array(COLUMNS.length).fill('');
    if (ii === 0) {
      row[COL['Title']] = p.name;
      row[COL['URL handle']] = handle;
      row[COL['Description']] = `<p>${p.name}</p>`;
      row[COL['Vendor']] = 'Trostrum';
      row[COL['Product category']] = 'Home Decor';
      row[COL['Type']] = 'Home Decor';
      row[COL['Tags']] = 'markaz-import, home-decor';
      row[COL['Published on online store']] = 'TRUE';
      row[COL['Status']] = 'active';
      row[COL['SKU']] = p.supplierProductCode || '';
      row[COL['Option1 name']] = 'Title';
      row[COL['Option1 value']] = 'Default Title';
      row[COL['Price']] = price;
      row[COL['Compare-at price']] = compareAt;
      row[COL['Cost per item']] = cost;
      row[COL['Charge tax']] = 'TRUE';
      row[COL['Inventory tracker']] = 'shopify';
      row[COL['Inventory quantity']] = p.stock ?? 0;
      row[COL['Continue selling when out of stock']] = 'FALSE';
      row[COL['Weight value (grams)']] = '0';
      row[COL['Weight unit for display']] = 'g';
      row[COL['Requires shipping']] = 'TRUE';
      row[COL['Fulfillment service']] = 'manual';
      row[COL['Product image URL']] = imgUrl;
      row[COL['Image position']] = '1';
      row[COL['Image alt text']] = p.name;
      row[COL['Gift card']] = 'FALSE';
      row[COL['SEO title']] = p.name.slice(0, 70);
      row[COL['SEO description']] = p.name.slice(0, 160);
      row[COL['Google Shopping / Condition']] = 'new';
    } else {
      // additional image row — matched by URL handle
      row[COL['URL handle']] = handle;
      row[COL['Product image URL']] = imgUrl;
      row[COL['Image position']] = String(ii + 1);
      row[COL['Image alt text']] = p.name;
    }
    rows.push(row.map(esc).join(','));
  });
});

writeFileSync('markaz-home-decor-shopify.csv', rows.join('\n'));
console.log(`Wrote markaz-home-decor-shopify.csv: ${products.length} products, ${totalImages} images`);

// pricing sample
console.log('\nPricing sample (PKR):');
products.slice(0, 5).forEach((p) => {
  const { cost, price, compareAt } = pricing(Number(p.price) || 0);
  const off = Math.round((1 - price / compareAt) * 100);
  console.log(`  ${p.name.slice(0, 40).padEnd(40)} cost ${cost} -> price ${price} (compare ${compareAt}, ${off}% off)`);
});
