// netlify/functions/bride-story.js
//
// GET /journal/bride/<slug>   (routed here by _redirects)
//
// One shared page layout for every bride story. The stories themselves
// live in journal/stories.json (one entry per bride), so adding or
// editing a story never means copying or touching an HTML page.

const SHELL = require('./_story-shell');
const STORIES = require('../../journal/stories.json');

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function html(status, body, extra) {
  return { statusCode: status, headers: Object.assign({ 'Content-Type': 'text/html; charset=utf-8' }, extra || {}), body };
}
function notFound() {
  return html(404, '<!doctype html><meta charset="utf-8"><title>Story not found</title><p style="font-family:sans-serif;padding:40px">We couldn’t find that story. <a href="/journal">Back to the Journal</a></p>', { 'Cache-Control': 'no-store' });
}

function heroHtml(st) {
  const h = st.hero || {};
  const bg = h.image ? ' style="--bh-img:url(' + esc(h.image) + ');--bh-img-m:url(' + esc(h.imageMobile || h.image) + ')' + (h.position ? ';background-position:' + esc(h.position) : '') + '"' : '';
  const meta = [st.place ? st.place + ' Bride' : '', st.date].filter(Boolean).map(esc).join(' &nbsp;&middot;&nbsp; ') + (st.sample ? ' &nbsp;&middot;&nbsp; sample story' : '');
  return '<header class="bh"' + bg + '><div class="bh-in"><div class="tag">Pavnika Brides</div><h1>' + esc(st.couple) +
    '</h1><p>' + esc(st.title) + '</p><div class="meta">' + meta + '</div></div></header>';
}

// Optional: shown only when a story has a "video" entry, so stories
// without one have no empty space.
function videoHtml(st) {
  const v = st.video;
  if (!v || !v.src) return '';
  const icoOn = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.3 5.7a9 9 0 0 1 0 12.6"/></svg>';
  const icoOff = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="m16 9.5 5 5m0-5-5 5"/></svg>';
  return '<div class="bs-vid" id="bs-vid" role="button" tabindex="0" aria-label="Tap to turn the sound on or off"><video muted loop playsinline preload="none"' + (v.poster ? ' poster="' + esc(v.poster) + '"' : '') +
    ' data-src="' + esc(v.src) + '"' + (v.srcSmall ? ' data-sm="' + esc(v.srcSmall) + '"' : '') + '></video>' +
    '<span class="bs-vid-snd" aria-hidden="true"><span class="off">' + icoOff + '</span><span class="on">' + icoOn + '</span></span></div>' +
    (v.caption ? '<p class="bs-vid-cap">' + esc(v.caption) + '</p>' : '') +
    // Loads the video only when it is near the screen, pauses it when scrolled away,
    // and on Data Saver / very slow connections waits for a tap.
    '<script>(function(){var w=document.getElementById("bs-vid");if(!w)return;var v=w.querySelector("video"),c=navigator.connection||{},slow=c.saveData||/(^|-)2g$/.test(c.effectiveType||"");' +
    'function load(){if(v.getAttribute("src"))return;var sm=window.matchMedia("(max-width:700px)").matches&&v.dataset.sm;v.src=sm?v.dataset.sm:v.dataset.src;v.load()}' +
    'function play(){var r=v.play();if(r&&r.catch)r.catch(function(){})}' +
    'var ft;function fade(to,ms,done){clearInterval(ft);var from=v.volume,n=Math.max(1,Math.round(ms/40)),i=0;if(from===to){done&&done();return}ft=setInterval(function(){i++;try{v.volume=Math.min(1,Math.max(0,from+(to-from)*i/n))}catch(x){}if(i>=n){clearInterval(ft);done&&done()}},40)}' +
    'function t(){if(!v.getAttribute("src")){load();play()}else if(v.paused)play();var on=v.muted;if(on){v.volume=0;v.muted=false;fade(1,500)}else{fade(0,350,function(){v.muted=true;v.volume=1})}w.classList.toggle("is-sound",on)}' +
    'w.addEventListener("click",t);w.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();t()}});' +
    'if("IntersectionObserver" in window){new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){if(!slow||v.getAttribute("src")){load();play();if(!v.muted){v.volume=0;fade(1,600)}}}else if(!v.paused){if(v.muted)v.pause();else fade(0,500,function(){v.pause()})}})},{rootMargin:"300px 0px"}).observe(w)}else if(!slow){load();play()}})();</script>';
}

function chosenHtml(st) {
  const rows = (st.chosen || []).map(function (c) {
    const im = c.images || [];
    const pill = c.soldOut ? '<span class="bsc-pill">Sold out</span>' : '';
    return '<div class="bsc-row"><div class="bsc-main"><img src="' + esc(im[0]) + '" alt="" loading="lazy"></div>' +
      '<div class="bsc-side"><div><img src="' + esc(im[1]) + '" alt="" loading="lazy"></div><div><img src="' + esc(im[2]) + '" alt="" loading="lazy"></div></div>' +
      '<div class="bsc-tx"><span class="k">' + esc(c.kind) + (c.code && c.code !== 'SAMPLE' ? ' &middot; ' + esc(c.code) : '') + '</span><h4>' + esc(c.name) + '</h4>' + pill +
      '<p>' + esc(c.text) + '</p><a class="more" href="' + esc(c.link || '/collections') + '">See similar &rarr;</a></div></div>';
  });
  if (!rows.length) return '';
  return '<section class="bs-chosen" style="padding:52px 20px"><h2>The Saree She Chose</h2><p class="sub">The pieces from Pavnika she wore on the day</p><div class="bsc">' +
    rows.join('<div class="bsc-div">&#10086;</div>') +
    '</div><p class="note">Love what you see? <a href="/collections">Browse our current sarees</a> or <a href="https://wa.me/971526630307" target="_blank" rel="noopener">message us on WhatsApp</a> and we will help you choose.</p></section>';
}

function moreHtml(st) {
  const others = STORIES.filter(function (x) { return x.slug !== st.slug && x.live !== false; });
  if (!others.length) return '';
  const cards = others.map(function (o) {
    return '<a class="bs-card" href="/journal/bride/' + esc(o.slug) + '"><div class="im"><img src="' + esc((o.collage || o.gallery || [])[0]) + '" alt="" loading="lazy"></div><span class="k">Pavnika Brides</span><h5>' +
      esc(o.couple) + '</h5><span>' + esc(o.place) + ' Bride</span></a>';
  }).join('');
  // "coming soon" placeholders while there are fewer than 4 live stories in total
  const total = STORIES.filter(function (x) { return x.live !== false; }).length;
  const ico = '<svg viewBox="0 0 64 52" fill="none" aria-hidden="true"><rect x="3" y="3" width="58" height="46" rx="8" stroke="#fbf1e8" stroke-width="5"/><circle cx="21" cy="19" r="5.5" fill="#fbf1e8"/><path d="M6 44l17-17 10 10 8-8 17 17z" fill="#fbf1e8"/></svg>';
  const ph = '<div class="bs-card skx" aria-hidden="true"><div class="im">' + ico + '</div><span class="k">Pavnika Brides</span><h5>More stories</h5><span class="q">Coming soon</span></div>';
  const phs = new Array(Math.max(0, Math.min(2, 4 - total)) + 1).join(ph);
  return '<section class="bs-more"><h2>More Bride Stories</h2><div class="bs-more-wrap"><button type="button" class="bs-arrow prev" aria-label="Previous stories" disabled>&#8249;</button><div class="bs-more-g" id="bs-more-g">' + cards +
    phs + '</div><button type="button" class="bs-arrow next" aria-label="Next stories">&#8250;</button></div></section>' +
    '<script>(function(){var g=document.getElementById(\'bs-more-g\');if(!g)return;var w=g.parentNode,p=w.querySelector(\'.prev\'),n=w.querySelector(\'.next\');function u(){p.disabled=g.scrollLeft<4;n.disabled=g.scrollLeft+g.clientWidth>=g.scrollWidth-4}function step(){var c=g.querySelector(\'.bs-card\');return c?c.getBoundingClientRect().width+26:300}p.addEventListener(\'click\',function(){g.scrollBy({left:-step(),behavior:\'smooth\'})});n.addEventListener(\'click\',function(){g.scrollBy({left:step(),behavior:\'smooth\'})});g.addEventListener(\'scroll\',u,{passive:true});window.addEventListener(\'resize\',u);u()})();</script>';
}

exports.handler = async function (event) {
  let slug = ((event.queryStringParameters || {}).slug || '').trim();
  if (!slug || slug === ':slug') {
    const m = String(event.rawUrl || event.path || '').match(/\/journal\/bride\/([^/?#]+)/);
    slug = m ? decodeURIComponent(m[1]).trim() : '';
  }
  if (!slug || !/^[a-z0-9-]+$/i.test(slug)) return notFound();
  const st = STORIES.find(function (x) { return x.slug.toLowerCase() === slug.toLowerCase() && x.live !== false; });
  if (!st) return notFound();

  const canon = 'https://pavnika.ae/journal/bride/' + st.slug;
  const titleText = st.couple + ': ' + st.title + (st.sample ? ' (sample)' : '') + ' | The Pavnika Saree Journal';
  const desc = (st.quote || st.title || '').slice(0, 160);
  const robots = st.indexable ? '' : '<meta name="robots" content="noindex,nofollow">';
  const ld = '<script type="application/ld+json">' + JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Article', headline: st.couple + ': ' + st.title, description: desc,
    author: { '@type': 'Organization', name: 'Pavnika by Saranya' }, publisher: { '@type': 'Organization', name: 'Pavnika by Saranya' },
    mainEntityOfPage: canon
  }).replace(/</g, '\\u003c') + '</script>';

  const head = SHELL.HEAD.replace('{{TITLE}}', esc(titleText)).replace('{{DESC}}', esc(desc)).replace('{{CANON}}', esc(canon)).replace('{{LD}}', ld).replace('{{ROBOTS}}', robots);

  const paras = (st.paragraphs || []).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('');
  const secs = (st.sections || []).map(function (x) {
    return '<div class="bs-sec"><h2>' + esc(x.heading) + '</h2>' + (x.paragraphs || []).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</div>';
  }).join('');
  const gal = (st.gallery || []).map(function (src, i) { return '<figure class="tall"><img src="' + esc(src) + '" alt=""' + (i ? ' loading="lazy"' : '') + '></figure>'; }).join('');
  const body = heroHtml(st) +
    '<section class="bs"><div class="bs-wrap"><div class="bs-crumbs"><a href="/journal">The Pavnika Saree Journal</a> / <a href="/journal#brides">Pavnika Brides</a></div>' +
    '<p class="bs-lead">&ldquo;' + esc(st.quote) + '&rdquo;</p>' + secs + paras + '</div>' + videoHtml(st) + '<div class="bs-gal">' + gal + '</div></section>' +
    chosenHtml(st) + moreHtml(st) +
    '<section class="bs-cta"><h3>Wore Pavnika on your wedding day?</h3><p>We would love to feature you and your saree.</p><a class="b" href="https://wa.me/971526630307?text=Hi%20Pavnika%2C%20I%27d%20love%20to%20share%20my%20wedding%20photos" target="_blank" rel="noopener">Share your wedding photos</a></section>';

  return html(200, head + '\n' + body + '\n' + SHELL.FOOT, { 'Netlify-CDN-Cache-Control': 'public, s-maxage=300, stale-while-revalidate=300', 'Cache-Control': 'public, max-age=0, must-revalidate' });
};
