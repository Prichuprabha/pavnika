// netlify/functions/journal-page.js
//
// GET /journal/<slug>   (routed here by _redirects)
//
// One shared layout for every Journal article, and the three category
// pages (Heritage, Saree Guide, Behind the scenes). Articles live in
// journal/articles.json: adding one means adding an entry there plus its
// photos, never copying an HTML page.

const SHELL = require('./_story-shell');
const ARTICLES = require('../../journal/articles.json');

const CATS = {
  'heritage': { name: 'The Heritage', tag: 'The Heritage', intro: 'Stories behind India\u2019s timeless weaves: where they come from, who makes them and why they last.', img: '/assets/journal/tile-heritage-v2.jpg' },
  'saree-guide': { name: 'The Saree Guide', tag: 'Saree guide', intro: 'Understand silk, zari and craftsmanship, explained calmly and simply.', img: '/assets/journal/tile-guide-v2.jpg' },
  'behind-the-scenes': { name: 'Behind the scenes', tag: 'Behind the scenes', intro: 'How Pavnika chooses, checks and brings every saree from the loom to Dubai.', img: '/assets/journal/behind-scenes/cover.jpg' }
};

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function html(status, body) {
  return { statusCode: status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Netlify-CDN-Cache-Control': 'public, s-maxage=300, stale-while-revalidate=300', 'Cache-Control': 'public, max-age=0, must-revalidate' }, body };
}
function notFound() {
  return { statusCode: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: '<!doctype html><meta charset="utf-8"><title>Page not found</title><p style="font-family:sans-serif;padding:40px">We couldn\u2019t find that page. <a href="/journal">Back to the Journal</a></p>' };
}
function live() { return ARTICLES.filter(function (a) { return a.live !== false; }); }
function page(title, desc, canon, robots, ld, body) {
  const head = SHELL.HEAD.replace('{{TITLE}}', esc(title)).replace('{{DESC}}', esc(desc)).replace('{{CANON}}', esc(canon)).replace('{{LD}}', ld || '').replace('{{ROBOTS}}', robots || '');
  return html(200, head + '\n' + body + '\n' + SHELL.FOOT);
}
const NOINDEX = '<meta name="robots" content="noindex,nofollow">';
const PH_ICO = '<svg viewBox="0 0 64 52" fill="none" aria-hidden="true"><rect x="3" y="3" width="58" height="46" rx="8" stroke="#fbf1e8" stroke-width="5"/><circle cx="21" cy="19" r="5.5" fill="#fbf1e8"/><path d="M6 44l17-17 10 10 8-8 17 17z" fill="#fbf1e8"/></svg>';

function card(a) {
  const c = CATS[a.category] || {};
  return '<a class="jh-card" href="/journal/' + esc(a.slug) + '"><div class="im"><img src="' + esc(a.hero && a.hero.src) + '" alt="' + esc(a.hero && a.hero.alt) + '" loading="lazy"></div>' +
    '<span class="k">' + esc(c.tag || '') + '</span><h3>' + esc(a.title) + '</h3><p>' + esc(a.intro) + '</p><span class="r">Read the story &rarr;</span></a>';
}
function soonCards(cat) {
  return ARTICLES.filter(function (a) { return a.soon === true && a.live === false && a.category === cat; }).map(function (a) {
    return '<div class="jh-card skx soon" aria-hidden="true"><div class="im">' + PH_ICO + '</div><span class="k">' + esc((CATS[cat] || {}).tag || '') + '</span><h3>' + esc(a.title) + '</h3><p>' + esc(a.intro) + '</p><span class="r">Coming soon</span></div>';
  });
}
function placeholders(n) {
  let s = '';
  for (let i = 0; i < n; i++) s += '<div class="jh-card skx" aria-hidden="true"><div class="im">' + PH_ICO + '</div><span class="k">Coming soon</span><h3>More stories on their way</h3></div>';
  return s;
}

function hubPage(slug) {
  const c = CATS[slug];
  const list = live().filter(function (a) { return a.category === slug; });
  const soon = soonCards(slug);
  const body = '<article class="ja jh"><div class="jh-wrap"><nav class="ja-crumbs"><a href="/journal">The Pavnika Saree Journal</a> <span>/</span> <span>' + esc(c.name) + '</span></nav>' +
    '<header class="ja-head"><span class="ja-tag">The Pavnika Saree Journal</span><h1>' + esc(c.name) + '</h1><p class="ja-intro">' + esc(c.intro) + '</p></header>' +
    '<div class="jh-grid">' + list.map(card).join('') + soon.join('') + placeholders(Math.max(0, 3 - list.length - soon.length)) + '</div>' +
    '<section class="ja-more"><a href="/journal" class="jx-link">&larr; Back to the Journal</a></section></div></article>';
  return page(c.name + ' | The Pavnika Saree Journal', c.intro, 'https://pavnika.ae/journal/' + slug, NOINDEX, '', body);
}

function blockHtml(b) {
  if (b.t === 'h2' || b.t === 'h3' || b.t === 'p') return '<' + b.t + '>' + esc(b.x) + '</' + b.t + '>';
  if (b.t === 'fig') return '<figure><img src="' + esc(b.src) + '" alt="' + esc(b.alt) + '" loading="lazy"' + '>' + (b.caption ? '<figcaption>' + esc(b.caption) + '</figcaption>' : '') + '</figure>';
  return '';
}

// Four random in-stock sarees on every page load (same rule as before).
const SHUFFLE = '<script>document.addEventListener("DOMContentLoaded",function(){try{var P=window.PRODUCTS||[],g=document.querySelector(".ja-shop-grid");if(!g||!P.length)return;var ok=P.filter(function(p){return(p.department||"saree")==="saree"&&!p.sold&&!(p.quantity!==null&&p.quantity!==undefined&&Number(p.quantity)<=0)&&(p.image||(p.images&&p.images[0]))});if(ok.length<4)return;for(var i=ok.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=ok[i];ok[i]=ok[j];ok[j]=t}function e(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;")}g.innerHTML=ok.slice(0,4).map(function(p){var pr=(p.salePrice&&Number(p.salePrice)>0&&Number(p.salePrice)<Number(p.price))?Number(p.salePrice):Number(p.price);return"<a class=\\"ja-shop-card\\" href=\\"/p/"+e(p.id)+"\\"><img src=\\""+e((p.images&&p.images[0])||p.image)+"\\" alt=\\""+e(p.material||p.type)+"\\" loading=\\"lazy\\"><span class=\\"n\\">"+e(p.material||p.design||p.id)+"</span><span class=\\"d\\">"+e(p.sareeType||"")+"</span><span class=\\"pr\\">AED "+pr.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+"</span></a>"}).join("")}catch(x){}});</script>';
function shareHtml(a) {
  return '<div class="bs-share" data-title="' + esc(a.title) + ' | The Pavnika Saree Journal"><span class="bs-share-l">Share this article</span><div class="bs-share-b">' +
    '<button type="button" class="bs-sh bs-sh-native" hidden><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>Share</button>' +
    '<a class="bs-sh bs-sh-wa" target="_blank" rel="noopener" href="#"><svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M20.5 3.5A11.8 11.8 0 0 0 2.2 17.8L1 23l5.3-1.4A11.8 11.8 0 0 0 12 23a11.8 11.8 0 0 0 8.5-19.5zM12 21a9.8 9.8 0 0 1-5-1.4l-.4-.2-3.1.8.8-3-.2-.4A9.8 9.8 0 1 1 12 21zm5.4-7.3c-.3-.1-1.7-.8-2-.9s-.5-.1-.7.1-.8.9-.9 1.1-.3.2-.6 0a8 8 0 0 1-2.4-1.5 9 9 0 0 1-1.6-2c-.2-.3 0-.4.1-.6l.4-.5.3-.5v-.5c0-.1-.7-1.6-.9-2.2s-.5-.5-.7-.5h-.6a1.1 1.1 0 0 0-.8.4 3.3 3.3 0 0 0-1 2.4 5.7 5.7 0 0 0 1.2 3 13 13 0 0 0 5 4.4c1.8.7 2.5.8 3.4.7a2.9 2.9 0 0 0 1.9-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.3-.2-.6-.3z"/></svg>WhatsApp</a>' +
    '<button type="button" class="bs-sh bs-sh-copy"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg><span>Copy link</span></button></div></div>' +
    '<script>(function(){var b=document.querySelector(".bs-share");if(!b)return;var u=location.href.split("#")[0],t=b.getAttribute("data-title");var n=b.querySelector(".bs-sh-native");if(navigator.share){n.hidden=false;n.addEventListener("click",function(){navigator.share({title:t,text:t,url:u}).catch(function(){})})}b.querySelector(".bs-sh-wa").href="https://wa.me/?text="+encodeURIComponent(t+" "+u);var c=b.querySelector(".bs-sh-copy");c.addEventListener("click",function(){var d=function(){var s=c.querySelector("span");s.textContent="Link copied";setTimeout(function(){s.textContent="Copy link"},2000)};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(u).then(d,function(){})}else{var i=document.createElement("input");i.value=u;document.body.appendChild(i);i.select();try{document.execCommand("copy");d()}catch(e){}document.body.removeChild(i)}})})();<\/script>';
}

function articlePage(a) {
  const c = CATS[a.category] || { name: 'The Journal' };
  const meta = [a.author ? 'By ' + a.author : '', a.date, a.readMinutes ? a.readMinutes + ' min read' : ''].filter(Boolean).map(esc).join(' &nbsp;&middot;&nbsp; ');
  const canon = 'https://pavnika.ae/journal/' + a.slug;
  const ld = '<script type="application/ld+json">' + JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Article', headline: a.title, description: a.intro,
    author: { '@type': 'Person', name: a.author || 'Saranya' }, publisher: { '@type': 'Organization', name: 'Pavnika by Saranya' }, mainEntityOfPage: canon
  }).replace(/</g, '\\u003c') + '</script>';
  const others = live().filter(function (x) { return x.slug !== a.slug && x.category === a.category; }).slice(0, 3);
  const more = others.length ? '<section class="jh-more"><h2>More from ' + esc(c.name) + '</h2><div class="jh-grid">' + others.map(card).join('') + '</div></section>' : '';
  const shop = a.showSarees === false ? '' : '<section class="ja-shop"><h2>Sarees from our latest selection</h2><div class="ja-shop-grid"></div><div class="ja-shop-cta"><a href="/collections" class="jx-btn">Browse all sarees &rarr;</a></div></section>' + SHUFFLE;
  const body = '<article class="ja"><div class="ja-wrap"><nav class="ja-crumbs"><a href="/journal">The Pavnika Saree Journal</a> <span>/</span> <a href="/journal/' + esc(a.category) + '">' + esc(c.name) + '</a> <span>/</span> <span class="cur">' + esc(a.title) + '</span></nav>' +
    '<header class="ja-head"><span class="ja-tag">' + esc(c.tag || c.name) + '</span><h1>' + esc(a.title) + '</h1><p class="ja-intro">' + esc(a.intro) + '</p><span class="ja-meta">' + meta + '</span></header>' +
    (a.hero && a.hero.src ? '<img class="ja-hero" src="' + esc(a.hero.src) + '" alt="' + esc(a.hero.alt) + '" width="1503" height="1046">' : '') +
    '<div class="ja-body">' + (a.body || []).map(blockHtml).join('\n') + '</div>' + shareHtml(a) + shop +
    '<section class="ja-more"><a href="/journal/' + esc(a.category) + '" class="jx-link">&larr; Back to ' + esc(c.name) + '</a></section></div>' + more + '</article>';
  return page(a.title + ' | The Pavnika Saree Journal', a.intro.slice(0, 160), canon, a.indexable ? '' : NOINDEX, ld, body);
}

exports.handler = async function (event) {
  const m = String(event.rawUrl || event.path || '').match(/\/journal\/([^/?#]+)/);
  const slug = m ? decodeURIComponent(m[1]).trim().toLowerCase() : '';
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) return notFound();
  if (CATS[slug]) return hubPage(slug);
  const a = live().find(function (x) { return x.slug.toLowerCase() === slug; });
  return a ? articlePage(a) : notFound();
};
