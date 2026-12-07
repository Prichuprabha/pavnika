// netlify/functions/google-feed.js
//
// GET /feeds/google-products.xml   (routed here by _redirects)
//
// The product feed Google Merchant Center fetches on a schedule. It is
// built from the live catalogue, so price changes and sold items follow
// automatically; every link points at the product's own /p/ID page.
//
// STARTER SET: until the first products are approved in Merchant Center,
// only the IDs below are listed. Setting the Netlify environment variable
// FEED_ALL=1 switches the feed to every in-stock product.

const { fetchProductsFromGitHub } = require('./_order-shared');
const P = require('./_product-shared');

const STARTER_IDS = ['FV010', 'VW006', 'BB019', 'SA004', 'SO011', 'GG002', 'PP002', 'PS002',
                     'ER007', 'BR002-28', 'NK008', 'JS001'];

function tag(name, value) {
  if (value === undefined || value === null || value === '') return '';
  return '    <g:' + name + '>' + P.esc(value) + '</g:' + name + '>\n';
}
function colourOf(p) {
  // Merchant Center wants up to 3 colours separated by "/"
  const c = (p.shade || p.colour || '').replace(/\s*\/\s*/g, '/').trim();
  return c || '';
}

exports.handler = async function () {
  let all;
  try {
    all = (await fetchProductsFromGitHub()).products;
  } catch (err) {
    console.error('google-feed: could not load catalogue', err);
    return { statusCode: 503, headers: { 'Content-Type': 'text/plain', 'Retry-After': '300' }, body: 'Temporarily unavailable' };
  }
  const useAll = process.env.FEED_ALL === '1';
  const list = all.filter(function (p) {
    if (!useAll) return STARTER_IDS.indexOf(p.id) !== -1;
    return !P.isSold(p) && P.images(p).length && (p.department === 'jewellery' || P.isSaree(p));
  });

  let out = '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n<channel>\n' +
    '  <title>Pavnika by Saranya</title>\n  <link>' + P.SITE + '</link>\n  <description>Kanchipuram silk sarees and fashion jewellery, delivered across the UAE.</description>\n';
  list.forEach(function (p) {
    const imgs = P.images(p);
    if (!imgs.length) return;
    const price = P.effectivePrice(p);
    out += '  <item>\n' +
      tag('id', p.id) +
      tag('title', P.seoTitle(p)) +
      tag('description', P.longDescription(p)) +
      tag('link', P.pageUrl(p)) +
      tag('image_link', imgs[0]) +
      imgs.slice(1, 10).map(function (u) { return tag('additional_image_link', u); }).join('') +
      tag('availability', P.isSold(p) ? 'out_of_stock' : 'in_stock') +
      tag('price', P.money(P.hasSale(p) ? p.price : price).replace(/,/g, '') + ' AED') +
      (P.hasSale(p) ? tag('sale_price', price.toFixed(2) + ' AED') : '') +
      tag('condition', 'new') +
      tag('brand', 'Pavnika') +
      tag('identifier_exists', 'no') +
      tag('google_product_category', P.googleCategory(p)) +
      tag('product_type', P.productType(p)) +
      tag('color', colourOf(p)) +
      (P.isSaree(p) ? tag('material', p.material) : '') +
      tag('gender', 'female') +
      tag('age_group', 'adult') +
      '  </item>\n';
  });
  out += '</channel>\n</rss>\n';

  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'Netlify-CDN-Cache-Control': 'public, s-maxage=300, stale-while-revalidate=300'
    },
    body: out
  };
};
