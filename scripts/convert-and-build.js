import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';
const exec = promisify(execFile);

const products = JSON.parse(readFileSync('products-raw.json', 'utf8')).slice(0, 50);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36';
const MAX_IMAGES = 12;
const REPO_RAW = 'https://raw.githubusercontent.com/AmmarTee/markaz-shopify-importer/master/images';

mkdirSync('images', { recursive: true });
mkdirSync('tmp', { recursive: true });

// ---- pricing ----
const charm = (x) => Math.max(10, Math.ceil(x / 10) * 10);
const pricing = (cost) => {
  const price = charm(cost * 1.30);
  const compareAt = charm(price * 1.30);
  return { cost: cost.toFixed(2), price: price.toFixed(2), compareAt: compareAt.toFixed(2) };
};

// ---- image discovery ----
const fullBase = (url) => {
  const full = (url || '').replace('/thumbnails/', '/');
  const m = full.match(/^(.*-product-)\d+(\.[a-z]+)$/i);
  return m ? { prefix: m[1], ext: m[2] } : null;
};
async function exists(url) {
  try { return (await fetch(url, { method: 'HEAD', headers: { 'User-Agent': UA } })).status === 200; }
  catch { return false; }
}
async function imageUrlsFor(p) {
  const parts = fullBase(p.image);
  if (!parts) return p.image ? [p.image.replace('/thumbnails/', '/')] : [];
  const urls = [];
  for (let n = 1; n <= MAX_IMAGES; n++) {
    const u = `${parts.prefix}${n}${parts.ext}`;
    if (await exists(u)) urls.push(u); else break;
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

// download + convert one image to jpg, return local filename
async function fetchAndConvert(url, outName) {
  const outPath = `images/${outName}.jpg`;
  if (existsSync(outPath)) return outName + '.jpg';
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  const srcPath = `tmp/${outName}.src`;
  writeFileSync(srcPath, buf);
  // ffmpeg auto-detects input format (webp/jpg/png) -> clean JPEG
  await exec('ffmpeg', ['-y', '-i', srcPath, '-q:v', '2', outPath, '-loglevel', 'error']);
  return outName + '.jpg';
}

console.log('Discovering image URLs...');
const urlSets = await mapLimit(products, 8, (p) => imageUrlsFor(p));
const totalToConvert = urlSets.reduce((a, s) => a + s.length, 0);
console.log(`Found ${totalToConvert} images. Downloading + converting to JPEG...`);

// Flatten into conversion jobs
const jobs = [];
products.forEach((p, pi) => {
  urlSets[pi].forEach((url, ii) => {
    jobs.push({ url, name: `${p.id}-${ii + 1}`, pi, ii });
  });
});

let done = 0;
const localNames = {}; // key `${pi}-${ii}` -> filename
await mapLimit(jobs, 6, async (job) => {
  const fn = await fetchAndConvert(job.url, job.name);
  if (fn) localNames[`${job.pi}-${job.ii}`] = fn;
  done++;
  if (done % 25 === 0) process.stdout.write(`  ${done}/${jobs.length}\n`);
});
console.log(`  Converted ${Object.keys(localNames).length}/${jobs.length}`);

// ---- build CSV ----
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

const rows = [COLUMNS.join(',')];
products.forEach((p, pi) => {
  const handle = slugify(p.name) + '-' + p.id;
  const { cost, price, compareAt } = pricing(Number(p.price) || 0);
  const imgs = urlSets[pi].map((_, ii) => localNames[`${pi}-${ii}`]).filter(Boolean);
  const imgUrls = imgs.length ? imgs.map((f) => `${REPO_RAW}/${f}`) : [''];

  imgUrls.forEach((imgUrl, ii) => {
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
      row[COL['URL handle']] = handle;
      row[COL['Product image URL']] = imgUrl;
      row[COL['Image position']] = String(ii + 1);
      row[COL['Image alt text']] = p.name;
    }
    rows.push(row.map(esc).join(','));
  });
});

writeFileSync('markaz-home-decor-shopify.csv', rows.join('\n'));
console.log(`\nWrote CSV with ${products.length} products, ${Object.keys(localNames).length} JPEG images`);
