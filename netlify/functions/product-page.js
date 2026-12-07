// netlify/functions/product-page.js
//
// GET /p/<product id>   (routed here by _redirects)
//
// A real, stand-alone page for one product, built on the server from the
// live catalogue (products-data.js on GitHub) so that:
//   * Google can read the name, price, photo and availability straight
//     from the page (Merchant Center checks this against the feed),
//   * it looks like the product popup customers already know, and
//   * the same popup scripts run on it (gallery, wishlist, cart, share).
// The catalogue pages and popups are not touched by this at all.

const { fetchProductsFromGitHub } = require('./_order-shared');
const P = require('./_product-shared');
const T = require('./_product-template');

const CARE = {
  saree: {
    title: 'Saree Care &amp; Storage',
    items: [
      'Dry clean recommended for the first few washes, especially for zari borders and heavily woven pallus.',
      'If hand-washing later, use a mild, pH-neutral detergent in cool water, and wash the saree alone the first two or three times to check for colour bleeding.',
      'Dry flat or on a padded hanger in the shade — direct sunlight can fade silk and dull the zari over time.',
      'Iron on a low, silk-safe setting, ideally with a thin cotton cloth between the iron and the fabric, and avoid pressing directly over zari work.',
      'Store folded in a breathable cotton or muslin cloth rather than plastic, and refold along different lines every few months to prevent permanent crease lines.',
      'Keep away from direct moisture and humidity; a few neem leaves or silica packets in storage help deter pests without staining the fabric.'
    ]
  },
  jewellery: {
    title: 'Artificial Jewellery Care',
    items: [
      'This is artificial / imitation fashion jewellery, not precious metal — a little extra care goes a long way in keeping it looking its best.',
      'Avoid direct contact with perfume, water, and cosmetics, as these can dull or discolour the plating over time.',
      'Store in a dry, airtight pouch or box, away from direct sunlight and humidity, when not in use.',
      'Wipe gently with a soft, dry cloth after each wear to remove sweat and natural oils.',
      'Remove before swimming, bathing, or exercising to prevent tarnishing.',
      'Avoid contact with hard surfaces to protect stones, beads, and plated finishes from scratches.'
    ]
  },
  accessory: {
    title: 'Accessory Care',
    items: [
      'Keep away from direct heat and excess humidity to help the piece hold its shape and colour longer.',
      'Store flat or gently cushioned in a box to prevent crushing or bending.',
      'Avoid spraying perfume or hairspray directly onto the piece, as this can cause discolouration.',
      'Dust gently with a soft, dry brush or cloth rather than washing with water.',
      'Keep away from direct sunlight for extended periods to prevent fading.'
    ]
  }
};

// Same idea as getRelatedProducts() in script.js.
function related(all, product) {
  const dept = product.department || 'saree';
  const pool = all.filter(function (p) {
    return p.id !== product.id && !P.isSold(p) && (p.department || 'saree') === dept;
  });
  const sameSeries = product.series ? pool.filter(function (p) { return p.series === product.series; }) : [];
  if (sameSeries.length >= 4) return sameSeries.slice(0, 6);
  const picked = {};
  sameSeries.forEach(function (p) { picked[p.id] = true; });
  const rest = pool.filter(function (p) { return !picked[p.id]; }).sort(function (a, b) {
    return Math.abs(P.effectivePrice(a) - P.effectivePrice(product)) - Math.abs(P.effectivePrice(b) - P.effectivePrice(product));
  });
  return sameSeries.concat(rest).slice(0, 6);
}

function fill(tpl, map) {
  return tpl.replace(/\{\{([A-Z]+)\}\}/g, function (m, k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : m; });
}

function html(status, body, extraHeaders) {
  return {
    statusCode: status,
    headers: Object.assign({ 'Content-Type': 'text/html; charset=utf-8' }, extraHeaders || {}),
    body: body
  };
}

function notFound() {
  return html(404,
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex">' +
    '<title>Item not found — Pavnika by Saranya</title><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="font-family:Georgia,serif;text-align:center;padding:90px 20px;color:#2b0d1a">' +
    '<h1>We couldn’t find that item</h1><p>It may have been removed.</p>' +
    '<p><a href="/collections" style="color:#2b0d1a">Browse sarees</a> &middot; <a href="/jewellery-accessories" style="color:#2b0d1a">Browse jewellery</a></p>' +
    '</body></html>',
    { 'Cache-Control': 'public, max-age=60' });
}

exports.handler = async function (event) {
  // The ID normally arrives from the _redirects rule (?id=...), but also
  // read it from the address that was actually requested (/p/ID), so the
  // page still works if the redirect doesn't pass the parameter along.
  let raw = ((event.queryStringParameters || {}).id || '').trim();
  if (!raw || raw === ':id') {
    const src = String(event.rawUrl || event.path || '');
    const m = src.match(/\/p\/([^/?#]+)/);
    raw = m ? decodeURIComponent(m[1]).trim() : '';
  }
  if (!raw || raw.length > 40 || !/^[A-Za-z0-9_-]+$/.test(raw)) return notFound();

  let all;
  try {
    all = (await fetchProductsFromGitHub()).products;
  } catch (err) {
    console.error('product-page: could not load catalogue', err);
    return html(503, '<!doctype html><title>Please try again</title><p>Please try again in a moment.</p>', { 'Cache-Control': 'no-store' });
  }
  const p = all.find(function (x) { return String(x.id).toLowerCase() === raw.toLowerCase(); });
  if (!p) return notFound();

  const sold = P.isSold(p);
  const saree = P.isSaree(p);
  const imgs = P.images(p);
  const title = P.displayName(p);
  const seoT = P.seoTitle(p);
  const desc = P.longDescription(p);
  const canon = P.pageUrl(p);
  const price = P.effectivePrice(p);

  const meta = saree
    ? ((p.design || '') + (p.sareeType ? ' · ' + p.sareeType : '') + (sold ? ' · Sold Out' : ''))
    : ((p.department === 'jewellery' ? (p.colour || '') : (p.note || '')) + (sold ? ' · Sold Out' : ''));

  const thumbs = imgs.length > 1 ? imgs.map(function (src, i) {
    return '<button type="button" class="thumb-item' + (i === 0 ? ' is-active' : '') + '" data-index="' + i + '"><img src="' + P.esc(src) + '" alt="View ' + (i + 1) + ' thumbnail"></button>';
  }).join('') : '';
  const stage = imgs.map(function (src, i) {
    return '<img src="' + P.esc(src) + '" alt="' + P.esc(seoT) + (i ? ' – view ' + (i + 1) : '') + '"' + (i === 0 ? ' class="is-active"' : ' loading="lazy"') + '>';
  }).join('');

  const rel = related(all, p);
  const relHtml = rel.length
    ? '<div class="related-sarees-block" id="related-sarees-block" style="display:block;"><p class="related-sarees-title">You May Also Like</p><div class="related-sarees-scroll" id="related-sarees-scroll">' +
      rel.map(function (r) {
        const ri = P.images(r)[0] || '';
        return '<div class="related-saree-item" data-id="' + P.esc(r.id) + '"><img src="' + P.esc(ri) + '" alt="' + P.esc(P.displayName(r)) + '" loading="lazy"><p class="rs-name">' + P.esc(P.displayName(r)) + '</p><p class="rs-price">AED ' + P.money(P.effectivePrice(r)) + '</p></div>';
      }).join('') + '</div></div>'
    : '<div class="related-sarees-block" id="related-sarees-block" style="display:none;"><p class="related-sarees-title">You May Also Like</p><div class="related-sarees-scroll" id="related-sarees-scroll"></div></div>';

  const care = CARE[p.department || 'saree'] || CARE.saree;
  const careHtml = '<div class="care-accordion" style="display:block;"><button type="button" class="care-accordion-toggle" id="care-accordion-toggle" aria-expanded="false"><span id="care-accordion-title">' + care.title + '</span><span class="care-accordion-icon" aria-hidden="true">+</span></button><div class="care-accordion-panel" id="care-accordion-panel" hidden><ul id="care-accordion-list">' +
    care.items.map(function (i) { return '<li>' + i + '</li>'; }).join('') + '</ul></div></div>';

  const wasHtml = P.hasSale(p)
    ? '<span class="lightbox-price-was" id="lightbox-price-was" style="display:inline;">AED ' + P.money(p.price) + '</span>'
    : '<span class="lightbox-price-was" id="lightbox-price-was" style="display:none;"></span>';
  const actions = sold
    ? '<button type="button" disabled>Sold Out</button>'
    : '<button type="button" class="btn-add-cart" id="lightbox-add-cart">Add to Cart</button><button type="button" class="btn-buy-now" id="lightbox-buy-now">Buy Now</button>';

  const backUrl = saree ? '/collections' : '/jewellery-accessories';
  const popup = fill(T.POPUP, {
    TITLE: P.esc(title), CODE: 'Code: ' + P.esc(P.codeOf(p)), META: P.esc(meta),
    TAGS: P.buildTags(p).map(function (t) { return '<span>' + P.esc(t) + '</span>'; }).join(''),
    DESCRIPTION: P.esc(P.buildDescription(p)),
    WAS: wasHtml, PRICE: 'AED ' + P.money(price),
    THUMBS: thumbs, STAGE: stage, ACTIONS: actions, RELATED: relHtml, CARE: careHtml
  });

  const popupWithLink = popup.replace('&larr; Back</button>', '&larr; Back</button><a class="page-collection-link" href="' + backUrl + '">' + (saree ? 'Go to Collection' : 'Go to Jewellery') + ' &rarr;</a>');
  const wrapper = '<div class="lightbox-overlay lightbox-page lightbox-theme-light' + (saree ? ' lightbox-saree-colors' : '') +
    '" data-product-id="' + P.esc(p.id) + '" data-back="' + backUrl + '">' + popupWithLink + '</div>';

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: seoT,
    sku: p.id,
    description: desc,
    image: imgs,
    brand: { '@type': 'Brand', name: 'Pavnika' },
    category: saree ? 'Sarees' : (p.type || 'Jewellery'),
    offers: {
      '@type': 'Offer',
      url: canon,
      priceCurrency: 'AED',
      price: price.toFixed(2),
      itemCondition: 'https://schema.org/NewCondition',
      availability: sold ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
      seller: { '@type': 'Organization', name: 'Pavnika by Saranya' }
    }
  };
  if (saree && p.material) ld.material = p.material;
  if (p.shade) ld.color = p.shade;

  const page = fill(T.PAGE, {
    PAGETITLE: P.esc(seoT + ' | Pavnika by Saranya'),
    DESC: P.esc(desc.length > 300 ? desc.slice(0, 297) + '...' : desc),
    CANON: P.esc(canon),
    OGIMG: P.esc(imgs[0] || ''),
    ROBOTS: '',
    JSONLD: JSON.stringify(ld).replace(/</g, '\\u003c'),
    LIGHTBOX: wrapper
  });

  return html(200, page, {
    // Short browser cache; the CDN keeps it a few minutes so repeat visits
    // and Google's crawler don't each hit GitHub, but a sale shows quickly.
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Netlify-CDN-Cache-Control': 'public, s-maxage=300, stale-while-revalidate=300'
  });
};
