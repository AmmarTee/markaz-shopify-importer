import { readFileSync } from 'fs';
import { scrapeUrls } from './scrape.js';
import { pushToShopify } from './shopify.js';

// URLs come from: env var (Actions input) > urls.json fallback
const urlsInput = process.env.MARKAZ_URLS;
const urls = urlsInput
  ? urlsInput.split('\n').map(u => u.trim()).filter(Boolean)
  : JSON.parse(readFileSync(new URL('../urls.json', import.meta.url)));

console.log(`Starting import for ${urls.length} URL(s):`);
urls.forEach(u => console.log(`  ${u}`));

const products = await scrapeUrls(urls);
console.log(`\nScraped ${products.length} products total`);

if (products.length === 0) {
  console.log('Nothing to import.');
  process.exit(0);
}

// Write scraped data as artifact
import { writeFileSync } from 'fs';
writeFileSync('scraped-products.json', JSON.stringify(products, null, 2));
console.log('Saved scraped-products.json');

const results = await pushToShopify(products);
console.log(`\nDone: ${results.created} created, ${results.skipped} skipped (duplicates), ${results.failed} failed`);

if (results.failed > 0) process.exit(1);
