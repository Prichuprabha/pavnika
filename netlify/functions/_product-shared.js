// netlify/functions/_product-shared.js
//
// Shared by product-page.js (the /p/ID pages) and google-feed.js (the
// Google Merchant Center product feed). Everything here mirrors what the
// catalogue and the product popup already do in script.js, so a product
// looks the same -- same name, price, tags, wording -- wherever it shows.

const SITE = 'https://pavnika.ae';

function effectivePrice(p) {
  const hasSale = p && p.salePrice && Number(p.salePrice) > 0 && Number(p.salePrice) < Number(p.price);
  return hasSale ? Number(p.salePrice) : Number((p && p.price) || 0);
}
function hasSale(p) {
  return !!(p && p.salePrice && Number(p.salePrice) > 0 && Number(p.salePrice) < Number(p.price));
}
function isSold(p) {
  return !!(p && (p.sold || (p.quantity !== null && p.quantity !== undefined && Number(p.quantity) <= 0)));
}
function isSaree(p) { return (p.department || 'saree') === 'saree'; }
function money(n) {
  return Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function esc(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function titleCase(s) {
  return String(s || '').toLowerCase().replace(/\b\w/g, function (c) { return c.toUpperCase(); });
}
function images(p) {
  const list = (p.images && p.images.length) ? p.images : (p.image ? [p.image] : []);
  return list.map(function (u) { return String(u).replace(/^http:\/\//, 'https://'); });
}
// Same rule as itemDisplayName() in script.js.
function displayName(p) {
  if (p.department === 'jewellery') return p.type + (p.colour ? ' \u2014 ' + p.colour : '');
  if (p.department === 'accessory') return p.type || 'Accessory';
  return p.material || p.design || p.id;
}
function buildTags(p) {
  const tags = [];
  if (!isSaree(p)) {
    if (p.department === 'jewellery') { tags.push('Fashion Jewellery'); if (p.colour) tags.push(p.colour); }
    if (p.department === 'accessory' && p.type) tags.push(p.type);
    return tags;
  }
  if (p.series) tags.push(titleCase(p.series) + ' Series');
  if (p.category) tags.push(p.category);
  if (p.type) tags.push(p.type);
  if (p.pattern) tags.push(p.pattern);
  return tags;
}
// Same sentence the popup builds.
function buildDescription(p) {
  if (!isSaree(p)) {
    if (p.department === 'jewellery') {
      const bits = ['Fashion jewellery \u2014 ' + String(p.type || '').toLowerCase()];
      if (p.colour) bits.push('in ' + p.colour.toLowerCase());
      if (p.note) bits.push(p.note);
      return bits.join(', ') + '.';
    }
    const a = [p.type || 'Accessory'];
    if (p.note) a.push(p.note);
    return a.join(' \u2014 ') + '.';
  }
  const bits = [];
  let opening = 'A';
  if (p.design) opening += ' ' + p.design + ' design';
  if (p.type) opening += ' ' + p.type; else opening += ' saree';
  bits.push(opening.trim());
  if (p.sareeType) bits.push('in ' + p.sareeType);
  if (p.pattern) bits.push('featuring a ' + p.pattern);
  let sentence = bits.join(', ');
  if (p.series) sentence += ' \u2014 part of our ' + titleCase(p.series) + ' series';
  return sentence + '.';
}
// "Code: VW006" -- baseId for grouped jewellery, like the popup.
function codeOf(p) { return p.baseId || p.id; }

// Longer, search-friendly title used for the page <title> and the Google feed.
function seoTitle(p) {
  let t;
  if (isSaree(p)) {
    t = displayName(p) + ' Saree' + (p.sareeType ? ' \u2013 ' + p.sareeType : '');
  } else if (p.department === 'jewellery') {
    t = displayName(p) + (p.note ? ' \u2013 ' + p.note : '');
  } else {
    t = displayName(p) + (p.note ? ' \u2013 ' + p.note : '');
  }
  return t.length > 150 ? t.slice(0, 147) + '...' : t;
}
function longDescription(p) {
  const bits = [buildDescription(p)];
  if (isSaree(p)) {
    if (p.material) bits.push('Fabric: ' + p.material + '.');
    if (p.shade) bits.push('Colour: ' + p.shade + '.');
  }
  bits.push('Handpicked by Pavnika by Saranya, Dubai. Delivered across the UAE.');
  return bits.join(' ');
}
const JEWEL_CATEGORY = {
  'Earrings': 'Apparel & Accessories > Jewelry > Earrings',
  'Necklaces': 'Apparel & Accessories > Jewelry > Necklaces',
  'Long Harams': 'Apparel & Accessories > Jewelry > Necklaces',
  'Bangles & Bracelets': 'Apparel & Accessories > Jewelry > Bracelets',
  'Jewellery Sets': 'Apparel & Accessories > Jewelry'
};
function googleCategory(p) {
  if (isSaree(p)) return 'Apparel & Accessories > Clothing > Traditional & Ceremonial Clothing > Saris & Lehengas';
  if (p.department === 'jewellery') return JEWEL_CATEGORY[p.type] || 'Apparel & Accessories > Jewelry';
  return 'Apparel & Accessories > Clothing Accessories';
}
function productType(p) {
  if (isSaree(p)) return 'Sarees > ' + (p.material || 'Silk Sarees');
  if (p.department === 'jewellery') return 'Jewellery > ' + (p.type || 'Jewellery');
  return 'Accessories > ' + (p.type || 'Accessories');
}
function pageUrl(p) { return SITE + '/p/' + encodeURIComponent(p.id); }

module.exports = {
  SITE, effectivePrice, hasSale, isSold, isSaree, money, esc, titleCase, images,
  displayName, buildTags, buildDescription, codeOf, seoTitle, longDescription,
  googleCategory, productType, pageUrl
};
