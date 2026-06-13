import { chromium } from 'playwright';

/**
 * Scrapes product listings and detail pages from Markaz.app
 * Uses a real browser to handle JS rendering and avoid bot blocks.
 */

async function scrapeListingPage(page, url) {
  console.log(`Scraping listing: ${url}`);
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(2000);

  // Scroll to load lazy-loaded products
  await autoScroll(page);

  const products = await page.evaluate(() => {
    const results = [];

    // Try multiple common selectors for product cards
    const cardSelectors = [
      'a[href*="/product"]',
      '[class*="ProductCard"] a',
      '[class*="product-card"] a',
      '[class*="ProductItem"] a',
      '[class*="product-item"] a',
      '[class*="product_card"] a',
    ];

    let cards = [];
    for (const sel of cardSelectors) {
      const found = document.querySelectorAll(sel);
      if (found.length > 0) { cards = [...found]; break; }
    }

    // Fallback: any link containing /product/
    if (cards.length === 0) {
      cards = [...document.querySelectorAll('a[href*="/product/"]')];
    }

    const seen = new Set();
    for (const card of cards) {
      const url = card.href;
      if (!url || seen.has(url)) continue;
      seen.add(url);

      const titleEl = card.querySelector('h1,h2,h3,h4,[class*="title"],[class*="name"],[class*="Title"],[class*="Name"]');
      const priceEl = card.querySelector('[class*="price"],[class*="Price"]');
      const imgEl = card.querySelector('img');

      const title = titleEl?.innerText?.trim() || card.innerText?.trim().split('\n')[0] || '';
      const price = priceEl?.innerText?.replace(/[^0-9.]/g, '') || '';
      const image = imgEl?.src || imgEl?.dataset?.src || '';

      if (title || url.includes('/product/')) {
        results.push({ url, title, price, image: image?.startsWith('http') ? image : '' });
      }
    }

    return results;
  });

  console.log(`  Found ${products.length} products on listing page`);
  return products;
}

async function scrapeProductPage(page, url) {
  console.log(`  Scraping product: ${url}`);
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(1500);

    const data = await page.evaluate(() => {
      const getText = (selectors) => {
        for (const sel of selectors) {
          const el = document.querySelector(sel);
          if (el?.innerText?.trim()) return el.innerText.trim();
        }
        return '';
      };

      const title = getText(['h1', '[class*="ProductTitle"]', '[class*="product-title"]', '[class*="product_title"]']);

      const priceEls = [...document.querySelectorAll('[class*="price"],[class*="Price"]')];
      const prices = priceEls
        .map(el => el.innerText.replace(/[^0-9.]/g, ''))
        .filter(p => p && parseFloat(p) > 0)
        .map(Number)
        .sort((a, b) => a - b);
      const price = prices[0]?.toString() || '';
      const comparePrice = prices.length > 1 ? prices[prices.length - 1].toString() : '';

      const images = [...document.querySelectorAll('img')]
        .map(img => img.src || img.dataset?.src || '')
        .filter(src => src.startsWith('http') && !src.includes('placeholder') && !src.includes('icon'))
        .filter((v, i, a) => a.indexOf(v) === i)
        .slice(0, 8);

      const descEl = document.querySelector('[class*="description"],[class*="Description"],[id*="description"],[class*="detail"],[class*="Detail"]');
      const description = descEl?.innerHTML?.trim() || '';

      const breadcrumbs = [...document.querySelectorAll('[class*="breadcrumb"] a, nav a, [aria-label*="breadcrumb"] a')];
      const category = breadcrumbs[breadcrumbs.length - 2]?.innerText?.trim() || '';

      const variantEls = [...document.querySelectorAll('[class*="variant"] button,[class*="option"] button,[class*="size"] button,[class*="color"] button')];
      const variants = [...new Set(variantEls.map(el => el.innerText.trim()).filter(Boolean))];

      return { title, price, comparePrice, images, description, category, variants };
    });

    return { source: 'markaz', url, ...data, scrapedAt: new Date().toISOString() };
  } catch (err) {
    console.error(`  Failed to scrape ${url}: ${err.message}`);
    return null;
  }
}

async function autoScroll(page) {
  await page.evaluate(async () => {
    await new Promise(resolve => {
      let totalHeight = 0;
      const distance = 400;
      const timer = setInterval(() => {
        window.scrollBy(0, distance);
        totalHeight += distance;
        if (totalHeight >= document.body.scrollHeight - window.innerHeight) {
          clearInterval(timer);
          resolve();
        }
      }, 200);
    });
  });
}

export async function scrapeUrls(urls) {
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 800 },
  });

  const allProducts = [];

  try {
    const page = await context.newPage();

    for (const url of urls) {
      // Listing page → get product URLs → scrape each
      const listingItems = await scrapeListingPage(page, url);

      for (const item of listingItems) {
        if (!item.url) continue;
        const detail = await scrapeProductPage(page, item.url);
        if (detail) {
          // Fill in any missing data from the listing card
          if (!detail.price && item.price) detail.price = item.price;
          if (!detail.images.length && item.image) detail.images = [item.image];
          allProducts.push(detail);
        }
      }
    }
  } finally {
    await browser.close();
  }

  return allProducts;
}
