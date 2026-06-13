# Markaz → Shopify Importer

GitHub Actions workflow that scrapes products from [Markaz.app](https://markaz.app) and bulk-imports them to your Shopify store as drafts.

## Setup

### 1. Add GitHub Secrets

Go to your repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Value |
|---|---|
| `SHOPIFY_STORE_URL` | Your store URL, e.g. `my-store.myshopify.com` |
| `SHOPIFY_ADMIN_TOKEN` | Admin API access token (see below) |

**Getting a Shopify Admin API token:**
1. Shopify Admin → Settings → Apps and sales channels → Develop apps
2. Create an app → Configure Admin API scopes → enable: `write_products`, `read_products`
3. Install the app → copy the **Admin API access token**

### 2. Configure URLs

Edit `urls.json` to list the Markaz category pages you want to scrape:

```json
[
  "https://www.markaz.app/shop",
  "https://www.markaz.app/category/some-category"
]
```

### 3. Run the workflow

Go to **Actions → Import Markaz Products to Shopify → Run workflow**

Optionally paste custom URLs in the input box (overrides `urls.json`):
```
https://www.markaz.app/category/electronics
https://www.markaz.app/category/fashion
```

## What it does

1. Launches a headless Chromium browser (handles JS-rendered pages)
2. Scrapes all product cards on each listing page
3. Visits each product detail page to get full data (price, images, description, variants)
4. Creates products in your Shopify store as **DRAFT** status (won't go live until you publish)
5. Skips products that already exist (deduplication by title)
6. Uploads a `scraped-products.json` artifact you can inspect

## Notes

- Products are created with `vendor: "Markaz"` and tagged `markaz-import`
- Prices are imported as-is (PKR) — adjust currency/pricing in Shopify after import
- Images are pulled directly from Markaz's CDN by Shopify
