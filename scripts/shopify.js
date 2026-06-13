/**
 * Shopify Admin API client — creates products via GraphQL
 */

const SHOPIFY_STORE = process.env.SHOPIFY_STORE_URL;   // e.g. my-store.myshopify.com
const SHOPIFY_TOKEN = process.env.SHOPIFY_ADMIN_TOKEN; // Admin API access token

if (!SHOPIFY_STORE || !SHOPIFY_TOKEN) {
  throw new Error('Missing SHOPIFY_STORE_URL or SHOPIFY_ADMIN_TOKEN environment variables');
}

const API_URL = `https://${SHOPIFY_STORE}/admin/api/2024-04/graphql.json`;

async function gql(query, variables = {}) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': SHOPIFY_TOKEN,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) throw new Error(`Shopify API error: ${res.status} ${await res.text()}`);
  const json = await res.json();
  if (json.errors) throw new Error(`GraphQL errors: ${JSON.stringify(json.errors)}`);
  return json.data;
}

async function productExists(title) {
  const data = await gql(`
    query ($query: String!) {
      products(first: 1, query: $query) {
        edges { node { id title } }
      }
    }
  `, { query: `title:'${title.replace(/'/g, "\\'")}'` });

  return data.products.edges.length > 0;
}

async function createProduct(product) {
  const { title, price, comparePrice, description, images, category, variants, url } = product;

  if (!title) { console.warn('  Skipping product with no title'); return null; }

  // Check duplicate
  if (await productExists(title)) {
    console.log(`  Skipping duplicate: ${title}`);
    return null;
  }

  const input = {
    title,
    bodyHtml: description || `<p>Source: <a href="${url}">${url}</a></p>`,
    vendor: 'Markaz',
    productType: category || '',
    tags: ['markaz-import'],
    status: 'DRAFT',
  };

  // Create product
  const createData = await gql(`
    mutation productCreate($input: ProductInput!) {
      productCreate(input: $input) {
        product { id title variants(first: 1) { edges { node { id } } } }
        userErrors { field message }
      }
    }
  `, { input });

  const errors = createData.productCreate.userErrors;
  if (errors.length) throw new Error(`Product create errors: ${JSON.stringify(errors)}`);

  const createdProduct = createData.productCreate.product;
  const productId = createdProduct.id;
  const variantId = createdProduct.variants.edges[0]?.node.id;

  // Set price on default variant
  if (variantId && price) {
    await gql(`
      mutation productVariantUpdate($input: ProductVariantInput!) {
        productVariantUpdate(input: $input) {
          productVariant { id price compareAtPrice }
          userErrors { field message }
        }
      }
    `, {
      input: {
        id: variantId,
        price: parseFloat(price).toFixed(2),
        compareAtPrice: comparePrice ? parseFloat(comparePrice).toFixed(2) : null,
      }
    });
  }

  // Attach images
  if (images?.length) {
    const imageInputs = images.slice(0, 5).map(src => ({ src, altText: title }));
    await gql(`
      mutation productCreateMedia($productId: ID!, $media: [CreateMediaInput!]!) {
        productCreateMedia(productId: $productId, media: $media) {
          media { ... on MediaImage { image { url } } }
          mediaUserErrors { field message }
        }
      }
    `, { productId, media: imageInputs.map(img => ({ originalSource: img.src, alt: img.altText, mediaContentType: 'IMAGE' })) });
  }

  console.log(`  Created: ${title} (${productId})`);
  return productId;
}

export async function pushToShopify(products) {
  const results = { created: 0, skipped: 0, failed: 0 };

  for (const product of products) {
    try {
      const id = await createProduct(product);
      if (id) results.created++;
      else results.skipped++;
    } catch (err) {
      console.error(`  Error creating "${product.title}": ${err.message}`);
      results.failed++;
    }
  }

  return results;
}
