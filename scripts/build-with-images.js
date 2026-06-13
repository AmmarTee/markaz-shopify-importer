import { readFileSync, writeFileSync } from 'fs';

const products = JSON.parse(readFileSync('products-raw.json', 'utf8')).slice(0, 50);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36';
const MAX_IMAGES = 12;

const fullBase = (url) => {
  // .../thumbnails/products/936-275-722048-product-1.webp -> base + ext (full-res, no thumbnails)
  const full = url.replace('/thumbnails/', '/');
  const m = full.match(/^(.*-product-)\d+(\.[a-z]+)$/i);
  return m ? { prefix: m[1], ext: m[2] } : null;
};

async function exists(url) {
  try {
    const r = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': UA } });
    return r.status === 200;
  } catch { return false; }
}

async function imagesFor(p) {
  const parts = fullBase(p.image);
  if (!parts) return p.image ? [p.image.replace('/thumbnails/', '/')] : [];
  const urls = [];
  for (let n = 1; n <= MAX_IMAGES; n++) {
    const url = `${parts.prefix}${n}${parts.ext}`;
    if (await exists(url)) urls.push(url);
    else break; // sequential; first gap ends the set
  }
  return urls;
}

// Probe all products with limited concurrency
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  }));
  return out;
}

const COLUMNS = [
  'Handle', 'Title', 'Body (HTML)', 'Vendor', 'Product Category', 'Type', 'Tags',
  'Published', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Grams',
  'Variant Inventory Tracker', 'Variant Inventory Qty', 'Variant Inventory Policy',
  'Variant Fulfillment Service', 'Variant Price', 'Variant Compare At Price',
  'Variant Requires Shipping', 'Variant Taxable', 'Image Src', 'Image Position',
  'Image Alt Text', 'Gift Card', 'Status',
];

const slugify = (s) => s.toLowerCase().trim()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);
const esc = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

console.log(`Probing images for ${products.length} products...`);
const imageSets = await mapLimit(products, 8, async (p) => {
  const imgs = await imagesFor(p);
  process.stdout.write(`  ${p.id}: ${imgs.length} image(s)\n`);
  return imgs;
});

const rows = [COLUMNS.join(',')];
let totalImages = 0;

products.forEach((p, pi) => {
  const handle = slugify(p.name) + '-' + p.id;
  const price = Number(p.price).toFixed(2);
  const compareAt = p.oldPrice && p.oldPrice > p.price ? Number(p.oldPrice).toFixed(2) : '';
  const images = imageSets[pi].length ? imageSets[pi] : [''];
  totalImages += imageSets[pi].length;

  images.forEach((imgUrl, ii) => {
    if (ii === 0) {
      // Full product row + first image
      rows.push([
        handle, p.name, `<p>${p.name}</p>`, 'Trostrum', 'Home Decor', 'Home Decor',
        'markaz-import, home-decor', 'TRUE', 'Title', 'Default Title',
        p.supplierProductCode || '', '0', 'shopify', p.stock ?? 0, 'deny', 'manual',
        price, compareAt, 'TRUE', 'TRUE', imgUrl, '1', p.name, 'FALSE', 'active',
      ].map(esc).join(','));
    } else {
      // Additional image rows: only Handle + image columns populated
      const row = new Array(COLUMNS.length).fill('');
      row[0] = handle;            // Handle
      row[20] = imgUrl;           // Image Src
      row[21] = String(ii + 1);   // Image Position
      row[22] = p.name;           // Image Alt Text
      rows.push(row.map(esc).join(','));
    }
  });
});

writeFileSync('markaz-home-decor-shopify.csv', rows.join('\n'));
console.log(`\nWrote markaz-home-decor-shopify.csv: ${products.length} products, ${totalImages} images total`);
