import { readFileSync, writeFileSync } from 'fs';

const products = JSON.parse(readFileSync('products-raw.json', 'utf8')).slice(0, 50);

// Standard Shopify product import CSV columns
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

// Upgrade thumbnail URL to full-resolution image when possible
const fullImage = (url) => (url || '').replace('/thumbnails/', '/');

const rows = [COLUMNS.join(',')];

for (const p of products) {
  const handle = slugify(p.name) + '-' + p.id;
  const price = (p.price ?? 0).toFixed ? p.price.toFixed(2) : Number(p.price).toFixed(2);
  const compareAt = p.oldPrice && p.oldPrice > p.price ? Number(p.oldPrice).toFixed(2) : '';
  const body = `<p>${esc(p.name).replace(/^"|"$/g, '')}</p>`;

  const row = [
    handle,
    p.name,
    `<p>${p.name}</p>`,
    'Trostrum',
    'Home Decor',
    'Home Decor',
    'markaz-import, home-decor',
    'TRUE',
    'Title',
    'Default Title',
    p.supplierProductCode || '',
    '0',
    'shopify',
    p.stock ?? 0,
    'deny',
    'manual',
    price,
    compareAt,
    'TRUE',
    'TRUE',
    fullImage(p.image),
    '1',
    p.name,
    'FALSE',
    'active',
  ].map(esc);

  rows.push(row.join(','));
}

writeFileSync('markaz-home-decor-shopify.csv', rows.join('\n'));
console.log(`Wrote markaz-home-decor-shopify.csv with ${products.length} products`);
