// A now-fixed bug in the saree-scan tool once registered its service
// worker without a scope, which silently defaulted to covering the
// ENTIRE site rather than just /scan.html — including every page this
// script runs on. That could make "Add to Home Screen" here wrongly
// report the site as already installed, or serve a visitor stale
// scan-tool content on a flaky connection. This cleans up any such
// leftover registration on every page load, harmlessly doing nothing
// once every visitor's browser has already been cleaned up once.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(function (regs) {
    regs.forEach(function (reg) {
      if (reg.scope === location.origin + '/') reg.unregister();
    });
  }).catch(function () {});
}

// If the browser restores this page from its back-forward cache (e.g. the
// customer hits "back" after visiting Nomod's payment page), force a real
// reload — otherwise things like a "Starting payment..." button label or a
// consumed promo code field can be stuck showing stale, frozen state.
window.addEventListener('pageshow', function (e) {
  if (e.persisted) window.location.reload();
});

(function initFrostedHeader() {
  var header = document.querySelector('header.site-header');
  if (!header) return;
  function onScroll() {
    if (window.scrollY > 24) {
      header.classList.add('is-scrolled');
    } else {
      header.classList.remove('is-scrolled');
    }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
})();

// The Sarees / Jewellery & More switcher (.dept-switcher) is two plain
// links -- clicking either is a real page navigation, not a JS toggle,
// so its own thumb transition (style.css, ~line 4441) never used to get
// a chance to play: the browser unloads this page before a CSS
// transition has any time to run. This briefly intercepts the tap so
// that transition plays out in place first, then navigates on to the
// real href once it's done -- the destination page's own switcher is
// hardcoded to the same resting state already
// (data-active="sarees"|"jewellery" per page), so the motion reads as
// one continuous slide straight through the page load rather than a
// snap-then-reload.
// jewellery-accessories.html now has TWO .dept-switcher elements -- the
// desktop one sits first in the DOM, inline inside .dept-switcher-elegant
// between its flourish ornaments, same sliding-thumb design/markup as
// the original mobile-only one -- so this wires every .dept-switcher it
// finds, not just the first. Each is only ever visible at its own
// breakpoint (CSS handles that split), so there's no need to gate this
// by matchMedia any more either -- whichever one a person can actually
// see and click is the one that animates. collections.html, which has
// only one plain .dept-switcher shown at every width, is unaffected.
(function initDeptSwitcherTransition() {
  var THUMB_TRANSITION_MS = 480; // matches .dept-switcher-thumb's own transition duration (style.css) -- slower than a UI micro-interaction normally runs, deliberately, so the slide itself is clearly visible rather than a quick flick
  var NAV_DELAY_MS = THUMB_TRANSITION_MS + 20; // small buffer so the slide is fully settled before the page unloads
  document.querySelectorAll('.dept-switcher').forEach(function (sw) {
    var links = sw.querySelectorAll('a[href]');
    if (links.length !== 2) return; // not the shape this was built for -- bail out rather than guess
    links.forEach(function (link) {
      link.addEventListener('click', function (e) {
        if (link.classList.contains('active')) return; // already on this page -- nothing to animate
        e.preventDefault();
        var targetHref = link.href;
        var switchingToJewellery = link.getAttribute('href').indexOf('jewellery-accessories') !== -1;
        sw.setAttribute('data-active', switchingToJewellery ? 'jewellery' : 'sarees');
        links.forEach(function (a) { a.classList.toggle('active', a === link); });
        window.setTimeout(function () { window.location.href = targetHref; }, NAV_DELAY_MS);
      });
    });
  });
})();

document.addEventListener('DOMContentLoaded', function () {
  // This click-interceptor is registered first, before anything else in
  // this whole handler — deliberately. If any function further down
  // throws an uncaught error, JS execution stops right there and
  // nothing registered after it would ever run. This listener is what
  // actually stops the flash of a gated page's real content before the
  // overlay covers it, so it needs to be immune to that, not just
  // early — genuinely the first thing that happens.
  //
  // Dim mode here — the page the click came from (Home, Collections,
  // wherever "Proceed to Checkout" was clicked) is safe to show dimmed
  // behind the overlay, since Collections is public now and there's no
  // pricing secret left to protect. Landing directly on one of these
  // pages fresh (a bookmark, typed URL) still falls back to generic
  // mode — that's each page's own internal gating check, unaffected by
  // this listener.
  document.addEventListener('click', function (e) {
    var link = e.target.closest('a[href]');
    if (!link) return;
    var href = link.getAttribute('href');
    if (!href || !/^(https?:\/\/[^/]+)?\/?(checkout|order-success)(\.html)?(\?|$)/i.test(href)) return;
    if (gateGetCookie('pavnika_verified')) return;
    e.preventDefault();
    showGateOverlay('dim', function () { window.location.href = href; });
  });

  // Checkout and Order-success are the only pages that stay gated now — this still matters for the overlay/back-button logic
  // below, even though it no longer controls cart/wishlist visibility.
  var isGatedPage = !!(
    document.getElementById('checkout-content') ||
    document.getElementById('order-loading')
  );
  // Cart/wishlist now show for everyone, everywhere — guests add items
  // locally same as always, and the moment they eventually verify
  // (checkout, the home popup, or "Get Full Access"), the existing
  // 3-way merge logic combines their local items with anything already
  // saved server-side for that email — this already worked correctly
  // even for a first-ever verification, since an empty "last synced"
  // baseline just means everything local gets treated as new.
  var showCartWishlist = true;
  window.__isGatedPage = isGatedPage; // used later by initMobileBottomBar too
  window.__showCartWishlist = showCartWishlist;

  // All 4 gating checks run next, before any other init() call — this
  // is what actually matters for how fast the overlay appears. Every
  // other init() below can involve real work (search index, marquees,
  // form wiring, etc.); running the gate check after all of that meant
  // the overlay only showed up once the whole page had already done a
  // lot of other work first, which is what looked "sluggish."
  // Collections is now public — no gating, no deferred rendering, just
  // like Home's curated showcase or any other public page's content.
  initCardQuickActions();
  initProductPage();
  initCollectionsPage();
  initJewelleryAccessoriesPage();
  if (document.getElementById('checkout-content') && !gateGetCookie('pavnika_verified')) {
    showGateOverlay('generic', initCheckoutPage);
  } else {
    initCheckoutPage();
  }
  if (document.getElementById('order-loading') && !gateGetCookie('pavnika_verified')) {
    showGateOverlay('generic', initOrderSuccessPage);
  } else {
    initOrderSuccessPage();
  }
  if (document.getElementById('account-content')) {
    // The account page is entirely personal data, so it always needs a
    // verified session — same gate the checkout uses.
    if (!gateGetCookie('pavnika_verified')) {
      showGateOverlay('generic', function () { if (window.initAccountPage) window.initAccountPage(); });
    } else if (window.initAccountPage) {
      window.initAccountPage();
    }
  }
  var paymentContent = document.getElementById('payment-content');
  if (paymentContent) {
    // Public: this page only describes which payment methods are
    // accepted. It carries no personal or order data, and it's what a
    // hesitant shopper checks before buying — gating it put a barrier
    // in front of reassurance and kept it out of search results.
    paymentContent.style.display = 'block';
  }

  initLoginPage();
  initReviewsMarquee();
  initOccasionShowcase();
  initCuratedShowcase();
  initJewelPromoSection();
  initFaqAccordion();
  buildLightbox();
  initAccountMenu();
  initSearchPanel();
  if (showCartWishlist) {
    initCartDrawer();
    initWishlistDrawer();
    initCartWishlistSync();
  }
  initMobileBottomBar();
  initRevealAnimations();

  var toggle = document.querySelector('.nav-toggle');
  var nav = document.querySelector('.main-nav');

  if (toggle && nav) {
    toggle.addEventListener('click', function (e) {
      e.stopPropagation(); // don't let this same click immediately re-trigger the outside-click handler below
      var isOpen = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    function closeMobileNav() {
      if (!nav.classList.contains('open')) return;
      nav.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    }

    document.addEventListener('click', function (e) {
      if (nav.classList.contains('open') && !nav.contains(e.target)) closeMobileNav();
    });
    window.addEventListener('scroll', closeMobileNav, { passive: true });
  }

  // Shared submit handling for every Netlify form on the site (the
  // contact page enquiry form AND the Book Appointment popup). Each form
  // declares data-subject-prefix; the hidden "subject" field is filled
  // with "<prefix> <customer name>" so notification emails arrive with a
  // meaningful subject line, e.g. "Appointment Request by Saranya".
  // Builds the two "quick action" links appended to an appointment
  // request's message field (calendar invite + WhatsApp), so both are
  // already clickable in the notification email without any manual
  // find-and-replace. Returns null for any other form (this only
  // applies to the appointment popup, not the general contact form,
  // even though both share wireNetlifyForm).
  function buildAppointmentQuickLinks(form) {
    if (form.getAttribute('name') !== 'appointment') return null;

    var name = (form.querySelector('[name="name"]') || {}).value || '';
    var email = (form.querySelector('[name="email"]') || {}).value || '';
    var codeInput = form.querySelector('[name="phone_country_code"]');
    var numberInput = form.querySelector('[name="phone_number"]');
    if (!name.trim() || !email.trim() || !codeInput || !numberInput) return null;

    var fullPhone = codeInput.value + numberInput.value.replace(/[^\d]/g, '');

    var calTitle = 'Viewing Confirmation \u2014 Pavnika by Saranya \u2014 ' + name.trim();
    var calDetails = 'Your saree viewing appointment with Pavnika by Saranya has been booked for this time slot.\n\n' +
      'If you need to change the date or time, simply reply to this email with your preferred alternative and we will be happy to accommodate you.\n\n' +
      'Location: https://maps.app.goo.gl/ZQyP6srGwxG7M6pbA';
    var calParams = new URLSearchParams({
      action: 'TEMPLATE',
      text: calTitle,
      details: calDetails,
      location: 'Al Barsha South 4, Dubai, UAE',
      add: email.trim()
    });
    var calLink = 'https://calendar.google.com/calendar/render?' + calParams.toString();

    var firstName = name.trim().split(' ')[0] || 'there';
    var waMsg = 'Hi ' + firstName + ', this is Pavnika by Saranya. Your saree viewing appointment has been booked. ' +
      'You should also see a calendar invite from us by email \u2014 if you need to change the date or time, ' +
      'just reply here on WhatsApp and we will sort out a time that works.';
    var waLink = 'https://wa.me/' + fullPhone + '?text=' + encodeURIComponent(waMsg);

    return '\n\n---\nQuick actions for this booking:\n' +
      'Add to Calendar & invite: ' + calLink + '\n' +
      'Message on WhatsApp: ' + waLink;
  }

  function wireNetlifyForm(form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var note = form.querySelector('.form-status');
      var submitBtn = form.querySelector('button[type="submit"]');

      var subjectInput = form.querySelector('input[name="subject"]');
      var nameInput = form.querySelector('input[name="name"]');
      if (subjectInput) {
        var prefix = form.getAttribute('data-subject-prefix') || 'Enquiry by';
        subjectInput.value = prefix + ' ' + ((nameInput && nameInput.value.trim()) || 'website visitor');
      }

      var messageInput = form.querySelector('[name="message"]');
      var quickLinks = buildAppointmentQuickLinks(form);
      if (messageInput && quickLinks) messageInput.value = messageInput.value + quickLinks;

      if (submitBtn) submitBtn.disabled = true;

      var data = new FormData(form);
      fetch('/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(data).toString()
      })
        .then(function () {
          if (note) {
            note.textContent = 'Thank you \u2014 your message has been received. We will reach out on WhatsApp or email within one business day.';
            note.style.color = '#73302E';
          }
          form.reset();
        })
        .catch(function () {
          if (note) {
            note.textContent = 'Something went wrong \u2014 please message us directly on WhatsApp instead.';
            note.style.color = '#B8142A';
          }
        })
        .finally(function () {
          if (submitBtn) submitBtn.disabled = false;
        });
    });
  }
  document.querySelectorAll('.contact-form').forEach(wireNetlifyForm);

  initAppointmentPopup(wireNetlifyForm);

  initSidebarAdRotator();

  initHomeSeriesMarquee();
  initHomeBudget();
  initJewelleryMarquee();
  initHeroBannerCarousel();
  initHomeVideoShowcase();
  initPinnedHero();

  // Home popup — appears once, the first time the visitor scrolls
  // roughly halfway down the page, for anyone unverified who isn't
  // currently within a dismissal backoff period (see
  // shouldShowHomePopup/recordHomePopupDismissal above).
  if (document.getElementById('hero-banner-pinned')) {
    var homePopupShown = false;
    window.addEventListener('scroll', function () {
      if (homePopupShown) return;
      if (!shouldShowHomePopup()) return;
      var scrollableHeight = document.body.scrollHeight - window.innerHeight;
      if (scrollableHeight <= 0) return; // page shorter than the viewport — nothing to scroll, never trigger
      var progress = window.scrollY / scrollableHeight;
      if (progress >= 0.5) {
        homePopupShown = true;
        showGateOverlay(
          'dim',
          function () {},
          'Verify your email to sync your cart and wishlist across all your devices, and check out when you\u2019re ready.',
          true
        );
      }
    }, { passive: true });
  }
});

var WHATSAPP_NUMBER = '971526630307';

var SERIES_ORDER = [
  'VALUE WEAVES', 'SANSKRITI', 'SUMANGALI', 'FESTIVE VIBES', 'PASTEL POETRY',
  'BRIDAL BLISS', 'GOLDEN GLOW', 'SOFT SILK', 'SHIMMER STORIES',
  'PAVNIKA SIGNATURE', 'DEVATHA AURA'
];
var SERIES_DESCRIPTIONS = {
  'VALUE WEAVES': 'Everyday semi silk weaves, priced honestly for regular wear.',
  'SANSKRITI': 'Vintage-inspired weaves bridging bridal richness and everyday ease.',
  'SUMANGALI': 'Pure Kanchipuram silk in bridal weight, woven for the wedding day.',
  'FESTIVE VIBES': 'Lighter festive weaves — Mysore silk, organza and Banarasi.',
  'PASTEL POETRY': 'Soft pastel tones in modern silver-zari weaves.',
  'BRIDAL BLISS': 'Rich brocade semi silk, styled for the bridal season.',
  'GOLDEN GLOW': 'Gold-forward weaves that catch the light at every fold.',
  'SOFT SILK': 'Softer drape, lighter weight — silk for long, easy evenings.',
  'SHIMMER STORIES': 'Shimmering tissue weaves for a little extra sparkle.',
  'PAVNIKA SIGNATURE': 'Our own jacquard designs, exclusive to Pavnika by Saranya.',
  'DEVATHA AURA': 'Rare vintage-inspired pieces with a divine, timeless aura.'
};
var SERIES_HOVER_TEXT = {
  'VALUE WEAVES': 'View more from our Value Weaves collection',
  'SANSKRITI': 'Explore the Sanskriti collection',
  'SUMANGALI': 'Discover our Sumangali bridal collection',
  'FESTIVE VIBES': 'See more Festive Vibes sarees',
  'PASTEL POETRY': 'Browse the Pastel Poetry collection',
  'BRIDAL BLISS': 'Explore the Bridal Bliss collection',
  'GOLDEN GLOW': 'See more from Golden Glow',
  'SOFT SILK': 'Browse our Soft Silk collection',
  'SHIMMER STORIES': 'Discover Shimmer Stories',
  'PAVNIKA SIGNATURE': 'Explore our Signature collection',
  'DEVATHA AURA': 'See the Devatha Aura collection'
};

// Safe fallback: any series not listed above (e.g. a brand new one added
// later to products-data.js) still gets a sensible generic phrase here —
// this can never throw, since a missing key just falls through to it.
function seriesHoverText(series) {
  return SERIES_HOVER_TEXT[series] || ('View more from our ' + seriesTitleCase(series) + ' collection');
}

var COUNTRY_LIST = [
  'United Arab Emirates', 'India', 'Saudi Arabia', 'Qatar', 'Kuwait', 'Bahrain', 'Oman',
  'United Kingdom', 'United States', 'Canada', 'Australia', 'Singapore', 'Pakistan',
  'Sri Lanka', 'Bangladesh', 'Malaysia', 'Egypt', 'Jordan', 'Lebanon', 'South Africa',
  'Germany', 'France', 'Italy', 'Spain', 'Netherlands', 'Other'
];

// Dial codes for the appointment form's phone field. UAE first/default —
// most bookings are local. "leadingZero" flags codes where the local
// mobile format conventionally starts with 0 that must be dropped once
// the country code is added (true for UAE at minimum; left off for
// others here since it isn't needed for validation beyond UAE today).
var PHONE_COUNTRY_CODES = [
  { code: '971', label: '\uD83C\uDDE6\uD83C\uDDEA UAE +971', leadingZero: true },
  { code: '91', label: '\uD83C\uDDEE\uD83C\uDDF3 India +91', leadingZero: false },
  { code: '966', label: '\uD83C\uDDF8\uD83C\uDDE6 Saudi Arabia +966', leadingZero: false },
  { code: '968', label: '\uD83C\uDDF4\uD83C\uDDF2 Oman +968', leadingZero: false },
  { code: '974', label: '\uD83C\uDDF6\uD83C\uDDE6 Qatar +974', leadingZero: false },
  { code: '973', label: '\uD83C\uDDE7\uD83C\uDDED Bahrain +973', leadingZero: false },
  { code: '965', label: '\uD83C\uDDF0\uD83C\uDDFC Kuwait +965', leadingZero: false },
  { code: '44', label: '\uD83C\uDDEC\uD83C\uDDE7 UK +44', leadingZero: false },
  { code: '1', label: '\uD83C\uDDFA\uD83C\uDDF8 USA/Canada +1', leadingZero: false }
];

function formatAED(n) {
  return Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Generates the "Pav_Instal_XXXXXX" reference appended to installment
// WhatsApp requests. 6 uppercase base36 characters (0-9, A-Z) gives
// 36^6 (~2.18 billion) distinct values — about 69 years' worth of
// seconds — so counting from a fixed reference point (28 Aug 2025,
// rather than the 1970 Unix epoch, which would only leave headroom
// until 2039) makes every code decode back to one exact second with no
// repeats until the year 2094, unlike a 6-digit decimal code which
// would cycle every ~11.5 days.
var INSTALLMENT_REF_EPOCH_MS = Date.UTC(2025, 7, 28, 0, 0, 0); // 28 Aug 2025 00:00:00 UTC
function installmentRequestRef() {
  var secondsSinceRef = Math.floor((Date.now() - INSTALLMENT_REF_EPOCH_MS) / 1000);
  return secondsSinceRef.toString(36).toUpperCase().padStart(6, '0');
}

// Every full-screen overlay (cart, wishlist, lightbox, search, filters,
// the appointment popup, and the verification gate) independently set
// document.body.style.overflow on open/close. That was safe as long as
// only one could ever be open at once — true everywhere except the
// cart, since it's the only overlay that keeps the bottom nav bar
// reachable while it's open. That let someone open the wishlist on top
// of an already-open cart; closing the wishlist then cleared the shared
// lock entirely, even though the cart was still open underneath.
//
// Call this after every open/close instead of setting overflow
// directly — it checks whether *any* recognized overlay is still open
// and locks or unlocks accordingly, so closing one nested overlay can
// never undo the lock a still-open one depends on.
function updateBodyScrollLock() {
  var anyOpen =
    !!document.querySelector('.collections-sidebar.is-open') ||
    !!document.querySelector('.appt-overlay.is-open') ||
    !!document.querySelector('.lightbox-overlay.is-visible') ||
    !!document.querySelector('#gate-overlay-root.is-open') ||
    !!document.querySelector('#search-panel.is-open') ||
    !!document.querySelector('#cart-drawer-overlay.is-open') ||
    !!document.querySelector('#wishlist-drawer-overlay.is-open') ||
    !!document.querySelector('#qf-sheet-overlay.is-open');
  document.body.style.overflow = anyOpen ? 'hidden' : '';
}

// The single source of truth for "what does this saree actually cost
// right now" — a valid sale price if one is set, otherwise the regular
// price. Every place that shows or totals a price should go through
// this rather than reading p.price directly, or a saree on offer would
// display or charge its old price in that one spot.
function effectivePrice(p) {
  var hasValidSale = p && p.salePrice && Number(p.salePrice) > 0 && Number(p.salePrice) < Number(p.price);
  return hasValidSale ? Number(p.salePrice) : Number(p && p.price || 0);
}

// Stage 3 of the quantity feature: a quantity-tracked item that's run
// out (quantity: 0) reads as "Sold Out" everywhere a customer sees it,
// exactly like the manual "Sold out" checkbox -- the two are
// independent admin controls, but the same single customer-facing
// state. Everything that currently checks p.sold for display purposes
// should check this instead, so the grid, the lightbox, and "related
// items" all agree.
function isEffectivelySold(p) {
  return !!(p && (p.sold || (p.quantity !== null && p.quantity !== undefined && Number(p.quantity) <= 0)));
}

// Admin-configurable: how many days a sold-out item keeps appearing in
// the live collection grids (with its "Sold Out" badge) after it was
// marked sold / ran out of stock, before it's dropped from the listing
// entirely. Edited from the Dashboard's "Sold-Out Visibility" section;
// read directly from the committed JSON file, the same way the
// homepage banners are (assets/banners/banners.json) -- no database
// involved. Defaults to 60 days until the real value loads (and if it
// never loads at all), matching the seeded default in that file.
window.SITE_SETTINGS = { soldOutVisibleDays: 60 };
fetch('assets/settings/site-settings.json')
  .then(function (res) { return res.ok ? res.json() : null; })
  .then(function (s) {
    if (s && s.soldOutVisibleDays) window.SITE_SETTINGS.soldOutVisibleDays = Number(s.soldOutVisibleDays) || 60;
  })
  .catch(function () {})
  .then(function () { document.dispatchEvent(new Event('site-settings-ready')); });

// An item that's been sold-out longer than the configured window should
// no longer appear in the grid at all — independent of the "Hide Sold
// Out" toggle, which only ever shows/hides items that ARE still within
// that window. An item with no soldAt on record (sold before this
// feature existed, so there's no way to know when) is treated as
// already expired rather than shown forever by default; it picks up a
// real soldAt, and starts a fresh window, the next time it's resaved
// from the admin panel or goes through a sale/return.
function isSoldOutExpired(p) {
  if (!isEffectivelySold(p)) return false;
  if (!p.soldAt) return true;
  var ageDays = (Date.now() - new Date(p.soldAt).getTime()) / 86400000;
  return ageDays > (window.SITE_SETTINGS.soldOutVisibleDays || 60);
}

// Same formula as the admin panel's own sale-price preview
// (Math.round((1 - sale/regular) * 100)) — kept in sync here so the
// percentage a customer sees always matches what the admin was shown
// when they set the price.
function salePercentOff(p) {
  if (!p || !p.salePrice || !(Number(p.salePrice) > 0) || !(Number(p.salePrice) < Number(p.price))) return null;
  return Math.round((1 - Number(p.salePrice) / Number(p.price)) * 100);
}

function seriesTitleCase(s) {
  return String(s).toLowerCase().replace(/\b\w/g, function (c) { return c.toUpperCase(); });
}

// ---- Hover quick actions on catalogue cards (desktop with a mouse) ----
// A pair of pill buttons slides up over the bottom of the photo on hover:
// Add to Cart + Wishlist. Phones/tablets never see them (CSS hides the
// bar when there is no hover). The click handler (initCardQuickActions
// below) runs in the capture phase so a click on these buttons never
// also opens the product pop-up underneath.
var QA_ICON_CART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 7h12l-1 12H7L6 7z"/><path d="M9 7a3 3 0 016 0"/></svg>';
var QA_ICON_HEART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.5-7 10-7 10z"/></svg>';

function quickActionsHTML(soldOut) {
  return '<div class="qa-bar">' +
    (soldOut ? '' : '<button type="button" class="qa-btn qa-cart" data-qa="cart">' + QA_ICON_CART + '<span class="qa-label">Add to Cart</span></button>') +
    '<button type="button" class="qa-btn qa-wish" data-qa="wish">' + QA_ICON_HEART + '<span class="qa-label">Wishlist</span></button>' +
  '</div>';
}

// /p/ID product pages: the server delivers the popup layout as plain
// page content (so Google can read it); this wires it up and fills it
// from the live catalogue so every popup feature works the same.
function initProductPage() {
  var el = document.querySelector('.lightbox-overlay.lightbox-page');
  if (!el) return;
  buildLightbox();
  var id = el.getAttribute('data-product-id');
  var p = (window.PRODUCTS || []).find(function (x) { return x.id === id; });
  if (p && window.openLightbox) window.openLightbox(p, true);
}

function initCardQuickActions() {
  if (window.__qaInit) return;
  window.__qaInit = true;

  function productFor(card) {
    var id = card.getAttribute('data-id');
    return (window.PRODUCTS || []).find(function (p) { return p.id === id; });
  }
  // Items that need a choice (several sizes, or a quantity to pick) go
  // through the pop-up instead of being added blindly.
  function needsPopup(card, p) {
    if (card.querySelector('.p-size-pills-row')) return true;
    var hasQty = p.quantity !== null && p.quantity !== undefined && !isNaN(Number(p.quantity));
    return hasQty && Number(p.quantity) > 1;
  }
  function syncLabels(card) {
    var p = productFor(card);
    if (!p) return;
    var cartBtn = card.querySelector('.qa-cart');
    var wishBtn = card.querySelector('.qa-wish');
    if (cartBtn) {
      var inCart = cartGetItems().indexOf(p.id) !== -1;
      cartBtn.querySelector('.qa-label').textContent = inCart ? 'View Cart' : 'Add to Cart';
    }
    if (wishBtn) {
      var inWish = wishlistGetItems().indexOf(p.id) !== -1;
      wishBtn.classList.toggle('is-active', inWish);
      wishBtn.querySelector('.qa-label').textContent = inWish ? 'Remove' : 'Wishlist';
      wishBtn.querySelector('svg').setAttribute('fill', inWish ? 'currentColor' : 'none');
    }
  }

  // Keep the labels truthful: refresh whenever the mouse enters a card.
  document.addEventListener('mouseover', function (e) {
    var card = e.target.closest && e.target.closest('.product-card');
    if (card && card.querySelector('.qa-bar')) syncLabels(card);
  });

  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('.qa-btn');
    if (!btn) return;
    e.stopPropagation(); // never also open the pop-up
    e.preventDefault();
    var card = btn.closest('.product-card');
    var p = card && productFor(card);
    if (!p) return;
    if (btn.getAttribute('data-qa') === 'cart') {
      if (cartGetItems().indexOf(p.id) !== -1) { openCartDrawer(); return; }
      if (needsPopup(card, p)) { window.openLightbox(p); return; }
      cartAddItem(p, 1);
    } else {
      if (wishlistGetItems().indexOf(p.id) !== -1) wishlistRemoveItem(p.id);
      else wishlistAddItem(p);
    }
    syncLabels(card);
  }, true);
}

function productCardHTML(p) {
  if (p.department === 'jewellery' || p.department === 'accessory') return nonSareeCardHTML(p);

  var soldOut = isEffectivelySold(p);
  var soldClass = soldOut ? ' is-sold' : '';
  var soldRibbon = soldOut ? '<div class="sold-ribbon"><span>Sold Out</span></div>' : '';
  var onSale = p.salePrice && p.salePrice < p.price && !soldOut;
  var saleBadge = onSale ? '<span class="sale-badge">Sale</span>' : '';
  var pricingHtml = onSale
    ? '<span class="p-price-row">' +
        '<span class="p-price-was">AED ' + formatAED(p.price) + '</span>' +
        '<span class="p-price-now">AED ' + formatAED(p.salePrice) + '</span>' +
        '<span class="pct-off-pill">' + salePercentOff(p) + '% off</span>' +
      '</span>'
    : '<span class="p-price">AED ' + formatAED(p.price) + '</span>';
  return (
    '<div class="product-card" data-category="' + p.category + '" data-series="' + p.series + '" data-id="' + p.id + '">' +
      '<div class="product-photo' + soldClass + '">' +
        '<span class="series-badge">' + seriesTitleCase(p.series) + '</span>' +
        '<span class="id-badge">' + p.id + '</span>' +
        saleBadge +
        '<img src="' + p.image + '" alt="' + (p.material || p.design) + ' — ' + seriesTitleCase(p.series) + ' saree" loading="lazy" decoding="async">' +
        soldRibbon +
        quickActionsHTML(soldOut) +
      '</div>' +
      '<div class="product-info">' +
        '<span class="p-design">' + (p.material || p.design) + '</span>' +
        '<span class="p-meta">' + p.type + (p.pattern ? ' · ' + p.pattern : '') + '</span>' +
        pricingHtml +
      '</div>' +
    '</div>'
  );
}

// Replaces the old boxed "Multiple sizes available" hint with a
// compact "Sizes  [2.4] [2.6] [2.8]" row -- a gold label plus one
// light-gold pill per size actually in stock right now, so the exact
// available sizes are visible right on the card instead of a generic
// sentence that only becomes useful once tapped. Only bangles carry a
// real .size value today (see admin.js's bangle-only size field), so a
// sibling with no .size falls back to a short "Option N" label rather
// than leaving a blank pill. Capped at 5 pills with a "+N" overflow
// pill so an unusually large size run never breaks the card layout.
function sizePillsHTML(availableSiblings) {
  var MAX_PILLS = 5;
  var sizes = availableSiblings.map(function (s, i) { return (s.size || 'Option ' + (i + 1)) + ''; });
  var shown = sizes.slice(0, MAX_PILLS);
  var extra = sizes.length - shown.length;
  return (
    '<span class="p-size-pills-row">' +
      '<span class="p-size-pills-label">Sizes &rsaquo;</span>' +
      shown.map(function (sz) {
        return '<span class="p-size-pill">' + sz.replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</span>';
      }).join('') +
      (extra > 0 ? '<span class="p-size-pill p-size-pill-more">+' + extra + '</span>' : '') +
    '</span>'
  );
}

// Jewellery and Accessories share this card instead of the saree one
// above — no series/material/design fields to build a card around, and
// a Bangles & Bracelets group (several sizes, one design) shows a
// row of available sizes and a from-price rather than a single fixed
// price, since the exact price a customer pays depends on which
// sibling size they pick inside the lightbox.
function nonSareeCardHTML(p) {
  var group = jewelleryGroupSiblings(p);
  var availableSiblings = group.filter(function (s) { return !isEffectivelySold(s); });
  // "Multiple sizes available" / "From AED X" only makes sense while a
  // customer genuinely has more than one size to choose from — once
  // only one size (or none) is left unsold, this should read exactly
  // like a plain single item, not advertise a choice that no longer
  // exists.
  var isGroup = availableSiblings.length > 1;
  var allSoldInGroup = group.every(function (s) { return isEffectivelySold(s); });
  var soldClass = allSoldInGroup ? ' is-sold' : '';
  var soldRibbon = allSoldInGroup ? '<div class="sold-ribbon"><span>Sold Out</span></div>' : '';
  var onSale = p.salePrice && p.salePrice < p.price && !isEffectivelySold(p);
  var saleBadge = onSale ? '<span class="sale-badge">Sale</span>' : '';
  // Jewellery and Accessories both key off p.type now (Accessory used
  // to store its one option, "Artificial Flowers", under p.category --
  // renamed so both departments share one field instead of two names
  // for the same idea).
  var badgeLabel = p.type;
  var namePart = p.department === 'jewellery' ? (p.type + (p.colour ? ' — ' + p.colour : '')) : (p.type || 'Accessory');
  var displayPrice = isGroup ? Math.min.apply(null, availableSiblings.map(function (s) { return effectivePrice(s); })) : effectivePrice(p);
  var pricingHtml = onSale
    ? '<span class="p-price-row">' +
        '<span class="p-price-was">AED ' + formatAED(p.price) + '</span>' +
        '<span class="p-price-now">AED ' + formatAED(p.salePrice) + '</span>' +
        '<span class="pct-off-pill">' + salePercentOff(p) + '% off</span>' +
      '</span>'
    : '<span class="p-price">' + (isGroup ? 'From ' : '') + 'AED ' + formatAED(displayPrice) + '</span>';
  return (
    '<div class="product-card" data-category="' + badgeLabel + '" data-id="' + p.id + '">' +
      '<div class="product-photo' + soldClass + '">' +
        '<span class="series-badge">' + badgeLabel + '</span>' +
        '<span class="id-badge">' + (p.baseId || p.id) + '</span>' +
        saleBadge +
        '<img src="' + p.image + '" alt="' + namePart + '" loading="lazy" decoding="async">' +
        soldRibbon +
        quickActionsHTML(allSoldInGroup) +
      '</div>' +
      '<div class="product-info">' +
        '<span class="p-design">' + namePart + '</span>' +
        (isGroup ? sizePillsHTML(availableSiblings) : '') +
        '<span class="p-meta">' + (p.department === 'jewellery' ? 'Fashion jewellery' : '') + (p.note ? (p.department === 'jewellery' ? ' · ' : '') + p.note : '') + '</span>' +
        pricingHtml +
      '</div>' +
    '</div>'
  );
}

// Every catalogue row sharing this item's baseId (or, for a
// non-grouped item, just itself) — the one place this "which sizes
// belong together" logic lives, so the grid card, the lightbox size
// picker, and the "from AED X" price all agree with each other.
// The one place "what do we call this item" is decided — sarees use
// material/design, Jewellery and Accessories both use type (+ colour
// for Jewellery, if set). Used everywhere a product's name is shown or
// sent: cards, lightbox, share messages, wishlist, cart, checkout.
// Before this existed, several of these call sites independently wrote
// `p.material || p.design`, which silently evaluates to the literal
// text "undefined" for anything that isn't a saree.
function itemDisplayName(p) {
  if (!p) return '';
  if (p.department === 'jewellery') return p.type + (p.colour ? ' — ' + p.colour : '');
  if (p.department === 'accessory') return p.type || 'Accessory';
  return p.material || p.design || p.id;
}

// Sarees show their series (Value Weaves, Pastel Poetry...); Jewellery
// and Accessories have no series at all, so this falls back to
// whatever grouping they do have instead of calling seriesTitleCase on
// an undefined value, which would otherwise print the literal word
// "Undefined".
function itemGroupLabel(p) {
  if (!p) return '';
  if (p.department === 'jewellery') return p.type || 'Jewellery';
  if (p.department === 'accessory') return p.type || 'Accessory';
  return seriesTitleCase(p.series);
}

function jewelleryGroupSiblings(p) {
  if (!p.baseId) return [p];
  return (window.PRODUCTS || []).filter(function (x) { return x.baseId === p.baseId; });
}

/* ---------- Hover image cycling: fade through all of a saree's images on mouseover ---------- */
function initHoverCycle(grid) {
  if (typeof window.PRODUCTS === 'undefined') return;

  grid.querySelectorAll('.product-photo').forEach(function (photoEl) {
    var card = photoEl.closest('.product-card');
    var id = card && card.getAttribute('data-id');
    var product = window.PRODUCTS.find(function (p) { return p.id === id; });
    if (!product || !product.images || product.images.length < 2) return;

    var cycleTimer = null;

    function stopCycle() {
      if (cycleTimer) {
        clearTimeout(cycleTimer);
        cycleTimer = null;
      }
      var imgs = photoEl.querySelectorAll('img');
      imgs.forEach(function (im, i) { im.classList.toggle('is-active', i === 0); });
    }

    photoEl.addEventListener('mouseenter', function () {
      if (!photoEl.classList.contains('hover-cycle')) {
        photoEl.classList.add('hover-cycle');
        var baseImg = photoEl.querySelector('img');
        if (baseImg) baseImg.classList.add('is-active');
        for (var i = 1; i < product.images.length; i++) {
          var extraImg = document.createElement('img');
          extraImg.src = product.images[i];
          extraImg.alt = itemDisplayName(product) + ' — view ' + (i + 1);
          extraImg.loading = 'eager';
          extraImg.decoding = 'async';
          photoEl.appendChild(extraImg);
        }
      }

      var imgs = photoEl.querySelectorAll('img');
      var idx = 0;
      imgs.forEach(function (im, i) { if (im.classList.contains('is-active')) idx = i; });

      function advance(delay) {
        cycleTimer = setTimeout(function () {
          imgs[idx].classList.remove('is-active');
          idx = (idx + 1) % imgs.length;
          imgs[idx].classList.add('is-active');
          advance(1800);
        }, delay);
      }

      // First switch is quick, so hovering immediately signals there's more
      // than one photo. Later switches slow down to give each one time.
      advance(650);
    });

    photoEl.addEventListener('mouseleave', stopCycle);
  });
}

/* ---------- Mobile "tap to reveal, tap again to open" ----------
   Touch devices have no hover state, so tapping a curated/signature
   tile would previously navigate away immediately without ever
   showing the overlay text. This intercepts the FIRST tap to reveal
   it (matching the desktop :hover look via .is-revealed), and lets a
   second tap on the same, already-revealed tile follow the link. */
// Shared by the tap-reveal tiles (Occasion/Series/Curated) AND the
// Word of Mouth "Read more" expansion. Two independent timers/rules,
// not one, since they don't behave the same way:
//   - Tiles: a short reveal (2.2s) that also ends immediately on a
//     page scroll or a marquee drag — the tile itself is small, so
//     there's nothing to "read" that a scroll would interrupt.
//   - Reviews: a longer window (2x, 4.4s) that does NOT end on a page
//     scroll, and does NOT end on dragging the reviews row itself
//     either — someone reading a long review may need to move the row
//     (not just the page) to see the rest of it. Only its own timer, a
//     manual "Show less" tap, or tapping away entirely closes it.
var TILE_AUTO_REVERT_MS = 2200;
var REVIEW_AUTO_REVERT_MS = TILE_AUTO_REVERT_MS * 2;
var activeTileRevertTimer = null;
var activeReviewRevertTimer = null;

function scheduleTileAutoRevert() {
  if (activeTileRevertTimer) clearTimeout(activeTileRevertTimer);
  activeTileRevertTimer = setTimeout(dismissTileReveals, TILE_AUTO_REVERT_MS);
}
function scheduleReviewAutoRevert() {
  if (activeReviewRevertTimer) clearTimeout(activeReviewRevertTimer);
  activeReviewRevertTimer = setTimeout(dismissReviewExpansion, REVIEW_AUTO_REVERT_MS);
}

function dismissTileReveals() {
  if (activeTileRevertTimer) { clearTimeout(activeTileRevertTimer); activeTileRevertTimer = null; }
  document.querySelectorAll('.curated-tile.is-revealed, .category-tile.is-revealed, .occ-tile.is-revealed, .jewel-occ-tile.is-revealed').forEach(function (t) {
    t.classList.remove('is-revealed');
  });
}

function dismissReviewExpansion() {
  if (activeReviewRevertTimer) { clearTimeout(activeReviewRevertTimer); activeReviewRevertTimer = null; }
  document.querySelectorAll('.review-card.is-expanded').forEach(function (card) {
    card.classList.remove('is-expanded');
    var quoteEl = card.querySelector('.review-quote');
    var btn = card.querySelector('.review-read-more');
    if (quoteEl && quoteEl.dataset.collapsedHeight) quoteEl.style.maxHeight = quoteEl.dataset.collapsedHeight + 'px';
    if (btn) btn.textContent = 'Read more';
  });
}

// Kept for the few places that genuinely mean "the user tapped away
// from everything" (dismiss whatever's open, of either kind).
function dismissAllRevealsAndExpansions() {
  dismissTileReveals();
  dismissReviewExpansion();
}

function initTouchRevealTiles() {
  if (!window.matchMedia('(hover: none)').matches) return; // desktop: hover works natively

  var ALL_REVEALABLE_SELECTOR = '.curated-tile, .category-tile, .occ-tile, .jewel-occ-tile';

  function wire(selector) {
    document.querySelectorAll(selector).forEach(function (tile) {
      tile.addEventListener('click', function (e) {
        if (!tile.classList.contains('is-revealed')) {
          e.preventDefault();
          document.querySelectorAll(selector + '.is-revealed').forEach(function (t) {
            if (t !== tile) t.classList.remove('is-revealed');
          });
          tile.classList.add('is-revealed');
          // If this tile lives inside a draggable marquee, pause its
          // auto-scroll too — otherwise the tile (and the "Explore
          // more" button just revealed on it) keeps sliding away
          // while someone's trying to tap it. Same duration as the
          // auto-revert timer below, so the marquee naturally starts
          // moving again right around when the reveal itself expires.
          var track = tile.closest('.category-track, .reviews-track, .occ-track');
          if (track) track.__pauseAutoScrollUntil = Date.now() + TILE_AUTO_REVERT_MS;
          scheduleTileAutoRevert();
        }
        // else: already revealed — let the tap navigate normally.
      });
    });
  }

  wire('.curated-tile:not(.cur-slide)');
  wire('.category-tile');
  wire('.occ-tile');
  wire('.jewel-occ-tile');

  // Two ways a reveal/expansion used to get stuck showing indefinitely,
  // wired once globally (guarded against re-registering on every call —
  // this function legitimately runs more than once as different
  // sections finish loading):
  //   1. Tapping away entirely — dismisses both tiles and reviews, since
  //      that's a deliberate action either way.
  //   2. A genuine page scroll — previously nothing handled this at
  //      all. Deliberately tiles-only: a long review may need the page
  //      (or its own row) moved to actually read it, so neither a page
  //      scroll nor dragging the reviews row collapses it — only its
  //      own auto-revert timer or an explicit "Show less" tap does.
  if (!initTouchRevealTiles._globalDismissWired) {
    initTouchRevealTiles._globalDismissWired = true;
    document.addEventListener('click', function (e) {
      if (e.target.closest(ALL_REVEALABLE_SELECTOR) || e.target.closest('.review-read-more')) return; // handled by their own listeners
      dismissAllRevealsAndExpansions();
    });
    window.addEventListener('scroll', dismissTileReveals, { passive: true });
  }
}

/* ---------- Daily shuffle ---------- */
// Seeded pseudo-random generator (mulberry32). Deterministic: the same
// seed always yields the same sequence, which is what lets every
// visitor share one order per day without storing anything.
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function shuffleForToday(list) {
  var d = new Date();
  // Local date, not UTC — the shuffle should turn over at midnight for
  // the shop's own day, not at an arbitrary hour.
  var seed = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  var rand = mulberry32(seed);
  var a = list.slice();          // never reorder the caller's array
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(rand() * (i + 1));
    var t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function initCollectionsPage() {
  var grid = document.getElementById('product-grid');
  if (!grid || typeof window.PRODUCTS === 'undefined') return;

  var DEFAULT_PAGE_SIZE = 16;
  var PAGE_SIZE = DEFAULT_PAGE_SIZE;
  var state = { category: 'all', series: 'all', shade: 'all', occasion: 'all', hideSold: false, page: 1, query: '', priceMin: null, priceMax: null, priceTouchedByUser: false, sort: 'default' };

  // isUnfiltered() no longer gates row-filling (see updatePageSize()
  // below, which now applies regardless of any active filter) — it's
  // kept only for the separate "hide the results count on the plain
  // browse-everything view" behavior further down in render().
  function isUnfiltered(ignoreHideSold) {
    // priceMin/priceMax are never actually null — the slider pre-fills
    // to the full catalogue's min/max on load (see dataMin/dataMax
    // below), so "no price filter" means the slider is still sitting
    // at that full span, not that these are unset.
    var priceIsFullRange = (typeof dataMin === 'undefined') ||
      (state.priceMin === dataMin && state.priceMax === dataMax);
    return state.category === 'all' && state.series === 'all' && state.shade === 'all' &&
      state.occasion === 'all' && (ignoreHideSold || !state.hideSold) && !state.query.trim() && priceIsFullRange;
  }

  // Measures how many saree cards actually fit per row right now (the
  // grid is a responsive auto-fill layout, so this changes continuously
  // as the window is resized — there's no fixed set of breakpoints to
  // hook), then picks a page size that's a whole multiple of that
  // column count, as close to DEFAULT_PAGE_SIZE as possible:
  //   - if capping at DEFAULT_PAGE_SIZE would leave 1 or 2 sarees alone
  //     on a weak last row, drop them (page size rounds down)
  //   - if it would leave 3 or 4 (closer to a full row), pull enough
  //     forward to complete it instead (page size rounds up)
  // Applies the same way regardless of category/series/shade/occasion/
  // search/price filters or the Hide Sold Out toggle — a filtered view
  // deserves a full last row just as much as the unfiltered one. This
  // only ever changes which fixed number of items we page by; it never
  // hides real inventory except for the single unavoidable case
  // explained where render() is called — the true last page of the
  // whole result set, where there just aren't more sarees to show.
  function currentColumnCount() {
    var cols = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length;
    return cols || 1;
  }
  function updatePageSize() {
    var cols = currentColumnCount();
    var rows = Math.max(1, Math.round(DEFAULT_PAGE_SIZE / cols));
    var next = cols * rows;
    if (next !== PAGE_SIZE) {
      // The page size can change out from under a visitor who's already
      // past page 1 — resizing the window, rotating a device, or the
      // browser's own zoom changing how many columns fit. Recomputing
      // (page - 1) * PAGE_SIZE with the NEW size against the OLD page
      // number would silently jump to a different set of sarees than
      // what they were just looking at. Instead, keep the same first
      // visible saree anchored and recompute which page it now falls
      // on under the new page size, so the visitor's place is preserved
      // rather than yanked out from under them.
      var firstVisibleIndex = (state.page - 1) * PAGE_SIZE;
      PAGE_SIZE = next;
      state.page = Math.floor(firstVisibleIndex / PAGE_SIZE) + 1;
      return true;
    }
    return false;
  }
  var countEl = document.getElementById('results-count');
  var noResults = document.getElementById('no-results');
  var paginationEl = document.getElementById('pagination');
  var hideSoldToggle = document.getElementById('hide-sold-toggle');
  var categoryGroup = document.getElementById('category-filter');
  var seriesGroup = document.getElementById('series-filter');
  var shadeGroup = document.getElementById('shade-filter');
  var occasionGroup = document.getElementById('occasion-filter');
  var searchInput = document.getElementById('collections-search-input');
  var SEARCH_FIELDS = ['id', 'material', 'design', 'type', 'sareeType', 'pattern', 'series', 'category'];

  function getFiltered() {
    var q = state.query.trim().toLowerCase();
    return window.PRODUCTS.filter(function (p) {
      // The Sarees grid must never show a Jewellery or Accessory row —
      // without this, one would appear the moment a real item existed,
      // regardless of which material/series/shade/occasion filter is
      // selected, since none of those checks below say anything about
      // department at all.
      if ((p.department || 'saree') !== 'saree') return false;
      // NOTE: the first sidebar group is labeled Material and filters on
      // p.material — internal state/ids kept as 'category' to avoid churn.
      var okCat = state.category === 'all' || p.material === state.category;
      var okSeries = state.series === 'all' || p.series === state.series;
      var okShade = state.shade === 'all' || p.shade === state.shade;
      var okOccasion = state.occasion === 'all' || (p.occasions && p.occasions.indexOf(state.occasion) !== -1);
      var okSold = !state.hideSold || !p.sold;
      var okQuery = !q || SEARCH_FIELDS.some(function (f) {
        return p[f] && String(p[f]).toLowerCase().indexOf(q) !== -1;
      });
      var price = effectivePrice(p);
      var okMinPrice = state.priceMin === null || price >= state.priceMin;
      var okMaxPrice = state.priceMax === null || price <= state.priceMax;
      // Expired sold-out items never show, regardless of the Hide Sold
      // Out toggle -- that toggle only affects items still within the
      // visibility window.
      return okCat && okSeries && okShade && okOccasion && okSold && okQuery && okMinPrice && okMaxPrice && !isSoldOutExpired(p);
    });
  }

  // Which series actually have sarees in the given category (or all, if 'all').
  function seriesAvailableFor(category) {
    var set = {};
    window.PRODUCTS.forEach(function (p) {
      if (category === 'all' || p.material === category) set[p.series] = true;
    });
    return set;
  }

  // Which categories actually have sarees in the given series (or all, if 'all').
  function categoriesAvailableFor(series) {
    var set = {};
    window.PRODUCTS.forEach(function (p) {
      if (series === 'all' || p.series === series) set[p.material] = true;
    });
    return set;
  }

  // Disables/fades out filter buttons that would produce zero results given
  // the other filter's current selection. Works for any series or category
  // value found in the data — new ones added later need no code changes.
  //
  // Whether at least one saree matches `value` for the given filter group,
  // combined with every OTHER currently active filter (the group being
  // evaluated is excluded from its own constraint, so each of its own
  // candidate values gets tested fairly rather than only ever matching
  // whatever's already selected). Covers Material, Series, Shade, and
  // Occasion together — not just a single pair — plus the current price
  // range and "Hide sold out" state, since either can just as easily make
  // a combination impossible.
  function isFilterValueAvailable(groupKey, value) {
    if (value === 'all') return true;
    return window.PRODUCTS.some(function (p) {
      if (state.hideSold && p.sold) return false;
      var price = effectivePrice(p);
      // Only treat the price slider as a real constraint on OTHER filter
      // buttons' availability once the person has actually dragged it
      // themselves (state.priceTouchedByUser). Otherwise its current
      // span is just recomputePriceBounds() reflecting whichever
      // category/series/shade/occasion was last picked -- not a
      // deliberate price choice -- and treating it as one here would
      // wrongly greyed out e.g. every OTHER material whose prices don't
      // happen to overlap the one just selected.
      if (state.priceTouchedByUser) {
        if (state.priceMin !== null && price < state.priceMin) return false;
        if (state.priceMax !== null && price > state.priceMax) return false;
      }
      if (groupKey !== 'category' && state.category !== 'all' && p.material !== state.category) return false;
      if (groupKey !== 'series' && state.series !== 'all' && p.series !== state.series) return false;
      if (groupKey !== 'shade' && state.shade !== 'all' && p.shade !== state.shade) return false;
      if (groupKey !== 'occasion' && state.occasion !== 'all' && (!p.occasions || p.occasions.indexOf(state.occasion) === -1)) return false;

      if (groupKey === 'category') return p.material === value;
      if (groupKey === 'series') return p.series === value;
      if (groupKey === 'shade') return p.shade === value;
      if (groupKey === 'occasion') return !!p.occasions && p.occasions.indexOf(value) !== -1;
      return true;
    });
  }

  function updateFilterAvailability() {
    function applyToGroup(groupEl, groupKey, btnSelector) {
      if (!groupEl) return;
      groupEl.querySelectorAll(btnSelector).forEach(function (btn) {
        var val = btn.getAttribute('data-value');
        var ok = isFilterValueAvailable(groupKey, val);
        btn.disabled = !ok;
        btn.classList.toggle('is-unavailable', !ok);
      });
    }
    applyToGroup(categoryGroup, 'category', '.filter-btn');
    applyToGroup(seriesGroup, 'series', '.filter-btn');
    applyToGroup(shadeGroup, 'shade', '.swatch-btn');
    applyToGroup(occasionGroup, 'occasion', '.filter-btn');
  }

  function setActiveButton(groupEl, value) {
    if (!groupEl) return;
    groupEl.querySelectorAll('.filter-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-value') === value);
    });
  }

  function renderPagination(totalItems) {
    var totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;

    if (totalPages <= 1) {
      paginationEl.innerHTML = '';
      return;
    }

    var buttons = [];
    buttons.push('<button type="button" class="page-btn" data-page="' + (state.page - 1) + '"' + (state.page === 1 ? ' disabled' : '') + ' aria-label="Previous page">&#8249;</button>');

    for (var i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || Math.abs(i - state.page) <= 1) {
        buttons.push('<button type="button" class="page-btn' + (i === state.page ? ' active' : '') + '" data-page="' + i + '">' + i + '</button>');
      } else if (Math.abs(i - state.page) === 2) {
        buttons.push('<span class="page-btn page-ellipsis">&hellip;</span>');
      }
    }

    buttons.push('<button type="button" class="page-btn" data-page="' + (state.page + 1) + '"' + (state.page === totalPages ? ' disabled' : '') + ' aria-label="Next page">&#8250;</button>');
    paginationEl.innerHTML = buttons.join('');
  }

  function render() {
    updateFilterAvailability();
    updatePageSize();
    var filtered = getFiltered();

    if (state.sort === 'default') {
      // Default order is shuffled once per day, seeded from the date, so
      // returning visitors see a fresh arrangement without the catalogue
      // reordering mid-browse. Everyone gets the same order on the same
      // day, and pagination stays stable because the seed doesn't change
      // until midnight.
      filtered = shuffleForToday(filtered);
    } else if (state.sort === 'price-asc') {
      filtered = filtered.slice().sort(function (a, b) { return effectivePrice(a) - effectivePrice(b); });
    } else if (state.sort === 'price-desc') {
      filtered = filtered.slice().sort(function (a, b) { return effectivePrice(b) - effectivePrice(a); });
    } else if (state.sort === 'newest') {
      // No "date added" field exists — "newest" is approximated as
      // reverse catalogue order, so whatever was appended last in
      // products-data.js (last row in the admin CSV / editor) surfaces
      // first, on the assumption new sarees are added to the end.
      filtered = filtered.slice().reverse();
    }

    var start = (state.page - 1) * PAGE_SIZE;
    var pageItems = filtered.slice(start, start + PAGE_SIZE);

    grid.innerHTML = pageItems.map(productCardHTML).join('');
    if (countEl) {
      // Mobile shows "Showing N sarees" under the Filters bar at all
      // times (the count row is hidden by CSS on desktop).
      countEl.style.display = '';
      countEl.textContent = 'Showing ' + filtered.length + (filtered.length === 1 ? ' saree' : ' sarees');
    }

    // Active-filter indicator: without it, arriving from header search
    // gives no visual clue that the grid is already narrowed down.
    var noteEl = document.getElementById('active-filter-note');
    if (noteEl) {
      var parts = [];
      if (state.category !== 'all') parts.push(state.category);
      if (state.series !== 'all') parts.push(seriesTitleCase(state.series));
      if (state.shade !== 'all') parts.push(state.shade);
      if (state.query.trim()) parts.push('\u201C' + state.query.trim() + '\u201D');
      var priceIsFullRange = (typeof dataMin === 'undefined') ||
        (state.priceMin === dataMin && state.priceMax === dataMax);
      if (!priceIsFullRange) parts.push('price range');
      noteEl.textContent = parts.length ? 'Filtered by: ' + parts.join(' \u00B7 ') : '';
    }
    noResults.style.display = filtered.length === 0 ? 'block' : 'none';
    renderPagination(filtered.length);
    updateQuickFilterUI();
    initHoverCycle(grid);
    if (window.__revealElements) window.__revealElements(grid, '.product-card');
  }

  // Mobile quick-filter chips + active-filter tags row. Reads the same
  // `state` object everything else reads — no separate/duplicated filter
  // state to drift out of sync. Chips light up and tags appear whenever
  // the underlying filter differs from its default, regardless of
  // whether that change came from a chip's bottom sheet or the full
  // sidebar (they're the same DOM controls either way — see qfOpenSheet).
  var quickFilterChips = document.querySelectorAll('.qf-chip');
  var activeFiltersRow = document.getElementById('active-filters-row');
  var activeFiltersTagsEl = document.getElementById('active-filters-tags');

  function priceIsFullRange() {
    return (typeof dataMin === 'undefined') || (state.priceMin === dataMin && state.priceMax === dataMax);
  }

  function updateQuickFilterUI() {
    if (hideSoldToggleMobile) hideSoldToggleMobile.classList.toggle('checked', state.hideSold);
    if (!quickFilterChips.length) return;

    var fullRange = priceIsFullRange();
    quickFilterChips.forEach(function (chip) {
      var target = chip.getAttribute('data-target');
      var hasValue =
        (target === 'category' && state.category !== 'all') ||
        (target === 'series' && state.series !== 'all') ||
        (target === 'shade' && state.shade !== 'all') ||
        (target === 'occasion' && state.occasion !== 'all') ||
        (target === 'price' && !fullRange);
      chip.classList.toggle('has-value', hasValue);
    });

    if (!activeFiltersRow || !activeFiltersTagsEl) return;

    var tags = [];
    if (state.occasion !== 'all') {
      tags.push({ label: state.occasion, reset: function () {
        state.occasion = 'all';
        setActiveButton(occasionGroup, 'all');
        recomputePriceBounds();
      }});
    }
    if (state.category !== 'all') {
      tags.push({ label: state.category, reset: function () {
        state.category = 'all';
        setActiveButton(categoryGroup, 'all');
        recomputePriceBounds();
      }});
    }
    if (state.series !== 'all') {
      tags.push({ label: seriesTitleCase(state.series), reset: function () {
        state.series = 'all';
        setActiveButton(seriesGroup, 'all');
        recomputePriceBounds();
      }});
    }
    if (state.shade !== 'all') {
      tags.push({ label: state.shade, reset: function () {
        state.shade = 'all';
        if (shadeGroup) shadeGroup.querySelectorAll('.swatch-btn').forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-value') === 'all');
        });
        recomputePriceBounds();
      }});
    }
    if (!fullRange) {
      // "Remove" on the price tag alone resets the slider back to the
      // full span for whatever OTHER filters are still active, not the
      // whole catalogue \u2014 recomputePriceBounds() already does exactly
      // that from the current state.
      tags.push({ label: 'AED ' + state.priceMin.toLocaleString() + ' \u2013 AED ' + state.priceMax.toLocaleString(), reset: function () {
        recomputePriceBounds();
      }});
    }

    var mfClearBtn = document.getElementById('mf-clear');
    if (mfClearBtn) mfClearBtn.classList.toggle('is-off', !tags.length);
    // A filter just became active (or the page opened with one): show the
    // filter box open so what's applied is visible. They can still collapse it.
    if (tags.length && !window.__mfHadTags) {
      var mfBox = document.getElementById('filters-box');
      if (mfBox) mfBox.classList.remove('collapsed');
    }
    window.__mfHadTags = tags.length > 0;

    if (!tags.length) {
      activeFiltersRow.style.display = 'none';
      activeFiltersTagsEl.innerHTML = '';
      return;
    }

    activeFiltersRow.style.display = '';
    activeFiltersTagsEl.innerHTML = tags.map(function (t, i) {
      return '<span class="active-filter-tag" data-tag-index="' + i + '">' + t.label +
        ' <button type="button" aria-label="Remove filter">&times;</button></span>';
    }).join('');
    activeFiltersTagsEl.querySelectorAll('.active-filter-tag').forEach(function (tagEl, i) {
      var removeBtn = tagEl.querySelector('button');
      if (!removeBtn) return;
      removeBtn.addEventListener('click', function () {
        tags[i].reset();
        state.page = 1;
        render();
      });
    });
  }

  if (occasionGroup) {
    occasionGroup.addEventListener('click', function (e) {
      var btn = e.target.closest('.filter-btn');
      if (!btn || btn.disabled) return;
      state.occasion = btn.getAttribute('data-value');
      setActiveButton(occasionGroup, state.occasion);
      recomputePriceBounds();
      state.page = 1;
      render();
    });
  }

  if (categoryGroup) {
    categoryGroup.addEventListener('click', function (e) {
      var btn = e.target.closest('.filter-btn');
      if (!btn || btn.disabled) return;
      state.category = btn.getAttribute('data-value');
      setActiveButton(categoryGroup, state.category);

      // If the currently selected series has no sarees in this category,
      // fall back to "All Series" rather than showing an empty grid.
      var available = seriesAvailableFor(state.category);
      if (state.series !== 'all' && !available[state.series]) {
        state.series = 'all';
        setActiveButton(seriesGroup, 'all');
      }

      recomputePriceBounds();
      state.page = 1;
      render();
    });
  }

  if (shadeGroup) {
    shadeGroup.addEventListener('click', function (e) {
      var btn = e.target.closest('.swatch-btn');
      if (!btn || btn.disabled) return;
      state.shade = btn.getAttribute('data-value');
      shadeGroup.querySelectorAll('.swatch-btn').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      recomputePriceBounds();
      state.page = 1;
      render();
    });
  }

  if (seriesGroup) {
    seriesGroup.addEventListener('click', function (e) {
      var btn = e.target.closest('.filter-btn');
      if (!btn || btn.disabled) return;
      state.series = btn.getAttribute('data-value');
      setActiveButton(seriesGroup, state.series);

      // Same reconciliation in the other direction.
      var available = categoriesAvailableFor(state.series);
      if (state.category !== 'all' && !available[state.category]) {
        state.category = 'all';
        setActiveButton(categoryGroup, 'all');
      }

      recomputePriceBounds();
      state.page = 1;
      render();
    });
  }

  if (hideSoldToggle) {
    hideSoldToggle.addEventListener('change', function () {
      state.hideSold = hideSoldToggle.checked;
      recomputePriceBounds();
      state.page = 1;
      render();
    });
  }

  // Mobile toolbar's "Hide sold out" button — mirrors the real checkbox
  // above rather than keeping its own separate state, so there's still
  // only one source of truth regardless of which control the person used.
  var hideSoldToggleMobile = document.getElementById('hide-sold-toggle-mobile');
  if (hideSoldToggleMobile && hideSoldToggle) {
    hideSoldToggleMobile.addEventListener('click', function () {
      hideSoldToggle.checked = !hideSoldToggle.checked;
      hideSoldToggle.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  // Boxed, collapsible "Filters" section (wraps the quick-filter chips +
  // active tags on mobile). Starts collapsed by default — only ever
  // toggles a CSS class, no filter state changes. See the URL-param
  // handling further down: it's forced open instead when arriving with
  // a filter already applied (e.g. from a home page occasion tile), so
  // the active tag isn't hidden behind a collapsed heading.
  var filtersBox = document.getElementById('filters-box');
  var filtersBoxHead = document.getElementById('filters-box-head');
  if (filtersBox && filtersBoxHead) {
    filtersBoxHead.addEventListener('click', function () {
      filtersBox.classList.toggle('collapsed');
    });
  }

  // Mobile: Sort moves into the golden Filters bar (Filters | Sort), so
  // the search box can take the row it used to share; on desktop it goes
  // back to where it was.
  (function () {
    var sortEl = document.getElementById('sort-select');
    var rowEl = document.getElementById('collections-search-row');
    var mfMq = window.matchMedia('(max-width: 900px)');
    if (!sortEl || !rowEl || !filtersBox || !filtersBoxHead) return;
    var head = document.createElement('div');
    head.className = 'mf-head';
    var divider = document.createElement('span');
    divider.className = 'mf-div';
    divider.setAttribute('aria-hidden', 'true');
    var home = document.createComment('sort-home');
    rowEl.insertBefore(home, sortEl);
    function place() {
      if (mfMq.matches) {
        if (!head.parentNode) {
          filtersBox.insertBefore(head, filtersBox.firstChild);
          head.appendChild(filtersBoxHead);
          head.appendChild(divider);
          head.appendChild(sortEl);
        }
      } else if (head.parentNode) {
        home.parentNode.insertBefore(sortEl, home.nextSibling);
        filtersBox.insertBefore(filtersBoxHead, head);
        head.parentNode.removeChild(head);
      }
    }
    place();
    if (mfMq.addEventListener) mfMq.addEventListener('change', place); else mfMq.addListener(place);
    var mfClear = document.getElementById('mf-clear');
    var realClear = document.getElementById('qf-clear-all');
    if (mfClear && realClear) {
      mfClear.addEventListener('click', function () { realClear.click(); filtersBox.classList.add('collapsed'); });
    }
  })();

  // Scroll hint: shows a small circled arrow at the right edge of the
  // chip row whenever it has more content scrolled off-screen than fits
  // in view, so the row's overflow-x:auto isn't the only (easy-to-miss)
  // clue that Series/etc. exist past the edge.
  var chipScrollWrap = document.querySelector('.chip-scroll-wrap');
  var chipScrollHint = document.getElementById('chip-scroll-hint');
  var chipScrollHintBtn = document.getElementById('chip-scroll-hint-btn');
  if (chipScrollWrap && chipScrollHint && quickFilterChips.length) {
    var chipRowEl = document.getElementById('quick-filter-chips');
    var updateChipScrollHint = function () {
      var atEnd = chipRowEl.scrollLeft + chipRowEl.clientWidth >= chipRowEl.scrollWidth - 4;
      var overflowing = chipRowEl.scrollWidth > chipRowEl.clientWidth + 4;
      chipScrollHint.classList.toggle('hidden', atEnd || !overflowing);
    };
    chipRowEl.addEventListener('scroll', updateChipScrollHint);
    window.addEventListener('resize', updateChipScrollHint);
    // Re-check whenever the box actually becomes visible/expands —
    // scrollWidth reads as 0 while display:none, so a check made only
    // once at page load (while still collapsed) would be wrong.
    filtersBoxHead.addEventListener('click', function () {
      setTimeout(updateChipScrollHint, 0);
    });
    setTimeout(updateChipScrollHint, 0);

    // The hint is a real button, not just a passive decoration — tapping
    // it actually scrolls the row, rather than (as reported) silently
    // passing the tap through to whichever chip happens to sit underneath.
    if (chipScrollHintBtn) {
      chipScrollHintBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var amount = chipRowEl.clientWidth * 0.6;
        if (typeof chipRowEl.scrollBy === 'function') {
          chipRowEl.scrollBy({ left: amount, behavior: 'smooth' });
        } else {
          chipRowEl.scrollLeft += amount;
        }
      });
    }
  }

  // Mobile search: expands over "Hide sold out" + Sort on focus so
  // there's room to type, and collapses back on Cancel, Escape, or a tap
  // outside the toolbar row.
  var searchRow = document.getElementById('collections-search-row');
  var searchCancelBtn = document.getElementById('search-cancel-btn');
  if (searchRow && searchInput) {
    searchInput.addEventListener('focus', function () {
      searchRow.classList.add('search-active');
    });
    searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { searchInput.blur(); searchRow.classList.remove('search-active'); }
    });
    if (searchCancelBtn) {
      searchCancelBtn.addEventListener('click', function () {
        searchInput.value = '';
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        searchInput.blur();
        searchRow.classList.remove('search-active');
      });
    }
    document.addEventListener('click', function (e) {
      if (searchRow.classList.contains('search-active') && !searchRow.contains(e.target)) {
        searchRow.classList.remove('search-active');
      }
    });
  }

  var mobileFiltersBtn = document.getElementById('mobile-filters-btn');
  var closeFiltersBtn = document.getElementById('close-filters-btn');
  var applyFiltersBtn = document.getElementById('apply-filters-btn');
  var sidebarEl = document.querySelector('.collections-sidebar');
  if (mobileFiltersBtn && sidebarEl) {
    mobileFiltersBtn.addEventListener('click', function () {
      sidebarEl.classList.add('is-open');
      updateBodyScrollLock();
    });
  }
  function closeMobileFilters() {
    if (sidebarEl) sidebarEl.classList.remove('is-open');
    updateBodyScrollLock();
  }
  if (closeFiltersBtn) closeFiltersBtn.addEventListener('click', closeMobileFilters);
  if (applyFiltersBtn) applyFiltersBtn.addEventListener('click', closeMobileFilters);

  // Mobile quick-filter chip bottom sheets. Rather than duplicating the
  // Material/Series/Shade lists or the price slider into separate
  // markup, each sheet borrows the *actual* sidebar control node for as
  // long as it's open, then hands it back to the sidebar untouched —
  // one set of buttons, one set of event listeners, no risk of the two
  // UIs drifting apart.
  var qfSheetOverlay = document.getElementById('qf-sheet-overlay');
  var qfSheetTitle = document.getElementById('qf-sheet-title');
  var qfSheetBody = document.getElementById('qf-sheet-body');
  var qfSheetClose = document.getElementById('qf-sheet-close');
  var qfMoved = null; // { node, parent, nextSibling } — where to put it back

  var QF_TARGETS = {
    occasion: { id: 'occasion-filter', label: 'Occasion' },
    price: { id: 'price-range-slider', label: 'Price Range' },
    category: { id: 'category-filter', label: 'Material' },
    shade: { id: 'shade-filter', label: 'Shade' },
    series: { id: 'series-filter', label: 'Series' }
  };

  function qfRestoreMovedNode() {
    if (qfMoved) {
      qfMoved.parent.insertBefore(qfMoved.node, qfMoved.nextSibling);
      qfMoved = null;
    }
    if (qfSheetBody) qfSheetBody.innerHTML = '';
  }

  function qfCloseSheet() {
    qfRestoreMovedNode();
    if (qfSheetOverlay) qfSheetOverlay.classList.remove('is-open');
    updateBodyScrollLock();
  }

  function qfOpenSheet(target) {
    if (!qfSheetOverlay || !qfSheetTitle || !qfSheetBody) return;

    var cfg = QF_TARGETS[target];
    var node = cfg && document.getElementById(cfg.id);
    if (!cfg || !node) return;

    qfRestoreMovedNode();
    qfMoved = { node: node, parent: node.parentNode, nextSibling: node.nextSibling };
    qfSheetTitle.textContent = cfg.label;
    qfSheetBody.appendChild(node);

    // The Price sheet also gets a row of quick preset ranges under the
    // slider (matching the reference design) — tapping one just moves the
    // *real* slider inputs and fires their existing 'input' listener, so
    // there's still only one source of truth for the price filter.
    if (target === 'price' && priceMinInput && priceMaxInput) {
      var rangeLo = Number(priceMinInput.min);
      var rangeHi = Number(priceMinInput.max);
      var step = Math.max(50, Math.round((rangeHi - rangeLo) / 4 / 50) * 50);
      var bands = [
        [rangeLo, rangeLo + step],
        [rangeLo + step, rangeLo + 2 * step],
        [rangeLo + 2 * step, rangeLo + 3 * step],
        [rangeLo + 3 * step, null] // null = open-ended "X+" band
      ];

      var bandsWrap = document.createElement('div');
      bandsWrap.className = 'qf-price-bands';

      function paintBandActive() {
        var curLo = Number(priceMinInput.value);
        var curHi = Number(priceMaxInput.value);
        bandsWrap.querySelectorAll('.qf-price-band').forEach(function (el, i) {
          var b = bands[i];
          var isActive = curLo === b[0] && (b[1] === null ? curHi === rangeHi : curHi === b[1]);
          el.classList.toggle('active', isActive);
        });
      }

      bands.forEach(function (b) {
        var opt = document.createElement('button');
        opt.type = 'button';
        opt.className = 'qf-price-band';
        opt.textContent = b[1] === null
          ? ('AED ' + b[0].toLocaleString() + '+')
          : ('AED ' + b[0].toLocaleString() + ' \u2013 AED ' + b[1].toLocaleString());
        opt.addEventListener('click', function () {
          priceMinInput.value = b[0];
          priceMaxInput.value = b[1] === null ? rangeHi : b[1];
          priceMaxInput.dispatchEvent(new Event('input', { bubbles: true }));
          paintBandActive();
        });
        bandsWrap.appendChild(opt);
      });

      qfSheetBody.appendChild(bandsWrap);
      paintBandActive();
    }

    var applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'btn btn-primary apply-filters-btn qf-apply-btn';
    applyBtn.textContent = 'Apply ' + cfg.label;
    applyBtn.addEventListener('click', qfCloseSheet);
    qfSheetBody.appendChild(applyBtn);

    qfSheetOverlay.classList.add('is-open');
    updateBodyScrollLock();
  }

  quickFilterChips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      qfOpenSheet(chip.getAttribute('data-target'));
    });
  });
  if (qfSheetClose) qfSheetClose.addEventListener('click', qfCloseSheet);
  if (qfSheetOverlay) qfSheetOverlay.addEventListener('click', function (e) {
    if (e.target === qfSheetOverlay) qfCloseSheet();
  });
  var qfClearAllBtn = document.getElementById('qf-clear-all');
  if (qfClearAllBtn) qfClearAllBtn.addEventListener('click', function () {
    var clearBtn = document.getElementById('clear-all-filters');
    if (clearBtn) clearBtn.click();
  });

  if (searchInput) {
    searchInput.addEventListener('input', function () {
      state.query = searchInput.value;
      recomputePriceBounds();
      state.page = 1;
      render();
    });
  }

  // Price range dual-handle slider — bounds computed from actual saree
  // prices rather than a hardcoded guess.
  var priceMinInput = document.getElementById('price-min-input');
  var priceMaxInput = document.getElementById('price-max-input');
  var priceMinLabel = document.getElementById('price-min-label');
  var priceMaxLabel = document.getElementById('price-max-label');
  var priceTrackFill = document.getElementById('price-track-fill');
  var updatePriceUI = function () {};
  var dataMin, dataMax;

  // Recomputes the slider's own min/max from whichever sarees match
  // every OTHER active filter (category/series/shade/occasion/search/
  // hide-sold) — not the whole catalogue — then resets the slider to
  // that new full span. Called on first load and again whenever one of
  // those other filters changes, so "AED X – AED Y" always reflects
  // what's actually in the filtered list instead of staying pinned to
  // the full catalogue's range no matter what else is selected.
  function recomputePriceBounds() {
    if (!priceMinInput || !priceMaxInput || !window.PRODUCTS || !window.PRODUCTS.length) return;
    var q = state.query.trim().toLowerCase();
    var scoped = window.PRODUCTS.filter(function (p) {
      if ((p.department || 'saree') !== 'saree') return false;
      var okCat = state.category === 'all' || p.material === state.category;
      var okSeries = state.series === 'all' || p.series === state.series;
      var okShade = state.shade === 'all' || p.shade === state.shade;
      var okOccasion = state.occasion === 'all' || (p.occasions && p.occasions.indexOf(state.occasion) !== -1);
      var okSold = !state.hideSold || !p.sold;
      var okQuery = !q || SEARCH_FIELDS.some(function (f) {
        return p[f] && String(p[f]).toLowerCase().indexOf(q) !== -1;
      });
      return okCat && okSeries && okShade && okOccasion && okSold && okQuery && !isSoldOutExpired(p);
    });
    // A combination with zero matches falls back to the full catalogue's
    // span rather than a stale or degenerate [0,0] slider — getFiltered()
    // already shows "no results" correctly regardless of what the
    // slider displays in that case.
    var source = scoped.length ? scoped : window.PRODUCTS.filter(function (p) { return (p.department || 'saree') === 'saree'; });
    var prices = source.map(function (p) { return effectivePrice(p); });
    dataMin = Math.floor(Math.min.apply(null, prices) / 50) * 50;
    dataMax = Math.ceil(Math.max.apply(null, prices) / 50) * 50;
    if (dataMax <= dataMin) dataMax = dataMin + 50;

    priceMinInput.min = dataMin; priceMinInput.max = dataMax;
    priceMaxInput.min = dataMin; priceMaxInput.max = dataMax;
    priceMinInput.value = dataMin;
    priceMaxInput.value = dataMax;
    state.priceMin = dataMin;
    state.priceMax = dataMax;
    state.priceTouchedByUser = false;
    updatePriceUI();
  }

  if (priceMinInput && priceMaxInput && window.PRODUCTS && window.PRODUCTS.length) {
    updatePriceUI = function () {
      var lo = Math.min(Number(priceMinInput.value), Number(priceMaxInput.value));
      var hi = Math.max(Number(priceMinInput.value), Number(priceMaxInput.value));
      priceMinLabel.textContent = lo.toLocaleString();
      priceMaxLabel.textContent = hi.toLocaleString();
      if (priceTrackFill) {
        var pctLo = ((lo - dataMin) / (dataMax - dataMin)) * 100;
        var pctHi = ((hi - dataMin) / (dataMax - dataMin)) * 100;
        priceTrackFill.style.left = pctLo + '%';
        priceTrackFill.style.width = (pctHi - pctLo) + '%';
      }
    };
    recomputePriceBounds();

    function onPriceChange() {
      state.priceMin = Math.min(Number(priceMinInput.value), Number(priceMaxInput.value));
      state.priceMax = Math.max(Number(priceMinInput.value), Number(priceMaxInput.value));
      state.priceTouchedByUser = true;
      state.page = 1;
      updatePriceUI();
      render();
    }
    priceMinInput.addEventListener('input', onPriceChange);
    priceMaxInput.addEventListener('input', onPriceChange);
  }

  var sortSelect = document.getElementById('sort-select');
  if (sortSelect) {
    sortSelect.addEventListener('change', function () {
      state.sort = sortSelect.value;
      state.page = 1;
      render();
    });
  }

  var clearFiltersBtn = document.getElementById('clear-all-filters');
  if (clearFiltersBtn) {
    clearFiltersBtn.addEventListener('click', function () {
      state.category = 'all';
      state.series = 'all';
      state.shade = 'all';
      state.occasion = 'all';
      if (occasionGroup) setActiveButton(occasionGroup, 'all');
      if (shadeGroup) shadeGroup.querySelectorAll('.swatch-btn').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-value') === 'all');
      });
      state.hideSold = false;
      state.query = '';
      state.sort = 'default';
      state.page = 1;
      if (categoryGroup) setActiveButton(categoryGroup, 'all');
      if (seriesGroup) setActiveButton(seriesGroup, 'all');
      if (hideSoldToggle) hideSoldToggle.checked = false;
      if (searchInput) searchInput.value = '';
      if (sortSelect) sortSelect.value = 'default';
      // Every other filter is already back to 'all' above, so this
      // recomputes the slider against the full catalogue again.
      recomputePriceBounds();
      render();
    });
  }

  if (paginationEl) {
    paginationEl.addEventListener('click', function (e) {
      var btn = e.target.closest('.page-btn');
      if (!btn || btn.disabled) return;
      var target = parseInt(btn.getAttribute('data-page'), 10);
      if (!target || target === state.page) return;
      state.page = target;
      render();
      grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  // Pre-set the category/series/shade/occasion/price/sort/search filter
  // if arriving from a link elsewhere on the site, e.g.
  // collections.html?series=SUMANGALI or collections.html?q=floral&open=SU003
  // -- or a curated admin-built link (see admin's "Send Filtered List"
  // tool), which can set any combination of these at once, plus
  // hideSold=1 to only ever show items actually available to buy.
  var params = new URLSearchParams(window.location.search);
  var catParam = params.get('category');
  var seriesParam = params.get('series');
  var shadeParam = params.get('shade');
  var occasionParam = params.get('occasion');
  var queryParam = params.get('q');
  var openParam = params.get('open');
  var priceMinParam = params.get('priceMin');
  var priceMaxParam = params.get('priceMax');
  var sortParam = params.get('sort');
  var hideSoldParam = params.get('hideSold');

  if (occasionParam && occasionGroup && occasionGroup.querySelector('.filter-btn[data-value="' + occasionParam.replace(/"/g, '') + '"]')) {
    state.occasion = occasionParam;
    setActiveButton(occasionGroup, occasionParam);
  }

  if (catParam && categoryGroup && categoryGroup.querySelector('.filter-btn[data-value="' + catParam.replace(/"/g, '') + '"]')) {
    state.category = catParam;
    setActiveButton(categoryGroup, catParam);
  }

  if (seriesParam && seriesGroup && seriesGroup.querySelector('.filter-btn[data-value="' + seriesParam.replace(/"/g, '') + '"]')) {
    // Only honor it if it's actually compatible with the category above.
    var availableWithCat = seriesAvailableFor(state.category);
    if (state.category === 'all' || availableWithCat[seriesParam]) {
      state.series = seriesParam;
      setActiveButton(seriesGroup, seriesParam);
    }
  }

  if (shadeParam && shadeGroup && shadeGroup.querySelector('.swatch-btn[data-value="' + shadeParam.replace(/"/g, '') + '"]')) {
    state.shade = shadeParam;
    shadeGroup.querySelectorAll('.swatch-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-value') === shadeParam);
    });
  }

  if (queryParam && searchInput) {
    state.query = queryParam;
    searchInput.value = queryParam;
  }

  if (hideSoldParam === '1') {
    state.hideSold = true;
    if (hideSoldToggle) hideSoldToggle.checked = true;
  }

  // Any of the above may have narrowed the catalogue before the price
  // slider's bounds were first computed, so recompute them now against
  // whatever filters just got applied from the URL -- then, if the URL
  // also specifies an explicit price range, that overrides it below.
  recomputePriceBounds();

  if (priceMinInput && priceMaxInput && priceMinParam !== null && priceMaxParam !== null) {
    var pMinFromUrl = Number(priceMinParam);
    var pMaxFromUrl = Number(priceMaxParam);
    if (!isNaN(pMinFromUrl) && !isNaN(pMaxFromUrl)) {
      priceMinInput.value = pMinFromUrl;
      priceMaxInput.value = pMaxFromUrl;
      state.priceMin = pMinFromUrl;
      state.priceMax = pMaxFromUrl;
      state.priceTouchedByUser = true;
      updatePriceUI();
    }
  }

  if (sortParam && sortSelect && ['default', 'price-asc', 'price-desc', 'newest'].indexOf(sortParam) !== -1) {
    state.sort = sortParam;
    sortSelect.value = sortParam;
  }

  // Arriving with a filter already applied (e.g. a home page occasion
  // tile, or an admin-built shared link) should show that immediately,
  // not hide it behind a collapsed "Filters" heading — a normal visit
  // with nothing pre-applied still starts collapsed as usual.
  if (filtersBox && (state.occasion !== 'all' || state.category !== 'all' || state.series !== 'all' || state.shade !== 'all' || state.hideSold || queryParam)) {
    filtersBox.classList.remove('collapsed');
  }

  render();
  buildLightbox();

  // The sold-out visibility window (site-settings.json) usually hasn't
  // finished loading yet by the time this first render() runs -- it
  // renders once more against the real value once it arrives, rather
  // than leaving the page stuck on the 60-day default until next
  // reload. Harmless no-op re-render if the value turned out to match.
  document.addEventListener('site-settings-ready', render);

  // Re-check page size on resize (debounced) — only actually re-renders
  // if the number of columns that fit has genuinely changed, not on
  // every pixel of dragging.
  var resizeDebounce = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeDebounce);
    resizeDebounce = setTimeout(function () {
      if (updatePageSize()) render();
    }, 200);
  });

  if (openParam) {
    var openProduct = window.PRODUCTS.find(function (p) { return p.id === openParam; });
    if (openProduct) window.openLightbox(openProduct);
  }

  // Open the lightbox when a saree card is clicked.
  grid.addEventListener('click', function (e) {
    var card = e.target.closest('.product-card');
    if (!card) return;
    var id = card.getAttribute('data-id');
    var product = window.PRODUCTS.find(function (p) { return p.id === id; });
    if (product) window.openLightbox(product);
  });
}

/* ---------- Jewellery & Accessories page ----------
   A deliberately simpler sibling to Collections above: just a type
   chip row, search, sort, hide-sold-out, and a price slider — the
   richer material/series/shade/occasion filter drawer only ever
   applied to sarees and has no equivalent here, per the agreed scope.
   Reuses the genuinely shared pieces (productCardHTML, openLightbox,
   cartAddItem, effectivePrice, shuffleForToday) rather than any part
   of initCollectionsPage's own closure, which is saree-specific
   top to bottom and not meant to be shared. */
function initJewelleryAccessoriesPage() {
  var grid = document.getElementById('ja-product-grid');
  if (!grid || typeof window.PRODUCTS === 'undefined') return;

  var DEFAULT_PAGE_SIZE = 16;
  var PAGE_SIZE = DEFAULT_PAGE_SIZE;
  var state = { type: 'all', hideSold: false, page: 1, query: '', priceMin: null, priceMax: null, sort: 'default' };

  var chipRow = document.getElementById('ja-chip-row');
  var searchInput = document.getElementById('ja-search-input');
  var sortSelect = document.getElementById('ja-sort-select');
  var hideSoldToggle = document.getElementById('ja-hide-sold-toggle');
  var resultsCountEl = document.getElementById('ja-results-count');
  var noResultsEl = document.getElementById('ja-no-results');
  var paginationEl = document.getElementById('ja-pagination');

  var SEARCH_FIELDS = ['id', 'baseId', 'type', 'colour', 'category', 'note'];

  // Collapses a Bangles & Bracelets size family (JW006-24, JW006-26...)
  // into ONE representative card per design, same grouping notion as
  // jewelleryGroupSiblings/nonSareeCardHTML use — the grid should show
  // one card per design, not one per size.
  function groupedCatalogue() {
    var all = (window.PRODUCTS || []).filter(function (p) { return p.department === 'jewellery' || p.department === 'accessory'; });
    var seen = {};
    var out = [];
    all.forEach(function (p) {
      var key = p.baseId || p.id;
      if (seen[key]) return;
      seen[key] = true;
      var group = jewelleryGroupSiblings(p);
      // Represented by its first still-available sibling so clicking
      // the card opens a buyable size by default; if every size is
      // sold, falls back to the first one — nonSareeCardHTML already
      // shows the Sold Out ribbon correctly either way, since that's
      // based on the whole group, not just this one representative.
      var representative = group.filter(function (s) { return !s.sold; })[0] || group[0];
      out.push(representative);
    });
    return out;
  }

  // isUnfiltered() no longer gates row-filling (see updatePageSize()
  // below) — kept only to decide whether to show the live results
  // count, same reasoning as Collections' own version of this.
  // ignoreHideSold: "Hide sold out" alone doesn't count as narrowing
  // for the count-hint's purpose (per explicit request, matching
  // Collections' identical behavior) — the hint only earns its place
  // once a real filter (category/search/price) is active.
  function isUnfiltered(ignoreHideSold) {
    return state.type === 'all' && (ignoreHideSold || !state.hideSold) && !state.query.trim() &&
      (typeof dataMin === 'undefined' || (state.priceMin === dataMin && state.priceMax === dataMax));
  }

  function getFiltered() {
    var q = state.query.trim().toLowerCase();
    return groupedCatalogue().filter(function (p) {
      // Accessory used to store its one value ("Artificial Flowers")
      // under p.category rather than p.type, so this used to also check
      // p.category as a fallback -- no longer needed now that both
      // departments share p.type, but kept as a fallback for an older
      // catalogue export that still has it under category.
      var okType = state.type === 'all' || p.type === state.type || p.category === state.type;
      var okSold = !state.hideSold || !p.sold;
      var okQuery = !q || SEARCH_FIELDS.some(function (f) { return p[f] && String(p[f]).toLowerCase().indexOf(q) !== -1; });
      var price = effectivePrice(p);
      var okMinPrice = state.priceMin === null || price >= state.priceMin;
      var okMaxPrice = state.priceMax === null || price <= state.priceMax;
      // Expired sold-out items never show, regardless of the Hide Sold
      // Out toggle -- that toggle only affects items still within the
      // visibility window.
      return okType && okSold && okQuery && okMinPrice && okMaxPrice && !isSoldOutExpired(p);
    });
  }

  // Same whole-row-filling approach as Collections (see that function's
  // own comments for the full reasoning) — re-implemented here rather
  // than shared, since the two pages' pagination state isn't shared
  // either. Applies regardless of chip/search/price/hide-sold state,
  // same as the Collections version.
  function currentColumnCount() {
    var cols = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length;
    return cols || 1;
  }
  function updatePageSize() {
    var cols = currentColumnCount();
    var rows = Math.max(1, Math.round(DEFAULT_PAGE_SIZE / cols));
    var next = cols * rows;
    if (next !== PAGE_SIZE) {
      var firstVisibleIndex = (state.page - 1) * PAGE_SIZE;
      PAGE_SIZE = next;
      state.page = Math.floor(firstVisibleIndex / PAGE_SIZE) + 1;
      return true;
    }
    return false;
  }

  function renderPagination(totalItems) {
    var totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    if (totalPages <= 1) { paginationEl.innerHTML = ''; return; }

    var buttons = [];
    buttons.push('<button type="button" class="page-btn" data-page="' + (state.page - 1) + '"' + (state.page === 1 ? ' disabled' : '') + ' aria-label="Previous page">&#8249;</button>');
    for (var i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || Math.abs(i - state.page) <= 1) {
        buttons.push('<button type="button" class="page-btn' + (i === state.page ? ' active' : '') + '" data-page="' + i + '">' + i + '</button>');
      } else if (Math.abs(i - state.page) === 2) {
        buttons.push('<span class="page-btn page-ellipsis">&hellip;</span>');
      }
    }
    buttons.push('<button type="button" class="page-btn" data-page="' + (state.page + 1) + '"' + (state.page === totalPages ? ' disabled' : '') + ' aria-label="Next page">&#8250;</button>');
    paginationEl.innerHTML = buttons.join('');
  }

  function render() {
    updatePageSize();
    var filtered = getFiltered();

    if (state.sort === 'default') {
      filtered = shuffleForToday(filtered);
    } else if (state.sort === 'price-asc') {
      filtered = filtered.slice().sort(function (a, b) { return effectivePrice(a) - effectivePrice(b); });
    } else if (state.sort === 'price-desc') {
      filtered = filtered.slice().sort(function (a, b) { return effectivePrice(b) - effectivePrice(a); });
    } else if (state.sort === 'newest') {
      filtered = filtered.slice().reverse();
    }

    var start = (state.page - 1) * PAGE_SIZE;
    var pageItems = filtered.slice(start, start + PAGE_SIZE);

    grid.innerHTML = pageItems.map(productCardHTML).join('');
    noResultsEl.style.display = filtered.length ? 'none' : 'block';

    if (resultsCountEl) {
      // Always filled in; on desktop CSS hides it while nothing is filtered,
      // on mobile it sits under the Filters bar next to Clear All.
      var jaUnfiltered = isUnfiltered(true);
      resultsCountEl.classList.toggle('is-unfiltered', jaUnfiltered);
      resultsCountEl.textContent = 'Showing ' + filtered.length + (filtered.length === 1 ? ' piece' : ' pieces');
      var jaMfClear = document.getElementById('ja-mf-clear');
      if (jaMfClear) jaMfClear.classList.toggle('is-off', jaUnfiltered);
    }

    var jaNoteEl = document.getElementById('ja-active-filter-note');
    var jaPriceIsFullRange = (typeof dataMin === 'undefined') || (state.priceMin === dataMin && state.priceMax === dataMax);
    if (jaNoteEl) {
      var noteParts = [];
      if (state.type !== 'all') noteParts.push(state.type);
      if (state.query.trim()) noteParts.push('\u201C' + state.query.trim() + '\u201D');
      if (!jaPriceIsFullRange) noteParts.push('price range');
      jaNoteEl.textContent = noteParts.length ? 'Filtered by: ' + noteParts.join(' \u00B7 ') : '';
    }

    // Active Filters tags inside the mobile Filters box -- same pattern
    // as Sarees: one removable tag per active dimension, "Clear all"
    // delegates to the same button the desktop header already uses
    // rather than duplicating that reset logic.
    var jaActiveFiltersRow = document.getElementById('ja-active-filters-row');
    var jaActiveFiltersTagsEl = document.getElementById('ja-active-filters-tags');
    if (jaActiveFiltersRow && jaActiveFiltersTagsEl) {
      var jaTags = [];
      if (state.type !== 'all') {
        jaTags.push({ label: state.type, reset: function () {
          state.type = 'all';
          chipRow.querySelectorAll('.filter-btn').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-value') === 'all'); });
          recomputePriceBounds();
        }});
      }
      if (state.query.trim()) {
        jaTags.push({ label: '\u201C' + state.query.trim() + '\u201D', reset: function () {
          state.query = '';
          searchInput.value = '';
          recomputePriceBounds();
        }});
      }
      if (!jaPriceIsFullRange) {
        // "Remove" on the price tag alone resets back to the full span
        // for whatever OTHER filter (type/search/hide-sold) is still
        // active, not the whole catalogue.
        jaTags.push({ label: 'AED ' + state.priceMin.toLocaleString() + ' \u2013 AED ' + state.priceMax.toLocaleString(), reset: function () {
          recomputePriceBounds();
        }});
      }

      if (jaTags.length && !window.__jaHadTags) {
        var jaBoxEl = document.getElementById('ja-sidebar');
        if (jaBoxEl) jaBoxEl.classList.remove('collapsed');
      }
      window.__jaHadTags = jaTags.length > 0;
      if (!jaTags.length) {
        jaActiveFiltersRow.style.display = 'none';
        jaActiveFiltersTagsEl.innerHTML = '';
      } else {
        jaActiveFiltersRow.style.display = '';
        jaActiveFiltersTagsEl.innerHTML = jaTags.map(function (t, i) {
          return '<span class="active-filter-tag" data-tag-index="' + i + '">' + t.label +
            ' <button type="button" aria-label="Remove filter">&times;</button></span>';
        }).join('');
        jaActiveFiltersTagsEl.querySelectorAll('.active-filter-tag').forEach(function (tagEl, i) {
          var removeBtn = tagEl.querySelector('button');
          if (!removeBtn) return;
          removeBtn.addEventListener('click', function () {
            jaTags[i].reset();
            state.page = 1;
            render();
          });
        });
      }
    }

    renderPagination(filtered.length);

    grid.querySelectorAll('.product-card').forEach(function (card) {
      card.addEventListener('click', function () {
        var id = card.getAttribute('data-id');
        var product = window.PRODUCTS.find(function (p) { return p.id === id; });
        if (product) window.openLightbox(product);
      });
    });

    initHoverCycle(grid);
  }

  // A category with zero items right now -- none at all, sold out or
  // not -- is hidden entirely rather than shown as an empty/dead-end
  // filter. A category that still has at least one item, even if every
  // single one of them is sold out, stays visible as a normal,
  // clickable chip (the grid will just show it as Sold Out, same as
  // any other out-of-stock item).
  (function hideEmptyChips() {
    var allTypes = groupedCatalogue().map(function (p) { return p.type; });
    chipRow.querySelectorAll('.filter-btn').forEach(function (btn) {
      var val = btn.getAttribute('data-value');
      if (val === 'all') return;
      if (allTypes.indexOf(val) === -1) {
        btn.style.display = 'none';
      }
    });
  })();

  chipRow.querySelectorAll('.filter-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      chipRow.querySelectorAll('.filter-btn').forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      state.type = btn.getAttribute('data-value');
      recomputePriceBounds();
      state.page = 1;
      render();
    });
  });

  var jaQfClearAllBtn = document.getElementById('ja-qf-clear-all');
  if (jaQfClearAllBtn) {
    jaQfClearAllBtn.addEventListener('click', function () {
      var mainClearBtn = document.getElementById('ja-clear-all-filters');
      if (mainClearBtn) mainClearBtn.click();
    });
  }

  var clearAllBtn = document.getElementById('ja-clear-all-filters');
  if (clearAllBtn) {
    clearAllBtn.addEventListener('click', function () {
      state.type = 'all';
      state.hideSold = false;
      state.query = '';
      state.page = 1;
      chipRow.querySelectorAll('.filter-btn').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-value') === 'all'); });
      hideSoldToggle.checked = false;
      var mobileToggleBtn = document.getElementById('ja-hide-sold-toggle-mobile');
      if (mobileToggleBtn) mobileToggleBtn.classList.remove('checked');
      searchInput.value = '';
      // state.type/query/hideSold are already back to defaults above, so
      // this recomputes the slider against the full catalogue again.
      recomputePriceBounds();
      render();
    });
  }

  searchInput.addEventListener('input', function () {
    state.query = searchInput.value;
    recomputePriceBounds();
    state.page = 1;
    render();
  });

  sortSelect.addEventListener('change', function () {
    state.sort = sortSelect.value;
    state.page = 1;
    render();
  });

  hideSoldToggle.addEventListener('change', function () {
    state.hideSold = hideSoldToggle.checked;
    recomputePriceBounds();
    state.page = 1;
    render();
  });

  paginationEl.addEventListener('click', function (e) {
    var btn = e.target.closest('.page-btn[data-page]');
    if (!btn || btn.disabled) return;
    var page = Number(btn.getAttribute('data-page'));
    if (page < 1) return;
    state.page = page;
    render();
    grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Price slider — same dual-handle pattern as Collections, bounds
  // computed from the actual jewellery/accessory prices in the
  // catalogue (grouped, so a bangle family counts once at its lowest
  // size's price, not three times).
  var priceMinInput = document.getElementById('ja-price-min-input');
  var priceMaxInput = document.getElementById('ja-price-max-input');
  var priceMinLabel = document.getElementById('ja-price-min-label');
  var priceMaxLabel = document.getElementById('ja-price-max-label');
  var priceTrackFill = document.getElementById('ja-price-track-fill');
  var dataMin, dataMax, updatePriceUI = function () {};

  // Recomputes the slider's own min/max from whichever pieces match
  // the OTHER active filters (type chip/search/hide-sold) — not the
  // whole catalogue — then resets the slider to that new full span.
  // Called on first load and again whenever one of those filters
  // changes, same fix as Collections' identical issue: without this,
  // "AED X – AED Y" stayed pinned to the full catalogue's range no
  // matter which category chip was selected.
  function recomputePriceBounds() {
    if (!priceMinInput || !priceMaxInput) return;
    var q = state.query.trim().toLowerCase();
    var scoped = groupedCatalogue().filter(function (p) {
      var okType = state.type === 'all' || p.type === state.type || p.category === state.type;
      var okSold = !state.hideSold || !p.sold;
      var okQuery = !q || SEARCH_FIELDS.some(function (f) { return p[f] && String(p[f]).toLowerCase().indexOf(q) !== -1; });
      return okType && okSold && okQuery && !isSoldOutExpired(p);
    });
    var source = scoped.length ? scoped : groupedCatalogue();
    var prices = source.map(function (p) { return effectivePrice(p); });
    if (!prices.length) return;
    dataMin = Math.floor(Math.min.apply(null, prices) / 5) * 5;
    dataMax = Math.ceil(Math.max.apply(null, prices) / 5) * 5;
    if (dataMax <= dataMin) dataMax = dataMin + 5;

    priceMinInput.min = dataMin; priceMinInput.max = dataMax;
    priceMaxInput.min = dataMin; priceMaxInput.max = dataMax;
    priceMinInput.value = dataMin;
    priceMaxInput.value = dataMax;
    state.priceMin = dataMin;
    state.priceMax = dataMax;
    updatePriceUI();
  }

  if (priceMinInput && priceMaxInput) {
    updatePriceUI = function () {
      var lo = Math.min(Number(priceMinInput.value), Number(priceMaxInput.value));
      var hi = Math.max(Number(priceMinInput.value), Number(priceMaxInput.value));
      priceMinLabel.textContent = lo.toLocaleString();
      priceMaxLabel.textContent = hi.toLocaleString();
      if (priceTrackFill) {
        var pctLo = ((lo - dataMin) / (dataMax - dataMin)) * 100;
        var pctHi = ((hi - dataMin) / (dataMax - dataMin)) * 100;
        priceTrackFill.style.left = pctLo + '%';
        priceTrackFill.style.width = (pctHi - pctLo) + '%';
      }
    };
    recomputePriceBounds();

    function onPriceChange() {
      state.priceMin = Math.min(Number(priceMinInput.value), Number(priceMaxInput.value));
      state.priceMax = Math.max(Number(priceMinInput.value), Number(priceMaxInput.value));
      state.priceTouchedByUser = true;
      state.page = 1;
      updatePriceUI();
      render();
    }
    priceMinInput.addEventListener('input', onPriceChange);
    priceMaxInput.addEventListener('input', onPriceChange);
  }

  window.addEventListener('resize', function () {
    clearTimeout(window.__jaResizeTimer);
    window.__jaResizeTimer = setTimeout(function () { render(); }, 150);
  });

  // Mobile "Filters" box: starts collapsed, same as Sarees' version.
  var jaSidebar = document.getElementById('ja-sidebar');
  var filtersBoxHead = document.getElementById('ja-filters-box-head');
  if (jaSidebar && filtersBoxHead) {
    jaSidebar.classList.add('collapsed');
    filtersBoxHead.addEventListener('click', function () {
      jaSidebar.classList.toggle('collapsed');
    });
  }

  // Mobile: Sort moves into the golden Filters bar (Filters | Sort), the
  // search box takes the row it shared, same as Sarees.
  (function () {
    var sortEl = document.getElementById('ja-sort-select');
    var rowEl = document.getElementById('ja-search-row');
    var mq = window.matchMedia('(max-width: 900px)');
    if (!sortEl || !rowEl || !jaSidebar || !filtersBoxHead) return;
    var head = document.createElement('div');
    head.className = 'mf-head';
    var divider = document.createElement('span');
    divider.className = 'mf-div';
    divider.setAttribute('aria-hidden', 'true');
    var home = document.createComment('sort-home');
    rowEl.insertBefore(home, sortEl);
    function place() {
      if (mq.matches) {
        if (!head.parentNode) {
          jaSidebar.insertBefore(head, jaSidebar.firstChild);
          head.appendChild(filtersBoxHead);
          head.appendChild(divider);
          head.appendChild(sortEl);
        }
      } else if (head.parentNode) {
        home.parentNode.insertBefore(sortEl, home.nextSibling);
        jaSidebar.insertBefore(filtersBoxHead, head);
        head.parentNode.removeChild(head);
      }
    }
    place();
    if (mq.addEventListener) mq.addEventListener('change', place); else mq.addListener(place);
    var mfc = document.getElementById('ja-mf-clear');
    var realClear = document.getElementById('ja-clear-all-filters');
    if (mfc && realClear) mfc.addEventListener('click', function () { realClear.click(); jaSidebar.classList.add('collapsed'); });
  })();

  // Animated scroll-hint circle on the category chip row — same
  // reasoning and behavior as Sarees' quick-filter-chips: the row's
  // own overflow-x:auto on mobile has no visual cue otherwise that
  // "Artificial Flowers" (the last chip) exists past the edge.
  var jaChipScrollHint = document.getElementById('ja-chip-scroll-hint');
  var jaChipScrollHintBtn = document.getElementById('ja-chip-scroll-hint-btn');
  if (jaChipScrollHint && chipRow) {
    var updateJaChipScrollHint = function () {
      var atEnd = chipRow.scrollLeft + chipRow.clientWidth >= chipRow.scrollWidth - 4;
      var overflowing = chipRow.scrollWidth > chipRow.clientWidth + 4;
      jaChipScrollHint.classList.toggle('hidden', atEnd || !overflowing);
    };
    chipRow.addEventListener('scroll', updateJaChipScrollHint);
    window.addEventListener('resize', updateJaChipScrollHint);
    // scrollWidth reads 0 while the Filters box is still collapsed
    // (display:none), so re-check right after it's opened too.
    filtersBoxHead.addEventListener('click', function () {
      setTimeout(updateJaChipScrollHint, 0);
    });
    setTimeout(updateJaChipScrollHint, 0);

    if (jaChipScrollHintBtn) {
      jaChipScrollHintBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        // A direct scrollLeft assignment always works, unlike scrollBy's
        // options-object smooth-scroll, which has had real quirks in
        // some mobile browser contexts silently no-oping instead of
        // falling back to an instant scroll. CSS scroll-behavior on
        // #ja-chip-row (mobile only) gives the same smooth feel.
        var amount = chipRow.clientWidth * 0.6;
        chipRow.scrollLeft = chipRow.scrollLeft + amount;
        updateJaChipScrollHint();
      });
    }
  }

  // Mobile "Hide sold out" is a separate pill button (quick access in
  // the toolbar row) rather than the desktop toggle-switch inside the
  // filters box — same split Sarees uses. Both drive the same
  // state.hideSold; only one of the two is ever actually visible at a
  // given screen width, via the CSS already in place for each.
  var hideSoldMobileBtn = document.getElementById('ja-hide-sold-toggle-mobile');
  if (hideSoldMobileBtn) {
    hideSoldMobileBtn.addEventListener('click', function () {
      state.hideSold = !state.hideSold;
      hideSoldToggle.checked = state.hideSold;
      hideSoldMobileBtn.classList.toggle('checked', state.hideSold);
      recomputePriceBounds();
      state.page = 1;
      render();
    });
  }

  // Mobile search: expands over Hide Sold Out + Sort on focus (same
  // animation and triggers as Sarees' equivalent), collapses back on
  // Cancel, Escape, or a tap outside the toolbar row.
  var jaSearchRow = document.getElementById('ja-search-row');
  var jaSearchCancelBtn = document.getElementById('ja-search-cancel-btn');
  if (jaSearchRow && searchInput) {
    searchInput.addEventListener('focus', function () {
      jaSearchRow.classList.add('search-active');
    });
    searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { searchInput.blur(); jaSearchRow.classList.remove('search-active'); }
    });
    if (jaSearchCancelBtn) {
      jaSearchCancelBtn.addEventListener('click', function () {
        searchInput.value = '';
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        searchInput.blur();
        jaSearchRow.classList.remove('search-active');
      });
    }
    document.addEventListener('click', function (e) {
      if (jaSearchRow.classList.contains('search-active') && !jaSearchRow.contains(e.target)) {
        jaSearchRow.classList.remove('search-active');
      }
    });
  }

  // Pre-set the category/search/price/sort filter and/or open a specific
  // item's lightbox if arriving from a link elsewhere on the site, e.g.
  // the home page's category tiles (?type=Bangles%20%26%20Bracelets) or
  // a shared product link (?open=JW001) -- or a curated admin-built link
  // (see admin's "Send Filtered List" tool), which can set any
  // combination of these at once, plus hideSold=1 to only ever show
  // items actually available to buy.
  var jaUrlParams = new URLSearchParams(window.location.search);
  var typeParam = jaUrlParams.get('type');
  var openParam = jaUrlParams.get('open');
  var jaQueryParam = jaUrlParams.get('q');
  var jaPriceMinParam = jaUrlParams.get('priceMin');
  var jaPriceMaxParam = jaUrlParams.get('priceMax');
  var jaSortParam = jaUrlParams.get('sort');
  var jaHideSoldParam = jaUrlParams.get('hideSold');
  if (typeParam) {
    var matchingChip = chipRow.querySelector('.filter-btn[data-value="' + typeParam.replace(/"/g, '') + '"]');
    if (matchingChip) {
      chipRow.querySelectorAll('.filter-btn').forEach(function (b) { b.classList.remove('active'); });
      matchingChip.classList.add('active');
      state.type = typeParam;
      if (jaSidebar) jaSidebar.classList.remove('collapsed');
    }
  }

  if (jaQueryParam && searchInput) {
    state.query = jaQueryParam;
    searchInput.value = jaQueryParam;
  }

  if (jaHideSoldParam === '1') {
    state.hideSold = true;
    if (hideSoldToggle) hideSoldToggle.checked = true;
    if (hideSoldMobileBtn) hideSoldMobileBtn.classList.add('checked');
  }

  // Recompute against whatever type/search/hide-sold filter the URL
  // just applied, before any explicit price param (next) overrides it.
  recomputePriceBounds();

  if (priceMinInput && priceMaxInput && jaPriceMinParam !== null && jaPriceMaxParam !== null) {
    var jaPMinFromUrl = Number(jaPriceMinParam);
    var jaPMaxFromUrl = Number(jaPriceMaxParam);
    if (!isNaN(jaPMinFromUrl) && !isNaN(jaPMaxFromUrl)) {
      priceMinInput.value = jaPMinFromUrl;
      priceMaxInput.value = jaPMaxFromUrl;
      state.priceMin = jaPMinFromUrl;
      state.priceMax = jaPMaxFromUrl;
      updatePriceUI();
    }
  }

  if (jaSortParam && sortSelect && ['default', 'price-asc', 'price-desc', 'newest'].indexOf(jaSortParam) !== -1) {
    state.sort = jaSortParam;
    sortSelect.value = jaSortParam;
  }

  if (jaSidebar && (state.type !== 'all' || jaQueryParam || state.hideSold)) {
    jaSidebar.classList.remove('collapsed');
  }

  render();
  buildLightbox();

  // See the matching comment in initCollectionsPage — re-renders once
  // the real sold-out visibility window loads, instead of being stuck
  // on the 60-day default until the next reload.
  document.addEventListener('site-settings-ready', render);

  if (openParam) {
    var openProduct = (window.PRODUCTS || []).find(function (p) { return p.id === openParam; });
    if (openProduct) window.openLightbox(openProduct);
  }
}

/* ---------- Collections sidebar ad rotator ----------
   Rotates up to 3 admin-managed media items (assets/ads/) inside the
   filter sidebar. Images hold for 6 seconds; videos play through to the
   end before advancing; the sequence loops continuously. Desktop only —
   the slot is hidden on mobile and media is never loaded there. */
function initSidebarAdRotator() {
  var slot = document.getElementById('sidebar-ad-slot');
  if (!slot) return;
  if (!window.matchMedia('(min-width: 881px)').matches) return;

  var IMAGE_SECONDS = 6;
  var VIDEO_EXT = /\.(mp4|webm|mov|m4v)$/i;

  fetch('assets/ads/collections-ads.json?t=' + Date.now())
    .then(function (res) { return res.json(); })
    .then(function (list) {
      var items = (Array.isArray(list) ? list : [])
        .map(function (x) { return (x && x.file ? String(x.file) : '').trim(); })
        .filter(Boolean)
        .slice(0, 3);
      if (!items.length) return; // nothing configured — slot stays hidden

      slot.style.display = 'block';
      var idx = -1;
      var timer = null;

      function next() {
        if (timer) { clearTimeout(timer); timer = null; }
        idx = (idx + 1) % items.length;
        var file = items[idx];
        slot.innerHTML = '';
        if (VIDEO_EXT.test(file)) {
          var v = document.createElement('video');
          v.src = 'assets/ads/' + file;
          v.muted = true;
          v.playsInline = true;
          v.autoplay = true;
          v.preload = 'auto';
          v.addEventListener('ended', next);
          v.addEventListener('error', next); // bad file: skip on
          slot.appendChild(v);
          var p = v.play();
          if (p && p.catch) p.catch(function () { timer = setTimeout(next, IMAGE_SECONDS * 1000); });
        } else {
          var img = document.createElement('img');
          img.src = 'assets/ads/' + file;
          img.alt = '';
          img.addEventListener('error', next);
          slot.appendChild(img);
          timer = setTimeout(next, IMAGE_SECONDS * 1000);
        }
      }
      next();
    })
    .catch(function () { /* no ads file — slot stays hidden */ });
}

/* ---------- Book Appointment popup ----------
   The header's "Book Appointment" button opens this popup on every page
   (falling back to contact.html if JS is unavailable). It mirrors the
   contact enquiry form and posts to the SAME Netlify form ("contact"),
   but with the subject "Appointment Request by <name>". */
function initAppointmentPopup(wireNetlifyForm) {
  var ctas = document.querySelectorAll('.nav-cta, .open-appointment');
  if (!ctas.length) return;

  var overlay = null;

  function buildPopup() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.className = 'appt-overlay';
    overlay.innerHTML =
      '<div class="appt-modal" role="dialog" aria-modal="true" aria-label="Book a private viewing">' +
        '<button type="button" class="appt-close" aria-label="Close">&times;</button>' +
        '<h2>Book a private viewing</h2>' +
        '<form class="contact-form" name="appointment" method="POST" data-netlify="true" data-subject-prefix="Appointment Request by">' +
          '<input type="hidden" name="form-name" value="appointment">' +
          '<input type="hidden" name="subject" value="">' +
          '<p style="display:none;"><label>Leave this field blank: <input name="bot-field"></label></p>' +
          '<div class="field"><label for="appt-name">Full name</label><input type="text" id="appt-name" name="name" required></div>' +
          '<div class="field"><label for="appt-phone-number">Phone / WhatsApp</label>' +
            '<div class="appt-phone-row">' +
              '<select id="appt-phone-code" name="phone_country_code">' +
                PHONE_COUNTRY_CODES.map(function (c, i) {
                  return '<option value="' + c.code + '"' + (i === 0 ? ' selected' : '') + '>' + c.label + '</option>';
                }).join('') +
              '</select>' +
              '<input type="tel" id="appt-phone-number" name="phone_number" placeholder="50 123 4567" required>' +
            '</div>' +
            '<span class="appt-phone-hint" id="appt-phone-hint"></span>' +
          '</div>' +
          '<div class="field"><label for="appt-email">Email</label><input type="email" id="appt-email" name="email" required></div>' +
          '<div class="field"><label for="appt-occasion">Occasion</label>' +
            '<select id="appt-occasion" name="occasion">' +
              '<option>Bridal / Wedding</option>' +
              '<option>Festival / Function</option>' +
              '<option>Everyday Soft Silk</option>' +
              '<option>Gifting / Corporate</option>' +
              '<option>Not sure yet</option>' +
            '</select></div>' +
          '<div class="field"><label for="appt-message">Tell us what you\'re looking for</label>' +
            '<textarea id="appt-message" name="message" placeholder="Saree ID (if any), colours, date needed by..."></textarea></div>' +
          '<button type="submit" class="btn btn-primary" style="align-self:flex-start;">Request Appointment</button>' +
          '<p class="form-status form-note"></p>' +
        '</form>' +
      '</div>';
    document.body.appendChild(overlay);

    overlay.querySelector('.appt-close').addEventListener('click', closePopup);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closePopup(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && overlay.classList.contains('is-open')) closePopup();
    });

    var form = overlay.querySelector('form');
    var codeSelect = form.querySelector('#appt-phone-code');
    var numberInput = form.querySelector('#appt-phone-number');
    var phoneRow = form.querySelector('.appt-phone-row');
    var phoneHint = form.querySelector('#appt-phone-hint');
    var submitBtn = form.querySelector('button[type="submit"]');

    function validatePhone() {
      var codeEntry = PHONE_COUNTRY_CODES.find(function (c) { return c.code === codeSelect.value; });
      var digits = numberInput.value.replace(/[^\d]/g, '');
      var startsWithZero = digits.charAt(0) === '0';

      if (codeEntry && codeEntry.leadingZero && startsWithZero) {
        phoneRow.classList.add('has-error');
        phoneHint.textContent = 'Don\u2019t include the leading 0 \u2014 with +' + codeEntry.code + ' already selected, just enter e.g. "50 123 4567".';
        phoneHint.classList.add('is-error');
        submitBtn.disabled = true;
        return null;
      }
      phoneRow.classList.remove('has-error');
      phoneHint.textContent = digits ? ('Full number: +' + codeSelect.value + ' ' + digits) : '';
      phoneHint.classList.remove('is-error');
      submitBtn.disabled = false;
      return codeSelect.value + digits;
    }
    codeSelect.addEventListener('change', validatePhone);
    numberInput.addEventListener('input', validatePhone);
    validatePhone();

    wireNetlifyForm(form);
  }

  function openPopup() {
    buildPopup();
    overlay.classList.add('is-open');
    updateBodyScrollLock();
  }
  function closePopup() {
    if (!overlay) return;
    overlay.classList.remove('is-open');
    updateBodyScrollLock();
  }

  ctas.forEach(function (cta) {
    cta.addEventListener('click', function (e) {
      e.preventDefault();
      openPopup();
    });
  });
}

/* ---------- Cart interest indicator (shown in the saree detail popup) ---------- */
function loadInterestBadge(productId, targetEl) {
  if (!targetEl) return;
  fetch('/.netlify/functions/get-cart-interest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ productIds: [productId] })
  })
    .then(function (res) { return res.json(); })
    .then(function (counts) {
      var n = counts[productId];
      if (!n) { targetEl.style.display = 'none'; return; }
      targetEl.style.display = 'block';
      targetEl.textContent = '🛍 ' + n + ' ' + (n === 1 ? 'person has' : 'people have') + ' this in their cart';
      targetEl.title = n + ' ' + (n === 1 ? 'person' : 'people') + ' added this in the last hour';
    })
    .catch(function () { /* silently skip if this fails */ });
}

/* ---------- Lightbox: swipeable image gallery per saree ---------- */
// Small toast used for "Link copied" confirmation — built once and
// reused, rather than creating a new element every time someone shares.
function showToast(message) {
  var toast = document.getElementById('pavnika-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'pavnika-toast';
    toast.className = 'pavnika-toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.remove('is-visible');
  void toast.offsetWidth; // force reflow so the animation restarts if triggered again quickly
  toast.classList.add('is-visible');
  clearTimeout(toast._hideTimer);
  toast._hideTimer = setTimeout(function () { toast.classList.remove('is-visible'); }, 2200);
}

function copyToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(function () { copyToClipboardFallback(text); });
  } else {
    copyToClipboardFallback(text);
  }
}

// Fallback for older browsers or non-secure contexts where the modern
// Clipboard API isn't available.
function copyToClipboardFallback(text) {
  var textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try { document.execCommand('copy'); } catch (e) { /* nothing more we can do */ }
  document.body.removeChild(textarea);
}

// Wires up one share button + its menu (desktop and mobile each have
// their own instance, same pattern as the wishlist heart/pill). Called
// fresh each time the popup opens for a given product.
function initShareButton(btnId, menuId, product) {
  var btn = document.getElementById(btnId);
  var menu = document.getElementById(menuId);
  if (!btn || !menu) return;

  var isSareeProduct = (product.department || 'saree') === 'saree';
  var sharePage = isSareeProduct ? 'collections.html' : 'jewellery-accessories.html';
  var shareUrl = 'https://pavnika.ae/' + sharePage + '?open=' + encodeURIComponent(product.id);
  var name = itemDisplayName(product);
  var message =
    'I thought you might like this ' + (isSareeProduct ? 'saree' : 'piece') + '!\n' +
    name + ' \u2014 ' + product.id + '\n' +
    'Take a look here:\n' + shareUrl + '\n' +
    'Pavnika by Saranya \u2014 Elegance that Defines You.';

  btn.onclick = function (e) {
    e.stopPropagation();
    document.querySelectorAll('.lightbox-share-menu.is-open').forEach(function (m) {
      if (m !== menu) m.classList.remove('is-open');
    });
    var willOpen = !menu.classList.contains('is-open');
    menu.classList.toggle('is-open');
    if (willOpen) {
      var rect = btn.getBoundingClientRect();
      var isMobileWidth = window.innerWidth < 900;
      menu.style.position = 'fixed';
      menu.style.top = (rect.bottom + (isMobileWidth ? 50 : 8)) + 'px';
      menu.style.left = rect.left + 'px';
      menu.style.right = 'auto';
      // Now that it's positioned and rendered, check its actual width --
      // if left-aligning it against the button would push it past the
      // right edge of the screen (the mobile share button sits in the
      // top-right corner, so this is the common case there), flip to
      // right-aligning against the button instead, extending leftward.
      var menuRect = menu.getBoundingClientRect();
      if (menuRect.right > window.innerWidth) {
        menu.style.left = 'auto';
        menu.style.right = (window.innerWidth - rect.right) + 'px';
      }
    }
  };

  menu.querySelectorAll('.lightbox-share-menu-item').forEach(function (item) {
    item.onclick = function (e) {
      e.stopPropagation();
      var action = item.getAttribute('data-action');
      if (action === 'whatsapp') {
        window.open('https://wa.me/?text=' + encodeURIComponent(message), '_blank', 'noopener');
      } else if (action === 'copy') {
        copyToClipboard(shareUrl);
        showToast('Link copied');
      }
      menu.classList.remove('is-open');
    };
  });
}

document.addEventListener('click', function (e) {
  if (!e.target.closest('.lightbox-share-wrap')) {
    document.querySelectorAll('.lightbox-share-menu.is-open').forEach(function (m) { m.classList.remove('is-open'); });
  }
});

function buildLightbox() {
  // Product page (/p/ID): the server already put a ready-made popup
  // body on the page (.lightbox-page). Adopt it instead of building a
  // second one, and wire it exactly like the normal popup.
  var pagePre = document.querySelector('.lightbox-overlay.lightbox-page');
  var pageMode = !!pagePre;
  if (pageMode && pagePre.getAttribute('data-wired')) return;
  if (!pageMode && document.querySelector('.lightbox-overlay')) return;
  if (pageMode) pagePre.setAttribute('data-wired', '1');

  // Tracks whether THIS lightbox session has pushed a history entry.
  // Only true while a lightbox is genuinely open — lets closeLightbox()
  // and the popstate listener below coordinate without either of them
  // guessing at browser history state.
  var lightboxHistoryActive = false;

  var overlay = pageMode ? pagePre : document.createElement('div');
  if (!pageMode) overlay.className = 'lightbox-overlay';
  if (!pageMode) overlay.innerHTML =
    '<div class="lightbox-body">' +
      '<button type="button" class="lightbox-close-x" id="lightbox-close" aria-label="Close">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>' +
      '</button>' +
      '<button type="button" class="lightbox-close-mobile" id="lightbox-close-mobile" aria-label="Close">&larr; Back</button>' +
      '<span class="lightbox-share-wrap lightbox-share-wrap-mobile">' +
        '<button type="button" class="lightbox-share-btn lightbox-share-btn-mobile" id="lightbox-share-btn-mobile" aria-label="Share this saree">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>' +
        '</button>' +
        '<div class="lightbox-share-menu" id="lightbox-share-menu-mobile">' +
          '<span class="lightbox-share-menu-item wa" data-action="whatsapp">' +
            '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.46 1.32 4.96L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91C21.96 6.45 17.5 2 12.04 2zm5.8 14.06c-.24.68-1.4 1.3-1.93 1.38-.5.08-1.12.11-1.81-.11a16.6 16.6 0 0 1-1.63-.6c-2.87-1.24-4.74-4.12-4.88-4.31-.14-.19-1.17-1.55-1.17-2.96s.73-2.1.99-2.39c.26-.28.56-.35.75-.35h.53c.17 0 .4-.06.62.48.24.58.81 2 .88 2.14.07.14.11.31.02.5-.09.19-.14.31-.28.48-.14.17-.29.37-.42.5-.14.14-.28.29-.12.57.16.28.71 1.17 1.52 1.9 1.05.94 1.93 1.23 2.21 1.37.28.14.44.12.61-.07.17-.19.71-.83.9-1.11.19-.28.38-.24.63-.14.26.09 1.65.78 1.94.92.28.14.47.21.54.33.07.12.07.68-.17 1.36z"/></svg>' +
            'Share via WhatsApp' +
          '</span>' +
          '<span class="lightbox-share-menu-item copy" data-action="copy">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
            'Copy Link' +
          '</span>' +
        '</div>' +
      '</span>' +
      '<div class="lightbox-main-grid">' +
        '<div class="lightbox-thumb-rail" id="lightbox-thumb-rail">' +
          '<button type="button" class="thumb-nav up" id="lightbox-thumb-up" aria-label="Previous image">&#9650;</button>' +
          '<div class="thumb-rail-track" id="lightbox-thumb-track"></div>' +
          '<button type="button" class="thumb-nav down" id="lightbox-thumb-down" aria-label="Next image">&#9660;</button>' +
        '</div>' +
        '<div class="lightbox-stage-wrap">' +
          '<div class="lightbox-stage" id="lightbox-stage">' +
            '<span class="zoom-hint" id="lightbox-zoom-hint">Click to zoom</span>' +
          '</div>' +
        '</div>' +
        '<div class="lightbox-side">' +
          '<div class="lightbox-details">' +
            '<span class="p-title" id="lightbox-design"></span>' +
            '<span class="p-code" id="lightbox-code"></span>' +
          '<div class="lightbox-price-line">' +
            '<span class="lightbox-price-was" id="lightbox-price-was" style="display:none;"></span>' +
            '<p class="lightbox-price" id="lightbox-price"></p>' +
          '</div>' +
            '<span class="p-subtitle" id="lightbox-meta"></span>' +
          '</div>' +
          '<div class="lightbox-tags" id="lightbox-tags"></div>' +
          '<p class="lightbox-description" id="lightbox-description"></p>' +
          '<div class="lightbox-price-row">' +
            '<button type="button" class="lightbox-wishlist-pill" id="lightbox-wishlist-pill" aria-label="Add to wishlist">' +
              '<span class="lightbox-wishlist-pill-icon">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.42 4.58a5.4 5.4 0 0 0-7.65 0l-.77.78-.77-.78a5.4 5.4 0 0 0-7.65 0 5.4 5.4 0 0 0 0 7.65l8.42 8.42 8.42-8.42a5.4 5.4 0 0 0 0-7.65z"/></svg>' +
              '</span>' +
              '<span class="lightbox-wishlist-pill-label" id="lightbox-wishlist-pill-label">Add to Wishlist</span>' +
            '</button>' +
          '</div>' +
          '<div class="lightbox-size-picker" id="lightbox-size-picker" style="display:none;"></div>' +
          '<div class="lightbox-qty-picker" id="lightbox-qty-picker" style="display:none;">' +
            '<span class="qty-picker-label">Quantity</span>' +
            '<div class="qty-stepper">' +
              '<button type="button" class="qty-step-btn" id="lightbox-qty-minus" aria-label="Decrease quantity">&minus;</button>' +
              '<span class="qty-step-value" id="lightbox-qty-value">1</span>' +
              '<button type="button" class="qty-step-btn" id="lightbox-qty-plus" aria-label="Increase quantity">+</button>' +
            '</div>' +
            '<span class="qty-picker-unit" id="lightbox-qty-unit"></span>' +
          '</div>' +
          '<div class="lightbox-action-row">' +
            '<span class="lightbox-heart-wrap">' +
              '<span class="lightbox-heart-tooltip" id="lightbox-heart-tooltip">Add to Wishlist</span>' +
              '<button type="button" class="lightbox-wishlist-heart" id="lightbox-wishlist-heart" aria-label="Add to wishlist">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.42 4.58a5.4 5.4 0 0 0-7.65 0l-.77.78-.77-.78a5.4 5.4 0 0 0-7.65 0 5.4 5.4 0 0 0 0 7.65l8.42 8.42 8.42-8.42a5.4 5.4 0 0 0 0-7.65z"/></svg>' +
              '</button>' +
            '</span>' +
          '<div class="lightbox-cart-actions" id="lightbox-cart-actions">' +
            '<button type="button" class="btn-add-cart" id="lightbox-add-cart">Add to Cart</button>' +
            '<button type="button" class="btn-buy-now" id="lightbox-buy-now">Buy Now</button>' +
          '</div>' +
            '<span class="lightbox-share-wrap lightbox-share-wrap-desktop">' +
              '<button type="button" class="lightbox-share-btn lightbox-share-btn-desktop" id="lightbox-share-btn-desktop" aria-label="Share this saree">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>' +
              '</button>' +
              '<div class="lightbox-share-menu" id="lightbox-share-menu-desktop">' +
                '<span class="lightbox-share-menu-item wa" data-action="whatsapp">' +
                  '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.46 1.32 4.96L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91C21.96 6.45 17.5 2 12.04 2zm5.8 14.06c-.24.68-1.4 1.3-1.93 1.38-.5.08-1.12.11-1.81-.11a16.6 16.6 0 0 1-1.63-.6c-2.87-1.24-4.74-4.12-4.88-4.31-.14-.19-1.17-1.55-1.17-2.96s.73-2.1.99-2.39c.26-.28.56-.35.75-.35h.53c.17 0 .4-.06.62.48.24.58.81 2 .88 2.14.07.14.11.31.02.5-.09.19-.14.31-.28.48-.14.17-.29.37-.42.5-.14.14-.28.29-.12.57.16.28.71 1.17 1.52 1.9 1.05.94 1.93 1.23 2.21 1.37.28.14.44.12.61-.07.17-.19.71-.83.9-1.11.19-.28.38-.24.63-.14.26.09 1.65.78 1.94.92.28.14.47.21.54.33.07.12.07.68-.17 1.36z"/></svg>' +
                  'Share via WhatsApp' +
                '</span>' +
                '<span class="lightbox-share-menu-item copy" data-action="copy">' +
                  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
                  'Copy Link' +
                '</span>' +
              '</div>' +
            '</span>' +
          '</div>' +
          '<div class="lightbox-trust-block">' +
            '<span class="trust-payment-label">Secure payment</span>' +
            '<div class="trust-payment-badges">' +
              '<span class="pay-badge pay-visa">VISA</span>' +
              '<span class="pay-badge pay-apple"><svg width="11" height="11" viewBox="0 0 384 512" aria-hidden="true"><path fill="#fff" d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141 0 184.8 0 273.5c0 26.2 4.8 53.3 14.4 81.2 12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-57.7-90-57.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/></svg>Pay</span>' +
              '<span class="pay-badge pay-google"><svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.47c-.28 1.5-1.13 2.77-2.4 3.62v3h3.88c2.27-2.09 3.57-5.17 3.57-8.81z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.92l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.94H1.28v3.1C3.26 21.3 7.3 24 12 24z"/><path fill="#FBBC05" d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.8.14-1.57.38-2.29v-3.1H1.28A11.98 11.98 0 0 0 0 12c0 1.93.46 3.76 1.28 5.39z"/><path fill="#EA4335" d="M12 4.77c1.77 0 3.35.61 4.6 1.8l3.44-3.44C17.94 1.19 15.24 0 12 0 7.3 0 3.26 2.7 1.28 6.61l4.01 3.1C6.23 6.88 8.88 4.77 12 4.77z"/></svg>Pay</span>' +
              '<span class="pay-badge pay-tabby">tabby</span>' +
              '<span class="pay-badge pay-tamara">tamara</span>' +
            '</div>' +
            '<div class="trust-delivery-row">' +
              '<svg class="truck-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#B68A69" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1" y="6" width="14" height="11"/><path d="M15 10h4l4 4v3h-8z"/><circle cx="6" cy="19.5" r="1.8"/><circle cx="17.5" cy="19.5" r="1.8"/></svg>' +
              '<span>Free UAE delivery over AED 150 &middot; Within 3 days</span>' +
            '</div>' +
          '</div>' +
          '<p class="interest-badge" id="lightbox-interest" style="display:none;"></p>' +
          '<div class="related-sarees-block" id="related-sarees-block" style="display:none;">' +
            '<div class="related-sarees-head"><p class="related-sarees-title">You May Also Like</p>' +
              '<span class="rs-ctl" id="rs-ctl"><span class="rs-count" id="rs-count"></span>' +
                '<button type="button" class="rs-arrow" id="rs-prev" aria-label="Previous items"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>' +
                '<button type="button" class="rs-arrow" id="rs-next" aria-label="Next items"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>' +
              '</span></div>' +
            '<div class="related-sarees-scroll" id="related-sarees-scroll"></div>' +
          '</div>' +
          '<div class="care-accordion">' +
            '<button type="button" class="care-accordion-toggle" id="care-accordion-toggle" aria-expanded="false">' +
              '<span id="care-accordion-title">Saree Care &amp; Storage</span>' +
              '<span class="care-accordion-icon" aria-hidden="true">+</span>' +
            '</button>' +
            '<div class="care-accordion-panel" id="care-accordion-panel" hidden>' +
              '<ul id="care-accordion-list">' +
                '<li>Dry clean recommended for the first few washes, especially for zari borders and heavily woven pallus.</li>' +
                '<li>If hand-washing later, use a mild, pH-neutral detergent in cool water, and wash the saree alone the first two or three times to check for colour bleeding.</li>' +
                '<li>Dry flat or on a padded hanger in the shade — direct sunlight can fade silk and dull the zari over time.</li>' +
                '<li>Iron on a low, silk-safe setting, ideally with a thin cotton cloth between the iron and the fabric, and avoid pressing directly over zari work.</li>' +
                '<li>Store folded in a breathable cotton or muslin cloth rather than plastic, and refold along different lines every few months to prevent permanent crease lines.</li>' +
                '<li>Keep away from direct moisture and humidity; a few neem leaves or silica packets in storage help deter pests without staining the fabric.</li>' +
              '</ul>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  if (!pageMode) document.body.appendChild(overlay);

  var stage = document.getElementById('lightbox-stage');
  var thumbTrack = document.getElementById('lightbox-thumb-track');
  var thumbRail = document.getElementById('lightbox-thumb-rail');
  var state = { images: [], index: 0 };

  function syncThumbs() {
    thumbTrack.querySelectorAll('.thumb-item').forEach(function (t, i) { t.classList.toggle('is-active', i === state.index); });
    var activeThumb = thumbTrack.querySelector('.thumb-item.is-active');
    if (activeThumb) activeThumb.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function renderStage() {
    stage.classList.remove('is-zoomed');
    zoomEnabled = false;
    stage.querySelectorAll('img').forEach(function (img) { img.remove(); });
    state.images.forEach(function (src, i) {
      var img = document.createElement('img');
      img.src = src;
      img.alt = 'Saree view ' + (i + 1);
      img.className = i === state.index ? 'is-active' : (i < state.index ? 'pos-left' : 'pos-right');
      stage.appendChild(img);
    });

    thumbTrack.innerHTML = state.images.map(function (src, i) {
      return '<button type="button" class="thumb-item' + (i === state.index ? ' is-active' : '') +
        '" data-index="' + i + '"><img src="' + src + '" alt="View ' + (i + 1) + ' thumbnail"></button>';
    }).join('');

    var multi = state.images.length > 1;
    thumbRail.style.display = multi ? 'flex' : 'none';
    syncThumbs();
  }

  // Slides the photos sideways: the new one enters from the direction
  // of travel while the current one leaves the opposite way.
  function slideTo(newIdx, dir) {
    var imgs = stage.querySelectorAll('img');
    if (!imgs.length || newIdx === state.index || !imgs[newIdx] || imgs.length !== state.images.length) { state.index = newIdx; renderStage(); return; }
    stage.classList.remove('is-zoomed');
    zoomEnabled = false;
    var inc = imgs[newIdx], out = imgs[state.index];
    inc.style.transition = 'none';
    inc.className = dir > 0 ? 'pos-right' : 'pos-left';
    void inc.offsetWidth;
    inc.style.transition = '';
    state.index = newIdx;
    imgs.forEach(function (im, i) {
      im.style.transformOrigin = '';
      if (im === inc) im.className = 'is-active';
      else if (im === out) im.className = dir > 0 ? 'pos-left' : 'pos-right';
      else { im.style.transition = 'none'; im.className = i < newIdx ? 'pos-left' : 'pos-right'; }
    });
    void stage.offsetWidth;
    imgs.forEach(function (im) { if (im !== inc && im !== out) im.style.transition = ''; });
    syncThumbs();
  }

  function goTo(delta) {
    if (!state.images.length) return;
    slideTo((state.index + delta + state.images.length) % state.images.length, delta);
  }

  function goToIndex(i) {
    if (i < 0 || i >= state.images.length) return;
    slideTo(i, i > state.index ? 1 : -1);
  }

  // Builds a short set of highlight tags from whatever fields this saree
  // actually has. Works for any product, present or future — fields that
  // are missing/empty are simply skipped, nothing hardcoded per-saree.
  function buildTags(p) {
    var tags = [];
    if ((p.department || 'saree') !== 'saree') {
      if (p.department === 'jewellery') { tags.push('Fashion Jewellery'); if (p.colour) tags.push(p.colour); }
      // Accessory's type (e.g. "Artificial Flowers") -- scoped to that
      // department specifically, since Jewellery already has its own
      // p.type ("Earrings" etc.) that isn't meant to show as an extra
      // tag here on top of "Fashion Jewellery" + colour above.
      if (p.department === 'accessory' && p.type) tags.push(p.type);
      return tags;
    }
    if (p.series) tags.push(seriesTitleCase(p.series) + ' Series');
    if (p.category) tags.push(p.category);
    if (p.type) tags.push(p.type);
    if (p.pattern) tags.push(p.pattern);
    return tags;
  }

  // Builds a one-sentence description from the product's own fields.
  // New sarees automatically get a sensible sentence with no extra work.
  function buildDescription(p) {
    if ((p.department || 'saree') !== 'saree') {
      if (p.department === 'jewellery') {
        var jBits = ['Fashion jewellery — ' + p.type.toLowerCase()];
        if (p.colour) jBits.push('in ' + p.colour.toLowerCase());
        if (p.note) jBits.push(p.note);
        return jBits.join(', ') + '.';
      }
      var aBits = [p.type || 'Accessory'];
      if (p.note) aBits.push(p.note);
      return aBits.join(' — ') + '.';
    }
    var bits = [];
    var opening = 'A';
    if (p.design) opening += ' ' + p.design + ' design';
    if (p.type) opening += ' ' + p.type;
    else opening += ' saree';
    bits.push(opening.trim());
    if (p.sareeType) bits.push('in ' + p.sareeType);
    if (p.pattern) bits.push('featuring a ' + p.pattern);
    var sentence = bits.join(', ');
    if (p.series) sentence += ' — part of our ' + seriesTitleCase(p.series) + ' series';
    return sentence + '.';
  }

  function getRelatedProducts(product) {
  var sameDept = function (p) { return (p.department || 'saree') === (product.department || 'saree'); };
  var all = (window.PRODUCTS || []).filter(function (p) { return p.id !== product.id && !isEffectivelySold(p) && sameDept(p); });

  var sameSeries = all.filter(function (p) { return p.series === product.series && product.series; });
  if (sameSeries.length >= 4) return sameSeries.slice(0, 6);

  // Not enough in the same series — fill the rest with items in a
  // similar price range, closest price first, without duplicating
  // anything already picked from the same series. Still confined to
  // the same department as above — a saree should never end up
  // "related" to a piece of jewellery just because the prices happen
  // to be close, and vice versa.
  var pickedIds = sameSeries.map(function (p) { return p.id; });
  var remaining = all.filter(function (p) { return pickedIds.indexOf(p.id) === -1; })
    .sort(function (a, b) { return Math.abs(effectivePrice(a) - effectivePrice(product)) - Math.abs(effectivePrice(b) - effectivePrice(product)); });

  return sameSeries.concat(remaining).slice(0, 6);
}

window.openLightbox = function (product, sizeAlreadyConfirmed) {
    // On a product page, opening a DIFFERENT product (related items,
    // size chips, search, wishlist...) goes to that product's own page.
    if (pageMode && product.id !== overlay.getAttribute('data-product-id')) {
      window.location.href = '/p/' + encodeURIComponent(product.id);
      return;
    }
    state.images = (product.images && product.images.length) ? product.images : [product.image];
    state.index = 0;
    var lightboxSideEl = document.querySelector('.lightbox-side');
    if (lightboxSideEl) lightboxSideEl.scrollTop = 0;
    overlay.scrollTop = 0;
    var isSaree = (product.department || 'saree') === 'saree';
    overlay.classList.add('lightbox-theme-light');
    overlay.classList.toggle('lightbox-saree-colors', isSaree);
    document.getElementById('lightbox-design').textContent = isSaree
      ? ((product.material || product.design) || '')
      : (product.department === 'jewellery' ? product.type : (product.type || 'Accessory'));
    document.getElementById('lightbox-code').textContent = 'Code: ' + (product.baseId || product.id);
    var isOutOfStock = isEffectivelySold(product);
    document.getElementById('lightbox-meta').textContent = isSaree
      ? ((product.design || '') + (product.sareeType ? ' · ' + product.sareeType : '') + (isOutOfStock ? ' · Sold Out' : ''))
      : ((product.department === 'jewellery' ? (product.colour || '') : (product.note || '')) + (isOutOfStock ? ' · Sold Out' : ''));

    fetch('/.netlify/functions/log-view', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: product.id })
    }).catch(function () { /* view logging is best-effort, never blocks the popup */ });

    var tags = buildTags(product);
    document.getElementById('lightbox-tags').innerHTML = tags.map(function (t) {
      return '<span>' + t + '</span>';
    }).join('');

    document.getElementById('lightbox-description').textContent = buildDescription(product);
    var lbWasEl = document.getElementById('lightbox-price-was');

    // Stage 3 of the quantity feature: a stepper to pick how many units
    // to add, shown only when this product tracks quantity AND there's
    // genuinely more than one unit the customer could pick right now.
    // At quantity 1 (or no quantity field at all -- every saree/piece
    // today) this behaves exactly as it always has: implicit qty 1, no
    // stepper, price shown is just the unit price.
    var hasQty = product.quantity !== null && product.quantity !== undefined && !isNaN(Number(product.quantity));
    var stockQty = hasQty ? Number(product.quantity) : null;
    // The number shown to the customer is always the real stock figure
    // -- this only limits what THIS customer can personally add on top
    // of what they already have of it sitting in their own cart (the
    // agreed "cheap middle-ground"; the real stock number itself is
    // never reduced by anyone's cart contents).
    var alreadyInOwnCart = cartGetQty(product.id);
    var availableToAdd = hasQty ? Math.max(0, stockQty - alreadyInOwnCart) : 0;
    var maxPerOrder = (hasQty && product.maxPerOrder) ? Number(product.maxPerOrder) : null;
    var qtyCap = hasQty ? Math.max(1, maxPerOrder ? Math.min(availableToAdd, maxPerOrder) : availableToAdd) : 1;
    var showQtyStepper = hasQty && stockQty > 1 && qtyCap > 1;
    var selectedQty = 1;

    var qtyPickerEl = document.getElementById('lightbox-qty-picker');
    var qtyValueEl = document.getElementById('lightbox-qty-value');
    var qtyUnitEl = document.getElementById('lightbox-qty-unit');
    var qtyMinusBtn = document.getElementById('lightbox-qty-minus');
    var qtyPlusBtn = document.getElementById('lightbox-qty-plus');
    qtyPickerEl.style.display = 'none'; // renderCartActions() below turns it back on when appropriate

    function renderLightboxPrice() {
      var unitPrice = effectivePrice(product);
      var onSale = unitPrice < Number(product.price);
      document.getElementById('lightbox-price').textContent = 'AED ' + formatAED(unitPrice * selectedQty);
      if (onSale) {
        lbWasEl.textContent = 'AED ' + formatAED(Number(product.price) * selectedQty);
        lbWasEl.style.display = 'inline';
      } else {
        lbWasEl.style.display = 'none';
      }
    }

    function renderQtyStepper() {
      qtyValueEl.textContent = selectedQty;
      qtyMinusBtn.disabled = selectedQty <= 1;
      qtyPlusBtn.disabled = selectedQty >= qtyCap;
    }

    if (showQtyStepper) {
      qtyUnitEl.textContent = product.qtyUnit || '';
      renderQtyStepper();
    }
    renderLightboxPrice();

    qtyMinusBtn.onclick = function () {
      if (selectedQty > 1) { selectedQty--; renderQtyStepper(); renderLightboxPrice(); }
    };
    qtyPlusBtn.onclick = function () {
      if (selectedQty < qtyCap) { selectedQty++; renderQtyStepper(); renderLightboxPrice(); }
    };

    // Bangles & Bracelets: several sizes of one design, each its own
    // one-of-a-kind piece (see jewelleryGroupSiblings). Opening any one
    // of them shows that size pre-selected; picking a different chip
    // just reopens the lightbox for that sibling — the same recursive
    // pattern "You May Also Like" already uses below — so price,
    // sold-state, and everything else on screen updates correctly for
    // whichever size is now being looked at.
    var sizePickerEl = document.getElementById('lightbox-size-picker');
    var siblings = jewelleryGroupSiblings(product);
    // Only bangles carry a .size value (see admin.js's bangle-only
    // "size" field) — everything else (sarees, earrings, accessories)
    // has no size concept at all and keeps the picker hidden, exactly
    // as before. A bangle always shows the picker now, even when it's
    // currently the only unsold size in its family, so size is visibly
    // part of every bangle purchase rather than silently implied.
    var isSizedItem = !!product.size || siblings.length > 1;
    // The size chip row always shows one chip highlighted as "active"
    // (the exact product this lightbox opened for), so that's already a
    // real, concrete size — not a placeholder — and Add to Cart/Buy Now
    // should accept it right away without an extra confirmation click
    // that the visible highlight doesn't hint is needed.
    var sizeConfirmed = true;
    if (isSizedItem) {
      var pickerLabel = siblings.length > 1 ? 'Select size' : 'Size';
      sizePickerEl.innerHTML = '<span class="size-picker-label">' + pickerLabel + '</span><div class="size-chip-row">' +
        siblings.map(function (s) {
          var cls = 'filter-btn' + (s.id === product.id ? ' active' : '') + (s.sold ? ' is-unavailable' : '') + (siblings.length <= 1 ? ' size-chip-fixed' : '');
          return '<span class="' + cls + '" data-id="' + s.id + '">' + (s.size || s.id) + (s.sold ? ' (sold)' : '') + '</span>';
        }).join('') + '</div>';
      sizePickerEl.style.display = 'block';
      sizePickerEl.classList.remove('size-picker-error');
      if (siblings.length > 1) {
        // Includes the active chip (unlike before) — clicking the size
        // that's already showing is itself a valid way to confirm it,
        // not just switching to a different one.
        sizePickerEl.querySelectorAll('.filter-btn:not(.is-unavailable)').forEach(function (chip) {
          chip.addEventListener('click', function () {
            sizeConfirmed = true;
            sizePickerEl.classList.remove('size-picker-error');
            var labelEl = sizePickerEl.querySelector('.size-picker-label');
            if (labelEl) labelEl.textContent = 'Select size';
            if (chip.classList.contains('active')) return;
            var sibling = siblings.find(function (s) { return s.id === chip.getAttribute('data-id'); });
            if (sibling) window.openLightbox(sibling, true);
          });
        });
      }
    } else {
      sizePickerEl.style.display = 'none';
      sizePickerEl.innerHTML = '';
    }

    // Care notes: each department gets its own tailored copy, since a
    // fashion-jewellery piece and an artificial flower garland have
    // very different care needs from each other and from a saree.
    var careAccordionEl = document.querySelector('.care-accordion');
    var careTitleEl = document.getElementById('care-accordion-title');
    var careListEl = document.getElementById('care-accordion-list');
    if (careAccordionEl && careTitleEl && careListEl) {
      careAccordionEl.style.display = 'block';
      var careDept = product.department || 'saree';
      var careContent = {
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
      var chosen = careContent[careDept] || careContent.saree;
      careTitleEl.innerHTML = chosen.title;
      careListEl.innerHTML = chosen.items.map(function (item) { return '<li>' + item + '</li>'; }).join('');
    }

    var addCartBtn = document.getElementById('lightbox-add-cart');
    var buyNowBtn = document.getElementById('lightbox-buy-now');
    var actionsWrap = document.getElementById('lightbox-cart-actions');

    var relatedBlock = document.getElementById('related-sarees-block');
    var relatedScroll = document.getElementById('related-sarees-scroll');
    if (relatedBlock && relatedScroll) {
      var related = getRelatedProducts(product);
      if (related.length) {
        relatedBlock.style.display = 'block';
        relatedScroll.innerHTML = related.map(function (p) {
          return (
            '<div class="related-saree-item" data-id="' + p.id + '">' +
              '<img src="' + p.image + '" alt="' + itemDisplayName(p) + '" loading="lazy">' +
              '<p class="rs-name">' + itemDisplayName(p) + '</p>' +
              '<p class="rs-price">AED ' + formatAED(effectivePrice(p)) + '</p>' +
            '</div>'
          );
        }).join('');
        relatedScroll.querySelectorAll('.related-saree-item').forEach(function (el) {
          el.onclick = function () {
            var picked = window.PRODUCTS.find(function (p) { return p.id === el.getAttribute('data-id'); });
            if (picked) window.openLightbox(picked);
          };
        });
        // Previous / next arrows + "1–4 of 6" counter in the heading.
        (function () {
          var prev = document.getElementById('rs-prev');
          var next = document.getElementById('rs-next');
          var cnt = document.getElementById('rs-count');
          var ctl = document.getElementById('rs-ctl');
          if (!prev || !next || !cnt) return;
          function metrics() {
            var items = relatedScroll.querySelectorAll('.related-saree-item');
            var step = items.length > 1 ? items[1].offsetLeft - items[0].offsetLeft : 98;
            return { n: items.length, step: step || 98 };
          }
          function update() {
            var m = metrics();
            var maxScroll = relatedScroll.scrollWidth - relatedScroll.clientWidth;
            ctl.style.visibility = maxScroll > 4 ? 'visible' : 'hidden';
            var first = Math.round(relatedScroll.scrollLeft / m.step) + 1;
            var last = Math.min(m.n, Math.floor((relatedScroll.scrollLeft + relatedScroll.clientWidth + 2) / m.step));
            if (relatedScroll.scrollLeft >= maxScroll - 2) last = m.n;
            cnt.textContent = first + '\u2013' + Math.max(first, last) + ' of ' + m.n;
            prev.disabled = relatedScroll.scrollLeft <= 2;
            next.disabled = relatedScroll.scrollLeft >= maxScroll - 2;
          }
          function page(dir) {
            var m = metrics();
            var per = Math.max(1, Math.floor(relatedScroll.clientWidth / m.step));
            relatedScroll.scrollBy({ left: dir * per * m.step, behavior: 'smooth' });
          }
          prev.onclick = function () { page(-1); };
          next.onclick = function () { page(1); };
          relatedScroll.onscroll = update;
          relatedScroll.scrollLeft = 0;
          update();
          setTimeout(update, 250);
        })();
      } else {
        relatedBlock.style.display = 'none';
      }
    }

    var careToggle = document.getElementById('care-accordion-toggle');
    var carePanel = document.getElementById('care-accordion-panel');
    if (careToggle && carePanel) {
      // The popup's DOM is built once and reused for every saree, so
      // without this reset the accordion would stay open/closed from
      // whatever it was left at on the PREVIOUS saree viewed — it must
      // always start collapsed on every open, per saree, every time.
      careToggle.setAttribute('aria-expanded', 'false');
      careToggle.querySelector('.care-accordion-icon').textContent = '+';
      carePanel.hidden = false; // must stay unhidden so max-height can animate
      carePanel.classList.remove('is-open');

      if (!careToggle._wired) {
        careToggle._wired = true;
        careToggle.addEventListener('click', function () {
          var open = careToggle.getAttribute('aria-expanded') === 'true';
          careToggle.setAttribute('aria-expanded', open ? 'false' : 'true');
          careToggle.querySelector('.care-accordion-icon').textContent = open ? '+' : '\u2212';
          carePanel.classList.toggle('is-open', !open);
        });
      }
    }

    function flagSizeNotConfirmed() {
      sizePickerEl.classList.add('size-picker-error');
      var labelEl = sizePickerEl.querySelector('.size-picker-label');
      if (labelEl) labelEl.textContent = 'Please select a size';
      sizePickerEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function renderCartActions() {
      var inCart = cartGetItems().indexOf(product.id) !== -1;
      // The qty picker only makes sense before the item is in the cart --
      // once it's there, changing quantity is remove + re-add (per the
      // agreed design), not a second pass through this stepper.
      qtyPickerEl.style.display = (showQtyStepper && !inCart) ? 'flex' : 'none';
      actionsWrap.innerHTML =
        (inCart
          ? '<button type="button" class="btn-add-cart" id="lightbox-add-cart">View Cart</button>'
          : '<button type="button" class="btn-add-cart" id="lightbox-add-cart">Add to Cart</button>') +
        '<button type="button" class="btn-buy-now" id="lightbox-buy-now">Buy Now</button>';

      document.getElementById('lightbox-add-cart').addEventListener('click', function () {
        if (inCart) {
          if (!pageMode) closeLightbox();
          openCartDrawer();
          return;
        }
        if (!sizeConfirmed) {
          flagSizeNotConfirmed();
          return;
        }
        cartAddItem(product, selectedQty);
        renderCartActions();
      });
      document.getElementById('lightbox-buy-now').addEventListener('click', function () {
        if (!sizeConfirmed) {
          flagSizeNotConfirmed();
          return;
        }
        cartAddItem(product, selectedQty);
        if (!pageMode) closeLightbox();
        openCartDrawer();
      });
    }

    if (isEffectivelySold(product)) {
      qtyPickerEl.style.display = 'none';
      actionsWrap.innerHTML = '<button type="button" disabled>Sold Out</button>';
    } else {
      renderCartActions();
    }

    loadInterestBadge(product.id, document.getElementById('lightbox-interest'));

    var wishlistHeart = document.getElementById('lightbox-wishlist-heart');
    var wishlistTooltip = document.getElementById('lightbox-heart-tooltip');
    var wishlistPill = document.getElementById('lightbox-wishlist-pill');
    var wishlistPillLabel = document.getElementById('lightbox-wishlist-pill-label');
    function refreshHeartState() {
      var inWishlist = wishlistGetItems().indexOf(product.id) !== -1;
      wishlistHeart.classList.toggle('is-active', inWishlist);
      var label = inWishlist ? 'Remove from wishlist' : 'Add to wishlist';
      wishlistHeart.setAttribute('aria-label', label);
      if (wishlistTooltip) wishlistTooltip.textContent = inWishlist ? 'Remove from Wishlist' : 'Add to Wishlist';
      if (wishlistPill) wishlistPill.classList.toggle('is-active', inWishlist);
      if (wishlistPillLabel) wishlistPillLabel.textContent = inWishlist ? 'Remove' : 'Add to Wishlist';
    }
    refreshHeartState();
    wishlistHeart.onclick = function () {
      if (wishlistGetItems().indexOf(product.id) !== -1) {
        wishlistRemoveItem(product.id);
      } else {
        wishlistAddItem(product);
      }
      refreshHeartState();
    };
    if (wishlistPill) {
      wishlistPill.onclick = function () {
        if (wishlistGetItems().indexOf(product.id) !== -1) {
          wishlistRemoveItem(product.id);
        } else {
          wishlistAddItem(product);
        }
        refreshHeartState();
      };
    }

    initShareButton('lightbox-share-btn-desktop', 'lightbox-share-menu-desktop', product);
    initShareButton('lightbox-share-btn-mobile', 'lightbox-share-menu-mobile', product);

    zoomEnabled = false;
    stage.classList.remove('is-zoomed', 'show-zoom-hint');
    renderStage();
    if (!pageMode) overlay.classList.add('is-visible');
    if (!pageMode) updateBodyScrollLock();
    if (!lightboxHistoryActive && !pageMode) {
      // Doesn't navigate anywhere or change the visible URL — just adds
      // an invisible checkpoint the phone's back gesture can land on,
      // so it closes the lightbox instead of leaving the page.
      history.pushState({ pavnikaLightbox: true }, '', location.href);
      lightboxHistoryActive = true;
    }
  };

  function closeLightbox() {
    if (pageMode) { window.location.href = overlay.getAttribute('data-back') || '/collections'; return; }
    overlay.classList.remove('is-visible');
    updateBodyScrollLock();
    if (lightboxHistoryActive) {
      // Cancels out the entry pushed on open, so browser history ends
      // up exactly where it would have been if the lightbox had never
      // touched it — otherwise a later genuine back-press would just
      // silently consume this leftover entry instead of actually
      // leaving the page. Set false first: history.back() fires
      // popstate asynchronously, and the listener below checks this
      // same flag to know the close already happened here.
      lightboxHistoryActive = false;
      history.back();
    }
  }

  // The phone's back button/edge-swipe (and desktop's back button,
  // which fires the same event) closes the lightbox instead of
  // leaving the page, if it's the thing that's currently open.
  window.addEventListener('popstate', function () {
    if (lightboxHistoryActive && overlay.classList.contains('is-visible')) {
      lightboxHistoryActive = false;
      overlay.classList.remove('is-visible');
      updateBodyScrollLock();
      // No history.back() here — the back navigation already happened
      // natively; this just catches up the lightbox's own visible state.
    }
  });

  document.getElementById('lightbox-close').addEventListener('click', closeLightbox);
  document.getElementById('lightbox-close-mobile').addEventListener('click', closeLightbox);
  document.getElementById('lightbox-thumb-up').addEventListener('click', function () { goTo(-1); });
  document.getElementById('lightbox-thumb-down').addEventListener('click', function () { goTo(1); });
  thumbTrack.addEventListener('click', function (e) {
    var btn = e.target.closest('.thumb-item');
    if (btn) goToIndex(Number(btn.getAttribute('data-index')));
  });
  overlay.addEventListener('click', function (e) { if (!pageMode && e.target === overlay) closeLightbox(); });

  // Hover-zoom: the first time the mouse hovers the image for this
  // saree, nothing zooms yet — a small "Click to zoom" label follows
  // the cursor instead. One click unlocks it: zooms in immediately at
  // that spot, and from then on (for as long as this saree stays
  // open, including swiping between its other photos) hovering zooms
  // normally with no more clicking. This avoids the image appearing
  // to zoom in unprompted right as the popup opens, since the cursor
  // is often already sitting over where the image renders at that
  // moment. zoomEnabled is reset to false each time openLightbox runs
  // (see below). Guarded by hasTouch — touch devices get a dedicated
  // tap-to-toggle version further down instead, since mobile browsers
  // fire a synthetic mouseenter (but not a following mouseleave)
  // after a real tap, which doesn't suit this same approach.
  var hasTouch = false;
  var zoomEnabled = false;
  var zoomHint = document.getElementById('lightbox-zoom-hint');

  function positionHint(e) {
    var r = stage.getBoundingClientRect();
    zoomHint.style.transform = 'translate(' + (e.clientX - r.left + 14) + 'px,' + (e.clientY - r.top + 14) + 'px)';
  }

  stage.addEventListener('mousemove', function (e) {
    if (hasTouch) return;
    if (!zoomEnabled) { positionHint(e); return; }
    var activeImg = stage.querySelector('img.is-active');
    if (!activeImg) return;
    var r = stage.getBoundingClientRect();
    var x = ((e.clientX - r.left) / r.width) * 100;
    var y = ((e.clientY - r.top) / r.height) * 100;
    activeImg.style.transformOrigin = x + '% ' + y + '%';
  });
  stage.addEventListener('mouseenter', function () {
    if (hasTouch) return;
    if (zoomEnabled) stage.classList.add('is-zoomed');
    else stage.classList.add('show-zoom-hint');
  });
  stage.addEventListener('mouseleave', function () {
    if (hasTouch) return;
    stage.classList.remove('is-zoomed');
    stage.classList.remove('show-zoom-hint');
  });
  stage.addEventListener('click', function (e) {
    if (hasTouch) return;
    if (zoomEnabled) {
      // Second click on the same image: zoom back out, and hover
      // alone won't re-zoom it again until clicked once more.
      zoomEnabled = false;
      stage.classList.remove('is-zoomed');
      return;
    }
    zoomEnabled = true;
    stage.classList.remove('show-zoom-hint');
    stage.classList.add('is-zoomed');
    var activeImg = stage.querySelector('img.is-active');
    if (activeImg) {
      var r = stage.getBoundingClientRect();
      var x = ((e.clientX - r.left) / r.width) * 100;
      var y = ((e.clientY - r.top) / r.height) * 100;
      activeImg.style.transformOrigin = x + '% ' + y + '%';
    }
  });
  document.addEventListener('keydown', function (e) {
    if (!overlay.classList.contains('is-visible')) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') goTo(-1);
    if (e.key === 'ArrowRight') goTo(1);
  });

  // Touch swipe support for mobile — a genuine swipe (>40px) still
  // navigates between images; a tap that barely moves toggles the
  // zoom on/off instead, centred on where it was tapped.
  var touchStartX = null;
  var touchStartY = null;
  stage.addEventListener('touchstart', function (e) {
    if (!hasTouch) {
      hasTouch = true;
      stage.classList.remove('is-zoomed'); // clear any stale mouse-hover zoom, once only
    }
    touchStartX = e.changedTouches[0].clientX;
    touchStartY = e.changedTouches[0].clientY;
  }, { passive: true });
  stage.addEventListener('touchend', function (e) {
    if (touchStartX === null) return;
    var touch = e.changedTouches[0];
    var dx = touch.clientX - touchStartX;
    var dy = touch.clientY - touchStartY;
    if (Math.abs(dx) > 40) {
      goTo(dx < 0 ? 1 : -1);
    } else if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
      var activeImg = stage.querySelector('img.is-active');
      if (activeImg) {
        var r = stage.getBoundingClientRect();
        var x = ((touch.clientX - r.left) / r.width) * 100;
        var y = ((touch.clientY - r.top) / r.height) * 100;
        activeImg.style.transformOrigin = x + '% ' + y + '%';
      }
      stage.classList.toggle('is-zoomed');
    }
    touchStartX = null;
    touchStartY = null;
  }, { passive: true });

  // Mouse-drag swipe support for desktop (no touchscreen)
  var mouseStartX = null;
  var isDragging = false;
  stage.addEventListener('mousedown', function (e) {
    if (hasTouch) return;
    mouseStartX = e.clientX;
    isDragging = true;
    e.preventDefault();
  });
  window.addEventListener('mouseup', function (e) {
    if (!isDragging || mouseStartX === null) return;
    isDragging = false;
    if (!overlay.classList.contains('is-visible')) { mouseStartX = null; return; }
    var dx = e.clientX - mouseStartX;
    if (Math.abs(dx) > 40) goTo(dx < 0 ? 1 : -1);
    mouseStartX = null;
  });
}

/* ---------- Homepage: auto-scrolling series marquee ---------- */
function initHomeSeriesMarquee() {
  var track = document.getElementById('home-category-marquee');
  if (!track || typeof window.PRODUCTS === 'undefined') return;

  var tiles = SERIES_ORDER.map(function (series) {
    var items = window.PRODUCTS.filter(function (p) { return p.series === series && !p.sold; });
    if (!items.length) return null;
    var images = items.map(function (p) { return p.image; }).filter(Boolean);
    var shuffled = images.slice().sort(function () { return Math.random() - 0.5; });
    var picks = shuffled.slice(0, Math.min(5, shuffled.length));
    var desc = SERIES_DESCRIPTIONS[series] || '';
    var label = seriesTitleCase(series);
    var hoverText = seriesHoverText(series);
    // Only TWO <img> layers per tile (swapped in place) instead of one per
    // photo: each product photo is ~1080x1350, and decoding dozens of them at
    // once on a phone starves GPU memory and drops rectangles of the picture.
    var imgsHTML = '<img src="' + picks[0] + '" alt="' + label + ' saree" decoding="async" class="is-active" data-picks="' + picks.join('|') + '">' +
      (picks.length > 1 ? '<img alt="' + label + ' saree" decoding="async">' : '');
    return (
      '<a class="category-tile" href="collections.html?series=' + encodeURIComponent(series) + '">' +
        '<div class="category-tile-media">' +
          imgsHTML +
          '<div class="tile-hover-overlay"><div><p>' + hoverText + '</p><span class="tile-explore-more">Explore more.</span></div></div>' +
        '</div>' +
        '<div class="category-tile-info">' +
          '<h3>' + label + '</h3>' +
          '<p>' + desc + '</p>' +
        '</div>' +
      '</a>'
    );
  }).filter(Boolean);

  if (!tiles.length) return;

  // Duplicate the set so the marquee track can loop seamlessly.
  track.innerHTML = tiles.join('') + tiles.join('');
  initTouchRevealTiles();

  // Cycle each tile's images independently (two layers per tile, see above).
  track.querySelectorAll('.category-tile-media').forEach(function (media, mediaIndex) {
    var imgs = media.querySelectorAll('img');
    if (imgs.length < 2) return;
    var picks = (imgs[0].getAttribute('data-picks') || '').split('|').filter(Boolean);
    if (picks.length < 2) return;
    var cur = 0, pick = 0, busy = false, visible = false;
    var offset = (mediaIndex % 5) * 500;
    function showNext() {
      if (busy || !visible) return;
      busy = true;
      var front = imgs[cur], back = imgs[1 - cur];
      var nextPick = (pick + 1) % picks.length;
      var done = false;
      function swap() {
        if (done) return; done = true;
        // Fully decoded before it becomes visible -> no half-painted tile.
        var go = function () {
          front.classList.remove('is-active'); front.classList.add('is-prev');
          back.classList.add('is-active');
          cur = 1 - cur; pick = nextPick;
          setTimeout(function () {
            front.classList.remove('is-prev');
            front.removeAttribute('src'); // release the big decoded bitmap
            busy = false;
          }, 1300);
        };
        if (back.decode) { back.decode().then(go, go); } else { go(); }
      }
      back.addEventListener('load', swap, { once: true });
      back.addEventListener('error', function () { done = true; busy = false; pick = nextPick; }, { once: true });
      back.src = picks[nextPick];
      if (back.complete && back.naturalWidth > 0) swap();
    }
    // Only animate tiles that are actually on screen.
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }, { threshold: 0 }).observe(media);
    } else { visible = true; }
    setTimeout(function () { setInterval(showNext, 2600); }, offset);
  });

  var marqueeEl = document.querySelector('.category-marquee');
  if (marqueeEl) {
    initDraggableMarquee(marqueeEl, track, { speed: 0.45, onDragStart: dismissTileReveals });
  }
}

/* ---------- Journal: jewellery marquee (same motion as the sarees, opposite direction) ---------- */
function initJewelleryMarquee() {
  var track = document.getElementById('journal-jewellery-slider');
  if (!track || typeof window.PRODUCTS === 'undefined') return;
  var TYPES = [
    { type: 'Necklaces', hover: 'Find the necklace that completes your saree.' },
    { type: 'Earrings', hover: 'Earrings that frame the face beautifully.' },
    { type: 'Bangles & Bracelets', hover: 'Bangles and bracelets, ready to stack.' },
    { type: 'Long Harams', hover: 'A classic haram for the bridal look.' },
    { type: 'Jewellery Sets', hover: 'Complete sets, perfectly matched.' },
    { type: 'Reusable Flowers', hover: 'Fresh-look flowers you can reuse.' }
  ];
  function isJ(p) { return p.department === 'jewellery' || p.department === 'accessory'; }
  var tiles = TYPES.map(function (t) {
    var all = window.PRODUCTS.filter(function (p) { return isJ(p) && p.type === t.type && p.image; });
    var items = all.filter(function (p) { return !p.sold; });
    if (!items.length) items = all;
    if (!items.length) return '';
    var pick = items[Math.floor(Math.random() * items.length)].image;
    return '<a class="category-tile" href="jewellery-accessories.html?type=' + encodeURIComponent(t.type) + '">' +
      '<div class="category-tile-media"><img src="' + pick + '" alt="' + t.type + '" decoding="async" loading="lazy" class="is-active">' +
      '<div class="tile-hover-overlay"><div><p>' + t.hover + '</p><span class="tile-explore-more">Explore more.</span></div></div></div>' +
      '<div class="category-tile-info"><h3>' + t.type + '</h3></div></a>';
  }).filter(Boolean);
  if (!tiles.length) return;
  var set = tiles.join('');
  track.innerHTML = set + set + set + set;
  if (typeof initTouchRevealTiles === 'function') initTouchRevealTiles();
  var marqueeEl = track.closest('.category-marquee');
  if (marqueeEl) initDraggableMarquee(marqueeEl, track, { speed: 0.45, reverse: true, onDragStart: dismissTileReveals });
}

/* ---------- Homepage: 4-video showcase grid ----------
   Reads assets/videos/home-video-slots.json, an array of exactly 4
   entries. Each entry is { file, link } — or a plain filename string
   (the old format, still supported). Filled slots autoplay, muted and
   looping; a slot with a link becomes clickable and navigates there
   (new tab for external URLs). Empty slots show the Pavnika mark with
   a short authenticity note instead. Manage files AND links from the
   admin panel's videos section. */
function initHomeVideoShowcase() {
  var grid = document.getElementById('home-video-grid');
  if (!grid) return;

  var FOLDER = 'assets/videos/';
  var FALLBACK_TEXT = 'Handwoven authenticity, direct from the weaving families of Kancheepuram.';

  function normalizeSlot(s) {
    if (typeof s === 'string') return { file: s, link: '' };
    if (s && typeof s === 'object') return { file: s.file || '', link: s.link || '' };
    return { file: '', link: '' };
  }

  function loadAndRender() {
    fetch(FOLDER + 'home-video-slots.json')
    .then(function (res) { return res.ok ? res.json() : []; })
    .then(function (slots) {
      if (!Array.isArray(slots)) slots = [];
      slots = slots.map(normalizeSlot);
      while (slots.length < 4) slots.push({ file: '', link: '' });

      grid.innerHTML = slots.slice(0, 4).map(function (slot) {
        if (slot.file) {
          var videoHTML =
            '<video src="' + FOLDER + slot.file + '" autoplay muted loop playsinline></video>';
          if (slot.link) {
            var isExternal = /^https?:\/\//i.test(slot.link);
            return (
              '<a class="home-video-tile home-video-tile-link" href="' + slot.link + '"' +
                (isExternal ? ' target="_blank" rel="noopener"' : '') +
                ' aria-label="Watch and explore">' +
                videoHTML +
              '</a>'
            );
          }
          return '<div class="home-video-tile">' + videoHTML + '</div>';
        }
        return (
          '<div class="home-video-tile">' +
            '<div class="home-video-tile-fallback">' +
              '<div class="mark">P</div>' +
              '<p>' + FALLBACK_TEXT + '</p>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    })
    .catch(function () {
      grid.innerHTML = '<div class="home-video-tile"><div class="home-video-tile-fallback"><div class="mark">P</div><p>' + FALLBACK_TEXT + '</p></div></div>'.repeat(4);
    });
  }

  // Deferred until this section is about to scroll into view -- 4
  // autoplaying videos (even compressed, a few MB combined) were
  // previously fetched and started playing immediately on every home
  // page load, regardless of whether the visitor ever scrolled this
  // far. rootMargin starts the fetch ~600px before the section enters
  // the viewport, so by ordinary scroll speed it's already loaded (or
  // loading) by the time it's actually visible, rather than showing a
  // blank gap.
  if ('IntersectionObserver' in window) {
    var videoObserver = new IntersectionObserver(function (entries) {
      if (entries.some(function (e) { return e.isIntersecting; })) {
        videoObserver.disconnect();
        loadAndRender();
      }
    }, { rootMargin: '600px 0px' });
    videoObserver.observe(grid);
  } else {
    loadAndRender();
  }
}

/* ---------- Login page (index.html): email + mobile verification ---------- */
function gateGetCookie(name) {
  var match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
  return match ? match[2] : null;
}

function gateSetCookie(name, value, days) {
  var expires = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toUTCString();
  document.cookie = name + '=' + value + '; expires=' + expires + '; path=/; SameSite=Lax';
}

// Returns the signed visitor token proving who this browser verified
// as, or null if there isn't a real one — either because the visitor
// never verified, or because their cookie predates this feature (a
// leftover plain "1" from before the token existed). Either case
// falls back to guest/local-only cart & wishlist behavior rather than
// erroring, since a token isn't required to browse or add to cart —
// only to have that cart follow you across devices.
function getVisitorToken() {
  var raw = gateGetCookie('pavnika_verified');
  if (!raw || raw === '1' || raw.indexOf('.') === -1) return null;
  return raw;
}

// A random id for this browser, used so the server can tell a browser it
// already knows (no code needed) from a new one (asks for the emailed
// code). Only a hash of it is ever stored server side.
function getDeviceId() {
  var id = '';
  try { id = localStorage.getItem('pavnika_device') || ''; } catch (e) { /* ignore */ }
  if (!/^[a-f0-9]{32}$/.test(id)) {
    id = '';
    try {
      var bytes = new Uint8Array(16);
      (window.crypto || window.msCrypto).getRandomValues(bytes);
      for (var i = 0; i < bytes.length; i++) id += ('0' + bytes[i].toString(16)).slice(-2);
    } catch (e) {
      for (var j = 0; j < 32; j++) id += Math.floor(Math.random() * 16).toString(16);
    }
    try { localStorage.setItem('pavnika_device', id); } catch (e) { /* ignore */ }
  }
  return id;
}

// Customers who were already signed in on this browser before device
// checks existed: remember the browser once, so they are not suddenly
// asked for a code on the device they were already using.
(function trustThisBrowser() {
  window.addEventListener('load', function () {
    setTimeout(function () {
      var token = getVisitorToken();
      if (!token) return;
      var mark = 'dt:' + token.slice(-16);
      try { if (localStorage.getItem('pavnika_device_trusted') === mark) return; } catch (e) { return; }
      fetch('/.netlify/functions/trust-device', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorToken: token, deviceId: getDeviceId() })
      }).then(function (r) { if (r.ok) { try { localStorage.setItem('pavnika_device_trusted', mark); } catch (e) { /* ignore */ } } }).catch(function () {});
    }, 2500);
  });
})();


/* ---------- Shared gate overlay (embeddable login, usable from any page) ----------
   Extracted from what used to live only on index.html, so it can be
   triggered from any page as an in-place overlay instead of a full
   page redirect. Two modes:
   - 'dim': the calling page's own real content sits dimmed behind it
     (safe when that page never had anything sensitive on it to begin
     with — e.g. intercepting a click on Home).
   - 'generic': shows the same cycling decorative backdrop the old
     login page used, instead of any real page content — used when
     there's no safe page to show behind it (e.g. landing directly on
     a gated page via a shared link, with nothing rendered yet). */
var gateOverlayEmail = '';
var gateOverlayOnSuccess = null;

function buildGateOverlayDOM() {
  if (document.getElementById('gate-overlay-root')) return;

  var wrap = document.createElement('div');
  wrap.id = 'gate-overlay-root';
  wrap.className = 'gate-overlay-root';
  wrap.innerHTML =
    '<div class="gate-overlay-dim"></div>' +
    '<div class="gate-overlay-generic-bg">' +
      '<div class="login-bg-layer login-bg-layer-1"></div>' +
      '<div class="login-bg-layer login-bg-layer-2"></div>' +
      '<div class="login-bg-layer login-bg-layer-3"></div>' +
      '<div class="login-bg-overlay"></div>' +
    '</div>' +
    '<button type="button" class="gate-overlay-back-btn" id="gate-overlay-back-btn" aria-label="Back">&larr; Back</button>' +
    '<div class="gate-overlay-card-wrap">' +
      '<div class="gate-card" id="gate-overlay-card">' +
        '<button type="button" class="gate-overlay-x-close" id="gate-overlay-x-close" aria-label="Close"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="4" y1="4" x2="20" y2="20"></line><line x1="20" y1="4" x2="4" y2="20"></line></svg></button>' +
        '<img src="assets/gate-logo-gold.png" alt="Pavnika by Saranya" class="gate-logo">' +
        '<div id="gate-overlay-step-details">' +
          '<h2>Welcome to Pavnika by Saranya</h2>' +
          '<p class="brand-tagline login-tagline">Elegance that Defines You</p>' +
          '<p id="gate-overlay-body-text">Please verify your email to complete your order.</p>' +
          '<div class="field"><label>Email</label><input type="email" id="gate-overlay-email" autocomplete="email"></div>' +
          '<div class="gate-consent-row">' +
            '<input type="checkbox" id="gate-overlay-consent-checkbox">' +
            '<label for="gate-overlay-consent-checkbox">I agree to the <a href="terms.html" target="_blank" rel="noopener" class="gate-legal-link">Terms &amp; Conditions</a> and <a href="privacy.html" target="_blank" rel="noopener" class="gate-legal-link">Privacy &amp; Cookies Policy</a></label>' +
          '</div>' +
          '<div class="gate-consent-row gate-offers-row"><input type="checkbox" id="gate-overlay-offers-checkbox"><label for="gate-overlay-offers-checkbox">Email me special offers and updates <span class="gate-optional">(optional)</span></label></div>' +
          '<button type="button" id="gate-overlay-send-btn" class="btn btn-primary" disabled>Send Verification Code</button>' +
          '<p class="gate-error" id="gate-overlay-error-1"></p>' +
          '<button type="button" id="gate-overlay-maybe-later-btn-1" class="gate-maybe-later" style="display:none;">Maybe Later</button>' +
        '</div>' +
        '<div id="gate-overlay-step-code" style="display:none;">' +
          '<h2>Enter Verification Code</h2>' +
          '<p>We sent a 4-digit code to your email — it expires in 10 minutes.</p>' +
          '<input type="text" id="gate-overlay-code" maxlength="4" inputmode="numeric" pattern="[0-9]*" autocomplete="one-time-code">' +
          '<button type="button" id="gate-overlay-verify-btn" class="btn btn-primary">Verify &amp; Enter</button>' +
          '<p class="gate-error" id="gate-overlay-error-2"></p>' +
          '<button type="button" id="gate-overlay-resend-btn" class="gate-resend">Resend code</button>' +
          '<button type="button" id="gate-overlay-maybe-later-btn-2" class="gate-maybe-later" style="display:none;">Maybe Later</button>' +
        '</div>' +
        '<div id="gate-overlay-step-loading" style="display:none;">' +
          '<div class="gate-overlay-spinner"></div>' +
          '<h2>Verifying...</h2>' +
          '<p>Fetching your latest saved sarees, in case you\u2019ve added anything from another device.</p>' +
        '</div>' +
      '</div>' +
    '</div>';
  document.body.appendChild(wrap);

  wireGateOverlayEvents();
}

function wireGateOverlayEvents() {
  var sendBtn = document.getElementById('gate-overlay-send-btn');
  var verifyBtn = document.getElementById('gate-overlay-verify-btn');
  var resendBtn = document.getElementById('gate-overlay-resend-btn');
  var consentBox = document.getElementById('gate-overlay-consent-checkbox');

  consentBox.addEventListener('change', function () { sendBtn.disabled = !consentBox.checked; });

  document.getElementById('gate-overlay-back-btn').addEventListener('click', function () {
    hideGateOverlay();
    // Only navigate away if we're actually on a gated page — there's
    // nothing safe to reveal underneath (the real content was
    // deliberately never rendered). On a public page, the real content
    // was already there the whole time, so just closing the overlay is
    // enough — no reload needed.
    var onGatedPage = !!(
      document.getElementById('checkout-content') ||
      document.getElementById('order-loading')
    );
    if (onGatedPage) window.location.href = 'home.html';
  });

  document.getElementById('gate-overlay-x-close').addEventListener('click', function () {
    hideGateOverlay();
  });

  function dismissHomePopup() {
    hideGateOverlay();
    recordHomePopupDismissal();
  }
  document.getElementById('gate-overlay-maybe-later-btn-1').addEventListener('click', dismissHomePopup);
  document.getElementById('gate-overlay-maybe-later-btn-2').addEventListener('click', dismissHomePopup);

  function showStepCode() {
    document.getElementById('gate-overlay-step-details').style.display = 'none';
    document.getElementById('gate-overlay-step-code').style.display = 'block';
    document.getElementById('gate-overlay-code').focus();
  }

  function completeSuccess(visitorToken) {
    gateSetCookie('pavnika_verified', visitorToken || '1', 90);
    gateSetCookie('pavnika_email', encodeURIComponent(gateOverlayEmail), 90);
    // Switch to the loading step instead of closing right away — the
    // overlay stays visible, with honest feedback, for as long as the
    // sync below actually takes. Closing immediately here left a
    // confusing silent gap: the popup would vanish, then nothing would
    // visibly happen for a moment before the page suddenly jumped to
    // Checkout, which read as broken even though it was working.
    document.getElementById('gate-overlay-step-details').style.display = 'none';
    document.getElementById('gate-overlay-step-code').style.display = 'none';
    document.getElementById('gate-overlay-step-loading').style.display = 'block';
    // The very first cart/wishlist sync attempt (during initial page
    // load) had no valid token yet — on a gated page, cart/wishlist
    // still show right away, but with just whatever's in local
    // storage, not the visitor's real saved items. Re-running it now
    // that a real token exists is what actually pulls that in.
    //
    // Critically, the success callback (e.g. Checkout building its
    // display from the cart) has to wait for this to genuinely finish
    // first — calling it immediately, before the async sync/merge
    // actually completes, meant it read the cart's stale pre-merge
    // state instead of the real merged result.
    var syncDone = (typeof initCartWishlistSync === 'function') ? initCartWishlistSync() : Promise.resolve();
    syncDone.then(function () {
      hideGateOverlay();
      if (typeof refreshAccountMenuDisplay === 'function') refreshAccountMenuDisplay();
      if (typeof gateOverlayOnSuccess === 'function') gateOverlayOnSuccess();
    });
  }

  function sendCode() {
    var email = document.getElementById('gate-overlay-email').value.trim();
    var errorEl = document.getElementById('gate-overlay-error-1');
    errorEl.textContent = '';

    if (!consentBox.checked) {
      errorEl.textContent = 'Please agree to the Terms & Conditions and Privacy & Cookies Policy to continue.';
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errorEl.textContent = 'Please enter a valid email address.';
      return;
    }

    sendBtn.disabled = true;
    sendBtn.textContent = 'Sending...';

    fetch('/.netlify/functions/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, marketingOptIn: !!((document.getElementById('gate-overlay-offers-checkbox') || {}).checked), deviceId: getDeviceId() })
    })
      .then(function (res) { return res.json().then(function (data) { return { ok: res.ok, data: data }; }); })
      .then(function (result) {
        if (!result.ok) {
          errorEl.textContent = result.data.error || 'Something went wrong. Please try again.';
          return;
        }
        gateOverlayEmail = email;
        if (result.data.alreadyVerified) {
          completeSuccess(result.data.visitorToken);
          return;
        }
        showStepCode();
      })
      .catch(function () {
        errorEl.textContent = 'Network error. Please check your connection and try again.';
      })
      .finally(function () {
        sendBtn.disabled = false;
        sendBtn.textContent = 'Send Verification Code';
      });
  }

  function verifyCode() {
    var code = document.getElementById('gate-overlay-code').value.trim();
    var errorEl = document.getElementById('gate-overlay-error-2');
    errorEl.textContent = '';

    if (!code || code.length !== 4) {
      errorEl.textContent = 'Please enter the 4-digit code.';
      return;
    }

    verifyBtn.disabled = true;
    verifyBtn.textContent = 'Verifying...';

    fetch('/.netlify/functions/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: gateOverlayEmail, code: code, marketingOptIn: !!((document.getElementById('gate-overlay-offers-checkbox') || {}).checked), deviceId: getDeviceId() })
    })
      .then(function (res) { return res.json().then(function (data) { return { ok: res.ok, data: data }; }); })
      .then(function (result) {
        if (!result.ok) {
          errorEl.textContent = result.data.error || 'Incorrect code. Please try again.';
          return;
        }
        completeSuccess(result.data.visitorToken);
      })
      .catch(function () {
        errorEl.textContent = 'Network error. Please check your connection and try again.';
      })
      .finally(function () {
        verifyBtn.disabled = false;
        verifyBtn.textContent = 'Verify & Enter';
      });
  }

  sendBtn.addEventListener('click', sendCode);
  verifyBtn.addEventListener('click', verifyCode);
  document.getElementById('gate-overlay-code').addEventListener('keydown', function (e) { if (e.key === 'Enter') verifyCode(); });
  document.getElementById('gate-overlay-email').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendCode(); });
  resendBtn.addEventListener('click', function () {
    resendBtn.disabled = true;
    resendBtn.textContent = 'Sending...';
    fetch('/.netlify/functions/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: gateOverlayEmail, deviceId: getDeviceId() })
    })
      .finally(function () {
        setTimeout(function () {
          resendBtn.disabled = false;
          resendBtn.textContent = 'Resend code';
        }, 3000);
      });
  });
}

// mode: 'dim' (dim the page already visible behind it) or 'generic'
// (decorative backdrop instead, for a direct/fresh load with nothing
// safe already on screen). onSuccess runs once verification completes
// — the caller decides what happens next (navigate, or reveal
// already-deferred content in place).
// ---------- Home popup dismissal tracking ----------
// 1st dismiss: hidden 7 days. 2nd: hidden 30 days. 3rd: never shown
// again for this browser. Verifying at any point also means never
// shown again (handled separately, via the pavnika_verified cookie
// itself — no dismissal tracking needed once someone's actually
// verified). This is deliberately per-browser (localStorage), not
// tied to any account, since it's about respecting this visitor's own
// pattern, not something that should follow them across devices.
var HOME_POPUP_DISMISS_KEY = 'pavnika_home_popup_dismiss';

function getHomePopupDismissState() {
  try {
    var raw = localStorage.getItem(HOME_POPUP_DISMISS_KEY);
    var data = raw ? JSON.parse(raw) : { count: 0, until: 0 };
    return (data && typeof data.count === 'number') ? data : { count: 0, until: 0 };
  } catch (e) {
    return { count: 0, until: 0 };
  }
}

function recordHomePopupDismissal() {
  var state = getHomePopupDismissState();
  var count = state.count + 1;
  var DAY_MS = 24 * 60 * 60 * 1000;
  var until;
  if (count === 1) until = Date.now() + 7 * DAY_MS;
  else if (count === 2) until = Date.now() + 30 * DAY_MS;
  else until = Infinity; // 3rd dismissal onward — never again
  try {
    localStorage.setItem(HOME_POPUP_DISMISS_KEY, JSON.stringify({ count: count, until: until }));
  } catch (e) { /* ignore storage errors (e.g. private browsing) */ }
}

function shouldShowHomePopup() {
  if (gateGetCookie('pavnika_verified')) return false; // already verified — never show
  var state = getHomePopupDismissState();
  // 3rd dismissal onward = never again. This must be checked by count:
  // the "until" value for that case was stored as Infinity, which
  // JSON.stringify turns into null, and null >= comparisons then read
  // as "no wait" -- the popup came back on every visit.
  if (state.count >= 3) return false;
  return Date.now() >= (Number(state.until) || 0);
}

function showGateOverlay(mode, onSuccess, bodyText, dismissible) {
  buildGateOverlayDOM();
  gateOverlayOnSuccess = onSuccess;

  document.getElementById('gate-overlay-step-details').style.display = 'block';
  document.getElementById('gate-overlay-step-code').style.display = 'none';
  document.getElementById('gate-overlay-step-loading').style.display = 'none';
  document.getElementById('gate-overlay-email').value = '';
  document.getElementById('gate-overlay-code').value = '';
  document.getElementById('gate-overlay-error-1').textContent = '';
  document.getElementById('gate-overlay-error-2').textContent = '';
  document.getElementById('gate-overlay-consent-checkbox').checked = false;
  document.getElementById('gate-overlay-send-btn').disabled = true;
  document.getElementById('gate-overlay-body-text').textContent = bodyText || 'Please verify your email to complete your order.';

  var onGatedPage = !!(
    document.getElementById('checkout-content') ||
    document.getElementById('order-loading')
  );
  var backBtn = document.getElementById('gate-overlay-back-btn');
  backBtn.textContent = onGatedPage ? '\u2190 Back to Home' : '\u2190 Back';
  backBtn.setAttribute('aria-label', onGatedPage ? 'Back to Home' : 'Back');

  // Dismissible (the Home popup) is a genuinely different kind of gate
  // from everything else — it's optional, not mandatory, so it gets its
  // own "Maybe Later" affordance instead of Back or X, both of which
  // are hidden entirely in this case. Only the email step gets it —
  // once someone's reached the code step, there is no dismiss option
  // at all. The overlay's dim layer captures all clicks (pointer-events
  // is on for the whole viewport while open), so nav links underneath
  // aren't reachable either — completing verification is the only way
  // forward from the code step.
  backBtn.style.display = dismissible ? 'none' : '';
  document.getElementById('gate-overlay-x-close').style.display = dismissible ? 'none' : '';
  var maybeLater1 = document.getElementById('gate-overlay-maybe-later-btn-1');
  maybeLater1.style.display = dismissible ? 'block' : 'none';

  var root = document.getElementById('gate-overlay-root');
  root.classList.toggle('mode-generic', mode === 'generic');
  root.classList.toggle('mode-dim', mode !== 'generic');
  // The cycling background layers' CSS animations were built while this
  // root still had visibility:hidden — browsers commonly won't properly
  // start animations on descendants of a hidden ancestor without an
  // explicit reflow checkpoint in between, which is exactly why the
  // background was showing as a flat tint instead of the cycling photos.
  void root.offsetWidth;
  root.classList.add('is-open');
  updateBodyScrollLock();
}

function hideGateOverlay() {
  var root = document.getElementById('gate-overlay-root');
  if (root) root.classList.remove('is-open');
  updateBodyScrollLock();
  // Undo the early inline script's pre-emptive hiding (if it was
  // applied) — safe to call even when it wasn't, this just no-ops.
  var pendingStyle = document.getElementById('gate-pending-style');
  if (pendingStyle) pendingStyle.remove();
}

function initLoginPage() {
  var root = document.getElementById('login-form-root');
  if (!root) return;

  if (gateGetCookie('pavnika_verified')) {
    window.location.replace('home.html');
    return;
  }

  var sendBtn = document.getElementById('gate-send-btn');
  var verifyBtn = document.getElementById('gate-verify-btn');
  var resendBtn = document.getElementById('gate-resend-btn');
  var gateEmail = '';

  var consentBox = document.getElementById('gate-consent-checkbox');
  if (consentBox) {
    consentBox.addEventListener('change', function () {
      sendBtn.disabled = !consentBox.checked;
    });
  }
  initLegalPopup();

  function showStepCode() {
    document.getElementById('gate-step-details').style.display = 'none';
    document.getElementById('gate-step-code').style.display = 'block';
    var codeInput = document.getElementById('gate-code');
    if (codeInput) codeInput.focus();
  }

  // Same allowlist as index.html's own inline check — only a same-site
  // "somepage.html" (optionally with a query string) is ever accepted.
  function safeRedirectTarget(fallback) {
    var params = new URLSearchParams(window.location.search);
    var dest = params.get('redirect');
    if (!dest || !/^[a-zA-Z0-9_-]+\.html(\?[^\s]*)?$/.test(dest)) return fallback;
    return dest;
  }

  function unlockSite(visitorToken) {
    gateSetCookie('pavnika_verified', visitorToken || '1', 90);
    gateSetCookie('pavnika_email', encodeURIComponent(gateEmail), 90);
    window.location.href = safeRedirectTarget('home.html');
  }

  function sendCode() {
    var email = document.getElementById('gate-email').value.trim();
    var errorEl = document.getElementById('gate-error-1');
    errorEl.textContent = '';

    var consentBox = document.getElementById('gate-consent-checkbox');
    if (consentBox && !consentBox.checked) {
      errorEl.textContent = 'Please agree to the Terms & Conditions and Privacy & Cookies Policy to continue.';
      return;
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errorEl.textContent = 'Please enter a valid email address.';
      return;
    }

    sendBtn.disabled = true;
    sendBtn.textContent = 'Sending...';

    fetch('/.netlify/functions/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, marketingOptIn: !!((document.getElementById('gate-offers-checkbox') || {}).checked), deviceId: getDeviceId() })
    })
      .then(function (res) {
        return res.json().then(function (data) { return { ok: res.ok, data: data }; });
      })
      .then(function (result) {
        if (!result.ok) {
          errorEl.textContent = result.data.error || 'Something went wrong. Please try again.';
          return;
        }
        gateEmail = email;
        if (result.data.alreadyVerified) {
          unlockSite(result.data.visitorToken);
          return;
        }
        showStepCode();
      })
      .catch(function () {
        errorEl.textContent = 'Network error. Please check your connection and try again.';
      })
      .finally(function () {
        sendBtn.disabled = false;
        sendBtn.textContent = 'Send Verification Code';
      });
  }

  function verifyCode() {
    var code = document.getElementById('gate-code').value.trim();
    var errorEl = document.getElementById('gate-error-2');
    errorEl.textContent = '';

    if (!code || code.length !== 4) {
      errorEl.textContent = 'Please enter the 4-digit code.';
      return;
    }

    verifyBtn.disabled = true;
    verifyBtn.textContent = 'Verifying...';

    fetch('/.netlify/functions/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: gateEmail, code: code, marketingOptIn: !!((document.getElementById('gate-offers-checkbox') || {}).checked), deviceId: getDeviceId() })
    })
      .then(function (res) {
        return res.json().then(function (data) { return { ok: res.ok, data: data }; });
      })
      .then(function (result) {
        if (!result.ok) {
          errorEl.textContent = result.data.error || 'Incorrect code. Please try again.';
          return;
        }
        unlockSite(result.data.visitorToken);
      })
      .catch(function () {
        errorEl.textContent = 'Network error. Please check your connection and try again.';
      })
      .finally(function () {
        verifyBtn.disabled = false;
        verifyBtn.textContent = 'Verify & Enter';
      });
  }

  sendBtn.addEventListener('click', sendCode);
  verifyBtn.addEventListener('click', verifyCode);
  document.getElementById('gate-code').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') verifyCode();
  });
  document.getElementById('gate-email').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') sendCode();
  });
  resendBtn.addEventListener('click', function () {
    resendBtn.disabled = true;
    resendBtn.textContent = 'Sending...';
    fetch('/.netlify/functions/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: gateEmail, deviceId: getDeviceId() })
    })
      .finally(function () {
        setTimeout(function () {
          resendBtn.disabled = false;
          resendBtn.textContent = 'Resend code';
        }, 3000);
      });
  });
}

/* ---------- Reviews marquee (About page) ---------- */
function initReviewsMarquee() {
  var track = document.getElementById('reviews-track');
  if (!track) return;

  // Deferred until the Word of Mouth section is about to scroll into
  // view, same reasoning as the video grid below: reviews.json is
  // ~1.5MB, and was previously fetched unconditionally on every home
  // page load even though this section sits well below the fold.
  // rootMargin starts the fetch ~600px early so it's already loaded
  // (or loading) by the time the section is actually visible.
  var womSection = document.querySelector('.wom-section') || track;
  if ('IntersectionObserver' in window) {
    var reviewsObserver = new IntersectionObserver(function (entries) {
      if (entries.some(function (e) { return e.isIntersecting; })) {
        reviewsObserver.disconnect();
        loadReviews();
      }
    }, { rootMargin: '600px 0px' });
    reviewsObserver.observe(womSection);
  } else {
    loadReviews();
  }

  function starString(n) {
    var count = Math.max(0, Math.min(5, parseInt(n, 10) || 0));
    var filled = '';
    for (var i = 0; i < count; i++) filled += '\u2605';
    for (var i = count; i < 5; i++) filled += '\u2606';
    return filled;
  }

  function initials(name) {
    var parts = String(name || '?').trim().split(/\s+/);
    var chars = parts.slice(0, 2).map(function (p) { return p.charAt(0).toUpperCase(); });
    return chars.join('');
  }

  function buildFallbackAvatar(name) {
    var fallback = document.createElement('div');
    fallback.className = 'review-avatar-fallback';
    fallback.textContent = initials(name);
    return fallback;
  }

  function buildCard(r) {
    var card = document.createElement('div');
    card.className = 'review-card';

    var stars = document.createElement('div');
    stars.className = 'review-stars';
    stars.textContent = starString(r.stars);
    card.appendChild(stars);

    if (r.quote && r.quote.trim()) {
      var quote = document.createElement('p');
      quote.className = 'review-quote';
      quote.textContent = '\u201C' + r.quote.trim() + '\u201D';
      card.appendChild(quote);
    }

    var who = document.createElement('div');
    who.className = 'review-who';

    if (r.photo) {
      var img = document.createElement('img');
      img.className = 'review-avatar';
      img.src = r.photo;
      img.alt = r.name || '';
      img.loading = 'lazy';
      img.addEventListener('error', function () {
        who.replaceChild(buildFallbackAvatar(r.name), img);
      });
      who.appendChild(img);
    } else {
      who.appendChild(buildFallbackAvatar(r.name));
    }

    var name = document.createElement('span');
    name.className = 'review-name';
    name.textContent = r.name || '';
    who.appendChild(name);

    card.appendChild(who);
    return card;
  }

  function loadReviews() {
    fetch('assets/reviews/reviews.json')
    .then(function (res) { return res.ok ? res.json() : []; })
    .then(function (reviews) {
      if (!reviews || !reviews.length) return;
      var frag = document.createDocumentFragment();
      // Duplicate the list so the marquee track can loop seamlessly.
      reviews.concat(reviews).forEach(function (r) {
        frag.appendChild(buildCard(r));
      });
      track.innerHTML = '';
      track.appendChild(frag);

      // Smooth expand/collapse via a measured max-height transition —
      // -webkit-line-clamp (the old approach) can't animate at all, so
      // both expanding and collapsing used to snap instantly.
      track.querySelectorAll('.review-card').forEach(function (card) {
        var quoteEl = card.querySelector('.review-quote');
        if (!quoteEl) return;

        // Measure the natural 4-line height using a temporary clamp —
        // only for this one measurement, not the ongoing visual state.
        quoteEl.style.display = '-webkit-box';
        quoteEl.style.webkitLineClamp = '4';
        quoteEl.style.webkitBoxOrient = 'vertical';
        var collapsedHeight = quoteEl.getBoundingClientRect().height;
        quoteEl.style.display = 'block';
        quoteEl.style.webkitLineClamp = '';
        var fullHeight = quoteEl.scrollHeight;
        quoteEl.style.display = '';
        quoteEl.style.webkitLineClamp = '';
        quoteEl.style.maxHeight = collapsedHeight + 'px';

        if (fullHeight > collapsedHeight + 2) {
          card.classList.add('has-overflow');
          quoteEl.dataset.collapsedHeight = collapsedHeight;
          quoteEl.dataset.fullHeight = fullHeight;
          var moreBtn = document.createElement('button');
          moreBtn.type = 'button';
          moreBtn.className = 'review-read-more';
          moreBtn.textContent = 'Read more';
          moreBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            var expanded = card.classList.toggle('is-expanded');
            quoteEl.style.maxHeight = (expanded ? fullHeight : collapsedHeight) + 'px';
            moreBtn.textContent = expanded ? 'Show less' : 'Read more';
            if (expanded) {
              scheduleReviewAutoRevert();
            } else if (activeReviewRevertTimer) {
              clearTimeout(activeReviewRevertTimer); // manually collapsed — no need to auto-revert it later
              activeReviewRevertTimer = null;
            }
          });
          quoteEl.insertAdjacentElement('afterend', moreBtn);
        } else {
          quoteEl.style.maxHeight = ''; // short enough already — don't constrain it at all
        }
      });

      // No onDragStart here (unlike the tile marquees): an expanded
      // review should only ever close via its own auto-revert timer or
      // an explicit "Show less" tap — dragging the reviews row itself
      // no longer collapses it either, matching the page-scroll
      // behavior above for the same reason (reading a review may mean
      // moving the row, not just the page, to see the rest of it).
      var marqueeEl = document.querySelector('.reviews-marquee');
      if (marqueeEl) initDraggableMarquee(marqueeEl, track, { speed: 0.35, reverse: true });
    })
    .catch(function () { /* silently do nothing if the manifest can't be read */ });
  }
}

/* ---------- Homepage: hero banner carousel ----------
   Reads assets/banners/banners.json — a fixed array of 5 slots, each
   { image, mobileImage, link, hideText }. A slot with an empty "image"
   is unassigned and is skipped entirely (no blank banner is shown).
   Displays the assigned slides full-width at the top of the page,
   auto-rotating with a crossfade if there's more than one, and links
   each slide through to its "link" (or Collections by default).
   Slot assignment (which of the 5 has which image) is managed from
   the admin panel's Banners tab. */
// Banner text-readability shade, chosen per slide in admin:
// 'light' (cream, default), 'dark' (burgundy) or 'none'.
function heroFadeMode(b) {
  if (!b) return 'light';
  if (b.fade === 'dark' || b.fade === 'none') return b.fade;
  if (b.fade === false) return 'none';
  return 'light';
}

function initHeroBannerCarousel() {
  var wrap = document.getElementById('hero-banner');
  if (!wrap) return;

  var FOLDER = 'assets/banners/';
  var DEFAULT_LINK = 'collections.html';
  // Declared up front (not just inside the success branch) so the
  // no-banners and fetch-failure paths below can both reach it to reveal
  // the static fallback copy -- see the "opacity: 0" comment on
  // .hero-banner-text in style.css for why that reveal is needed at all.
  var pinnedEl = document.getElementById('hero-banner-pinned');

  // home.html starts this download in <head> (window.__bannersP) so the
  // first banner image can be preloaded long before this script runs;
  // fall back to a normal fetch if that early request isn't there.
  var bannersReq = window.__bannersP ||
    fetch(FOLDER + 'banners.json').then(function (res) { return res.ok ? res.json() : []; });
  bannersReq
    .then(function (allSlots) {
      var banners = (allSlots || []).filter(function (b) { return b && b.image; });
      if (!banners.length) {
        // No banner images configured at all -- nothing will call
        // syncClickHref to decide text visibility, so reveal the static
        // fallback copy here instead of leaving it hidden forever.
        if (pinnedEl) pinnedEl.classList.add('text-ready');
        return;
      }

      var slidesHTML = banners.map(function (b, i) {
        var imgClass = b.mobileImage ? ' class="has-mobile-art"' : '';
        // <picture> lets the browser swap automatically: the portrait
        // mobile artwork below 880px, the wide desktop artwork above —
        // including live on window resize / rotation.
        // Only the FIRST banner is fetched straight away (high priority).
        // The others carry data-* attributes and are switched on by
        // loadRestOfBanners() below once the first one has arrived, so
        // they never compete with it for bandwidth on a slow phone.
        var first = i === 0;
        var mobileSource = b.mobileImage
          ? '<source media="(max-width: 880px)" ' + (first ? 'srcset' : 'data-srcset') + '="' + FOLDER + b.mobileImage + '">'
          : '';
        return (
          '<div class="hero-banner-slide' + (first ? ' is-active' : '') + ((!b.hideText && heroFadeMode(b) === 'light') ? ' has-fade' : '') + ((!b.hideText && heroFadeMode(b) === 'dark') ? ' has-dark' : '') + '">' +
            '<picture>' + mobileSource +
              '<img ' + (first ? 'src="' + FOLDER + b.image + '" fetchpriority="high" decoding="async"' : 'data-src="' + FOLDER + b.image + '"') + imgClass + ' alt="Pavnika by Saranya featured banner">' +
            '</picture>' +
          '</div>'
        );
      }).join('');

      var dotsHTML = banners.length > 1
        ? '<div class="hero-banner-dots">' + banners.map(function (_, i) {
            return '<span class="' + (i === 0 ? 'is-active' : '') + '"></span>';
          }).join('') + '</div>'
        : '';

      var navHTML = banners.length > 1
        ? '<div class="hero-banner-nav">' +
            '<button type="button" class="hero-banner-nav-btn" data-dir="-1" aria-label="Previous banner"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg></button>' +
            '<button type="button" class="hero-banner-nav-btn" data-dir="1" aria-label="Next banner"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg></button>' +
          '</div>'
        : '';

      wrap.innerHTML = slidesHTML + dotsHTML + navHTML;

      // Start the remaining banners downloading (see comment above) --
      // right after the first one finishes, or after 2.5s at most.
      var restLoaded = false;
      function loadRestOfBanners() {
        if (restLoaded) return;
        restLoaded = true;
        wrap.querySelectorAll('source[data-srcset]').forEach(function (el) {
          el.setAttribute('srcset', el.getAttribute('data-srcset'));
          el.removeAttribute('data-srcset');
        });
        wrap.querySelectorAll('img[data-src]').forEach(function (el) {
          el.setAttribute('src', el.getAttribute('data-src'));
          el.removeAttribute('data-src');
        });
      }
      var firstImg = wrap.querySelector('.hero-banner-slide img');
      if (firstImg && !firstImg.complete) {
        firstImg.addEventListener('load', function () { setTimeout(loadRestOfBanners, 300); });
        firstImg.addEventListener('error', loadRestOfBanners);
        setTimeout(loadRestOfBanners, 2500);
      } else {
        setTimeout(loadRestOfBanners, 300);
      }

      // Desktop-only clickable layer over the right half of the banner
      // (the image area beyond the text column). Its href always points
      // to the ACTIVE slide's admin-configured link, falling back to
      // Collections. Hidden on mobile via CSS.
      var clickLink = document.createElement('a');
      clickLink.className = 'hero-banner-click';
      clickLink.setAttribute('aria-label', 'Open this banner\'s collection');
      // The wording in home.html is the fallback for any slot that
      // hasn't had custom copy entered in admin, so existing banners
      // keep working unchanged.
      var copyEl = document.querySelector('.hero-copy');
      var eyebrowEl = document.querySelector('.hero-copy .eyebrow');
      var headingEl = document.querySelector('.hero-copy h1');
      var ledeEl = document.querySelector('.hero-copy .lede');
      // The visible "View Collections" button in the text column is a
      // SEPARATE element from .hero-banner-click above -- that invisible
      // layer only covers the image area to the right of the text (see
      // its CSS comment), so without this the button stayed hardcoded to
      // Collections regardless of what a slide's admin-configured link
      // was, even though clicking the banner image itself correctly
      // honoured it. Both now follow the same active-slide link.
      var ctaBtnEl = document.querySelector('.hero-copy .btn-row .btn-primary');
      var defaultEyebrow = eyebrowEl ? eyebrowEl.textContent : '';
      var defaultHeading = headingEl ? headingEl.textContent : '';
      var defaultLede = ledeEl ? ledeEl.textContent : '';
      var copySwapTimer = null;

      function applyCopy(slot) {
        if (eyebrowEl) eyebrowEl.textContent = slot.eyebrow || defaultEyebrow;
        if (headingEl) headingEl.textContent = slot.heading || defaultHeading;
        if (ledeEl) ledeEl.textContent = slot.description || defaultLede;
      }

      function syncClickHref(i, animate) {
        var resolvedLink = (banners[i] && banners[i].link) || DEFAULT_LINK;
        clickLink.href = resolvedLink;
        if (ctaBtnEl) ctaBtnEl.href = resolvedLink;
        // Per-banner "hide text" mode (admin checkbox): fade the text +
        // buttons out with the same 1s ease the slides use, and let the
        // click layer cover the WHOLE banner instead of the right half.
        // "text-ready" is what actually reveals the copy at all (it
        // starts at opacity:0 in CSS) -- toggling both together here
        // means a hideText banner never gets revealed in the first
        // place, rather than flashing on and fading out.
        var hide = !!(banners[i] && banners[i].hideText);
        if (pinnedEl) {
          pinnedEl.classList.toggle('text-hidden', hide);
          pinnedEl.classList.toggle('text-ready', !hide);
          pinnedEl.classList.toggle('tone-dark', !hide && heroFadeMode(banners[i]) === 'dark');
        }

        var slot = banners[i] || {};
        var nextEyebrow = slot.eyebrow || defaultEyebrow;
        var nextHeading = slot.heading || defaultHeading;
        var nextLede = slot.description || defaultLede;
        var unchanged = eyebrowEl && headingEl &&
          eyebrowEl.textContent === nextEyebrow &&
          headingEl.textContent === nextHeading &&
          (!ledeEl || ledeEl.textContent === nextLede);

        // No animation on first paint, and none when consecutive slides
        // share the same wording — fading identical text out and back in
        // would just look like a flicker.
        if (!animate || !copyEl || unchanged) {
          applyCopy(slot);
          return;
        }

        clearTimeout(copySwapTimer); // a fast click-through shouldn't leave it stuck faded out
        copyEl.classList.add('copy-swapping');
        copySwapTimer = setTimeout(function () {
          applyCopy(slot);
          copyEl.classList.remove('copy-swapping');
        }, 450); // matches the CSS fade duration, so the swap lands while invisible
      }
      syncClickHref(0);
      wrap.appendChild(clickLink);

      if (banners.length > 1) {
        var slides = wrap.querySelectorAll('.hero-banner-slide');
        var dots = wrap.querySelectorAll('.hero-banner-dots span');
        var idx = 0;
        var timer = null;

        // Each slot can set its own duration in admin. Blank falls back
        // to the original behaviour: 3s on the first banner, 5s after.
        function durationFor(i) {
          var secs = Number(banners[i] && banners[i].seconds);
          if (secs > 0) return Math.min(Math.max(secs, 1), 60) * 1000;
          return i === 0 ? 3000 : 5000;
        }

        function showSlide(newIdx) {
          loadRestOfBanners(); // a manual click before the timer must never land on an unloaded slide
          slides[idx].classList.remove('is-active');
          dots[idx].classList.remove('is-active');
          idx = (newIdx + slides.length) % slides.length;
          slides[idx].classList.add('is-active');
          dots[idx].classList.add('is-active');
          syncClickHref(idx, true);
        }

        function scheduleNext() {
          clearTimeout(timer);
          timer = setTimeout(function () {
            showSlide(idx + 1);
            scheduleNext();
          }, durationFor(idx));
        }

        wrap.querySelectorAll('.hero-banner-nav-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            showSlide(idx + parseInt(btn.getAttribute('data-dir'), 10));
            scheduleNext(); // manual navigation resets the auto-advance timer
          });
        });

        scheduleNext();

        // Scrolling down about a third of the banner on the first slide
        // moves on to the second one (once per visit to the top of the
        // page; scrolling back to the top re-arms it).
        var scrollAdvanced = false;
        window.addEventListener('scroll', function () {
          var y = window.pageYOffset || document.documentElement.scrollTop || 0;
          if (y < 20) { scrollAdvanced = false; return; }
          if (scrollAdvanced || idx !== 0) return;
          var heroH = pinnedEl ? pinnedEl.offsetHeight : 500;
          if (y >= heroH / 3) {
            scrollAdvanced = true;
            showSlide(1);
            scheduleNext();
          }
        }, { passive: true });
      }
    })
    .catch(function () {
      // banners.json couldn't be read at all -- reveal the static
      // fallback copy rather than leaving it hidden forever (it starts
      // at opacity:0 so a hideText first banner doesn't flash).
      if (pinnedEl) pinnedEl.classList.add('text-ready');
    });
}

/* ---------- FAQ accordion ---------- */
function initFaqAccordion() {
  var items = document.querySelectorAll('.faq-item');
  if (!items.length) return;

  items.forEach(function (item) {
    var question = item.querySelector('.faq-question');
    var answer = item.querySelector('.faq-answer');
    question.addEventListener('click', function () {
      var isOpen = item.classList.contains('is-open');
      items.forEach(function (other) {
        other.classList.remove('is-open');
        other.querySelector('.faq-answer').style.maxHeight = null;
      });
      if (!isOpen) {
        item.classList.add('is-open');
        answer.style.maxHeight = answer.scrollHeight + 'px';
      }
    });
  });
}

/* ---------- Account menu (top-right dropdown) ---------- */
function refreshAccountMenuDisplay() {
  var emailEl = document.getElementById('account-email');
  var logoutBtn = document.getElementById('account-logout');
  var unlockBtn = document.getElementById('account-unlock');

  var email = gateGetCookie('pavnika_email');
  var decodedEmail = email ? decodeURIComponent(email) : '';
  if (emailEl) {
    emailEl.textContent = decodedEmail || 'Guest';
  }
  // Logout only makes sense once actually verified; Get Full Access
  // only makes sense while still a guest — each replaces the other
  // depending on which state the visitor is in.
  if (logoutBtn) logoutBtn.style.display = decodedEmail ? '' : 'none';
  if (unlockBtn) unlockBtn.style.display = decodedEmail ? 'none' : '';
  // My Account is personal order history, so it's only meaningful once
  // verified — showing it to a guest would just lead to a sign-in
  // prompt with nothing behind it.
  var accountLink = document.getElementById('account-my-account');
  if (accountLink) accountLink.style.display = decodedEmail ? 'block' : 'none';
  // The mobile burger-menu Logout link follows the same rule.
  var navLogout = document.getElementById('nav-logout-link');
  if (navLogout) navLogout.style.display = decodedEmail ? '' : 'none';
}

function initAccountMenu() {
  var accountBtn = document.getElementById('nav-account-btn');
  var dropdown = document.getElementById('account-dropdown');
  var logoutBtn = document.getElementById('account-logout');
  var unlockBtn = document.getElementById('account-unlock');
  if (!accountBtn || !dropdown) return;

  refreshAccountMenuDisplay();

  var email = gateGetCookie('pavnika_email');
  var decodedEmail = email ? decodeURIComponent(email) : '';
  if (decodedEmail === 'pavnikabysaranya@gmail.com') {
    var adminLink = document.createElement('a');
    adminLink.href = 'admin.html';
    adminLink.className = 'account-admin-link';
    adminLink.textContent = 'Admin Panel';
    dropdown.insertBefore(adminLink, dropdown.querySelector('.account-divider'));
  }

  accountBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    dropdown.classList.toggle('is-open');
  });

  document.addEventListener('click', function (e) {
    if (!dropdown.contains(e.target) && e.target !== accountBtn) {
      dropdown.classList.remove('is-open');
    }
  });

  if (logoutBtn) {
    logoutBtn.addEventListener('click', function () {
      gateSetCookie('pavnika_verified', '', -1);
      gateSetCookie('pavnika_email', '', -1);
      window.location.href = 'index.html';
    });
  }

  if (unlockBtn) {
    unlockBtn.addEventListener('click', function () {
      dropdown.classList.remove('is-open');
      showGateOverlay('dim', function () {}, 'Verify your email to sync your cart and wishlist across all your devices, and check out when you\u2019re ready.');
    });
  }

  // Mobile: the account icon is hidden, so Logout lives in the burger
  // dropdown instead (inserted before the Book Appointment pill).
  var mainNav = document.querySelector('nav.main-nav');
  if (mainNav && !document.getElementById('nav-logout-link')) {
    var lg = document.createElement('a');
    lg.href = '#';
    lg.id = 'nav-logout-link';
    lg.className = 'nav-logout-link';
    lg.textContent = 'Logout';
    lg.addEventListener('click', function (e) {
      e.preventDefault();
      gateSetCookie('pavnika_verified', '', -1);
      gateSetCookie('pavnika_email', '', -1);
      window.location.href = 'index.html';
    });
    var cta = mainNav.querySelector('.nav-cta');
    if (cta) mainNav.insertBefore(lg, cta);
    else mainNav.appendChild(lg);
    refreshAccountMenuDisplay(); // hide it straight away for guests
  }

  // Close the profile dropdown as soon as the page scrolls (like the burger menu).
  window.addEventListener('scroll', function () {
    dropdown.classList.remove('is-open');
  }, { passive: true });

  // Coming back to this page (browser Back / cached restore) must never show
  // the dropdown still open; also close it the moment My Account is tapped.
  window.addEventListener('pageshow', function () { dropdown.classList.remove('is-open'); });
  var myAcc = document.getElementById('account-my-account');
  if (myAcc) myAcc.addEventListener('click', function () { dropdown.classList.remove('is-open'); });
}

/* My Account page: Back button */
(function () {
  document.addEventListener('DOMContentLoaded', function () {
    var back = document.getElementById('acct-back');
    if (!back) return;
    back.addEventListener('click', function (e) {
      var sameSite = false;
      try { sameSite = document.referrer && new URL(document.referrer).origin === location.origin; } catch (err) {}
      if (sameSite && history.length > 1) { e.preventDefault(); history.back(); }
    });
  });
})();

/* ---------- Site-wide saree search (frosted-glass panel) ---------- */
function initSearchPanel() {
  var searchBtn = document.getElementById('nav-search-btn');
  var panel = document.getElementById('search-panel');
  var closeBtn = document.getElementById('search-close');
  var input = document.getElementById('search-input');
  var resultsWrap = document.getElementById('search-results');
  var emptyMsg = document.getElementById('search-empty');
  if (!searchBtn || !panel) return;

  function openPanel() {
    var header = document.querySelector('.site-header');
    var top = header ? header.getBoundingClientRect().bottom : 0;
    panel.style.top = top + 'px';
    panel.classList.add('is-open');
    updateBodyScrollLock();
    setTimeout(function () { input.focus(); }, 50);
  }

  function closePanel() {
    panel.classList.remove('is-open');
    updateBodyScrollLock();
    input.value = '';
    resultsWrap.innerHTML = '';
    emptyMsg.style.display = 'none';
  }

  searchBtn.addEventListener('click', openPanel);
  closeBtn.addEventListener('click', closePanel);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && panel.classList.contains('is-open')) closePanel();
  });

  function renderResults(query) {
    if (typeof window.PRODUCTS === 'undefined') return;
    var q = query.trim().toLowerCase();
    resultsWrap.innerHTML = '';
    if (!q) {
      emptyMsg.style.display = 'none';
      return;
    }

    var fields = ['id', 'baseId', 'design', 'type', 'sareeType', 'pattern', 'series', 'category', 'colour', 'note'];
    var seenGroups = {};
    var matches = window.PRODUCTS.filter(function (p) {
      if (p.sold) return false;
      var hit = fields.some(function (f) {
        return p[f] && String(p[f]).toLowerCase().indexOf(q) !== -1;
      });
      if (!hit) return false;
      // Jewellery size families (BR002-24, BR002-26...) show as ONE row.
      if (p.baseId) {
        if (seenGroups[p.baseId]) return false;
        seenGroups[p.baseId] = true;
      }
      return true;
    }).slice(0, 30);

    emptyMsg.style.display = matches.length ? 'none' : 'block';

    matches.forEach(function (p) {
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'search-result-row';

      var isSaree = (p.department || 'saree') === 'saree';
      var img = document.createElement('img');
      img.src = p.image;
      img.alt = p.design || p.type || p.id;
      row.appendChild(img);

      var info = document.createElement('div');
      info.className = 'search-result-info';
      var title = document.createElement('span');
      title.className = 'r-design';
      title.textContent = isSaree
        ? p.design + ' — ' + p.id
        : (p.type || p.category || 'Jewellery') + ' — ' + (p.baseId || p.id);
      var meta = document.createElement('span');
      meta.className = 'r-meta';
      meta.textContent = isSaree
        ? p.type + ' · ' + p.pattern + ' · ' + seriesTitleCase(p.series)
        : [p.colour, p.note].filter(Boolean).join(' · ') || 'Jewellery & Accessories';
      info.appendChild(title);
      info.appendChild(meta);
      row.appendChild(info);

      row.addEventListener('click', function () {
        var query = input.value.trim();
        var dest = isSaree ? 'collections.html' : 'jewellery-accessories.html';
        window.location.href = dest + '?q=' + encodeURIComponent(query) + '&open=' + encodeURIComponent(p.id);
      });

      resultsWrap.appendChild(row);
    });
  }

  input.addEventListener('input', function () { renderResults(input.value); });
}

/* ---------- Legal popup on the login page ----------
   Fetches the real Terms & Conditions / Privacy & Cookies Policy pages
   and shows just their content inline, in a frosted-glass popup, so a
   visitor can read them without leaving the login screen. Reads from
   the actual pages rather than duplicating their text, so there's only
   ever one place the content needs to be kept up to date. */
function initLegalPopup() {
  var popup = document.getElementById('legal-popup');
  var popupBody = document.getElementById('legal-popup-body');
  var closeBtn = document.getElementById('legal-popup-close');
  if (!popup) return;

  var cache = {};

  function openPopup(page) {
    popup.classList.add('is-open');
    popupBody.innerHTML = '<p style="text-align:center; opacity:0.7;">Loading…</p>';

    if (cache[page]) {
      popupBody.innerHTML = cache[page];
      return;
    }

    fetch(page)
      .then(function (res) { return res.text(); })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var content = doc.querySelector('.legal-content');
        var inner = content ? content.innerHTML : '<p>Sorry, this couldn\'t be loaded right now.</p>';
        cache[page] = inner;
        popupBody.innerHTML = inner;
      })
      .catch(function () {
        popupBody.innerHTML = '<p>Sorry, this couldn\'t be loaded right now. Please try again.</p>';
      });
  }

  function closePopup() {
    popup.classList.remove('is-open');
  }

  document.querySelectorAll('.gate-legal-link').forEach(function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
      openPopup(link.getAttribute('data-page'));
    });
  });

  closeBtn.addEventListener('click', closePopup);
  popup.addEventListener('click', function (e) { if (e.target === popup) closePopup(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && popup.classList.contains('is-open')) closePopup();
  });
}

/* ---------- Cart drawer (site-wide) ----------
   Cart contents live in localStorage as a simple list of saree IDs —
   since every saree is a one-off piece, quantity is always 1 per item,
   so the cart is really just a set of IDs, not a quantity-per-item cart.
   Actual checkout isn't wired to a payment provider yet, so the drawer's
   checkout button sends the cart as a WhatsApp message for now — this
   keeps the feature fully useful on its own before online payment
   (a future phase) is added. */
var CART_STORAGE_KEY = 'pavnika_cart';
var WISHLIST_STORAGE_KEY = 'pavnika_wishlist';

// In-memory cache — the single source of truth once populated, so
// cartGetItems()/wishlistGetItems() can stay synchronous (dozens of
// existing call sites throughout this file expect an instant array
// back, not a Promise). Populated from Supabase for a verified
// visitor, or from localStorage for a guest — see
// initCartWishlistSync() below, called once at page load.
var _cartCache = null;
var _wishlistCache = null;

// Stage 2 of the general "quantity" capability: the cart now carries a
// qty per line instead of being purely a set of IDs. This is a data-model
// change only -- nothing customer-facing changes yet, because nothing
// can set qty above 1 until the Stage 3 picker UI exists.
//
// Storage shape is now an array of {id, qty} objects, but this reads
// an older plain array-of-ID-strings shape too (what every existing
// cart in the wild already has), treating each bare string as qty 1 --
// so nobody's cart is disturbed by this upgrade.
function normalizeCartLines(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map(function (entry) {
    if (typeof entry === 'string') return { id: entry, qty: 1 };
    if (entry && typeof entry === 'object' && entry.id) {
      var q = parseInt(entry.qty, 10);
      return { id: entry.id, qty: (q > 0 ? q : 1) };
    }
    return null;
  }).filter(Boolean);
}

// Returns the full [{id, qty}] cart. Nothing outside this file's own
// cart functions needs this yet (Stage 3's picker UI will), but it's
// the one true source cartGetItems()/cartSaveItems() are built on top
// of below, so qty survives round-trips through the many existing
// call sites that only deal in flat ID arrays.
function cartGetLines() {
  if (_cartCache !== null) return _cartCache;
  try {
    var raw = localStorage.getItem(CART_STORAGE_KEY);
    _cartCache = normalizeCartLines(raw ? JSON.parse(raw) : []);
  } catch (e) {
    _cartCache = [];
  }
  return _cartCache;
}

// Remembers when the cart last really changed (an item or a quantity),
// for the "your selection is waiting" reminder popup.
function cartSignature(lines) {
  return (lines || []).map(function (l) { return l.id + ':' + l.qty; }).sort().join('|');
}
function cartSaveLines(lines) {
  try {
    var prevSig = cartSignature(cartGetLines());
    if (prevSig !== cartSignature(lines)) localStorage.setItem('pavnika_cart_changed', String(Date.now()));
  } catch (e) { /* ignore */ }
  _cartCache = lines;
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(lines));
  } catch (e) { /* ignore storage errors (e.g. private browsing) */ }
}

// Returns the qty currently stored for an id, or 0 if it's not in the
// cart at all. Not used by anything yet -- ready for Stage 3.
function cartGetQty(id) {
  var line = cartGetLines().filter(function (l) { return l.id === id; })[0];
  return line ? line.qty : 0;
}

// Backward-compatible view: a flat array of IDs, exactly what every
// existing call site (dozens of them, across this file) already
// expects from cartGetItems().
function cartGetItems() {
  return cartGetLines().map(function (l) { return l.id; });
}

// Backward-compatible setter: existing call sites pass a flat array of
// IDs (e.g. ids.concat([newId]) when adding, or ids.filter(...) when
// removing). This preserves each id's already-known qty rather than
// resetting it to 1 on every save that happens to go through the old
// flat-array path.
function cartSaveItems(ids) {
  var existingQtyById = {};
  cartGetLines().forEach(function (l) { existingQtyById[l.id] = l.qty; });
  cartSaveLines(ids.map(function (id) {
    return { id: id, qty: existingQtyById[id] || 1 };
  }));
}

function wishlistGetItems() {
  if (_wishlistCache !== null) return _wishlistCache;
  try {
    var raw = localStorage.getItem(WISHLIST_STORAGE_KEY);
    var ids = raw ? JSON.parse(raw) : [];
    return Array.isArray(ids) ? ids : [];
  } catch (e) {
    return [];
  }
}

function wishlistSaveItems(ids) {
  _wishlistCache = ids;
  try {
    localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(ids));
  } catch (e) { /* ignore storage errors (e.g. private browsing) */ }
}

// Loads the cart & wishlist once at startup. With a valid visitor
// token (verified within the last 90 days), pulls both from
// Supabase — this is what makes them follow a person across devices
// instead of staying stuck on whichever device they were added from.
// Without one (not yet verified, or a pre-existing cookie from before
// this feature), falls back to whatever's already in localStorage,
// unchanged from how this always worked — browsing and adding to
// cart still works before someone verifies, it just won't follow
// them to another device until they do.
var CART_LAST_SYNCED_KEY = 'pavnika_cart_last_synced';
var WISHLIST_LAST_SYNCED_KEY = 'pavnika_wishlist_last_synced';

function getLastSynced(storageKey) {
  try {
    var raw = localStorage.getItem(storageKey);
    var ids = raw ? JSON.parse(raw) : [];
    return Array.isArray(ids) ? ids : [];
  } catch (e) {
    return [];
  }
}
function saveLastSynced(storageKey, ids) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(ids));
  } catch (e) { /* ignore storage errors (e.g. private browsing) */ }
}

// The previous version of this treated "anything local the server
// doesn't have" as something to defend and push back up — which
// seemed right for a brand-new device syncing for the first time, but
// broke badly for a second, subtler case: a device that's had the
// SAME stale item sitting untouched in localStorage since before it
// was deliberately removed somewhere else. That device never touched
// its own cart, so it has no real "new" intent to defend — it should
// just adopt whatever the server says, including deletions.
//
// The fix: remember what each device last knew to be true (a "last
// synced" snapshot, kept separately from the live cache). Only items
// that are in the CURRENT local list but weren't in that snapshot are
// genuinely new, unpushed additions from this device — everything
// else defers entirely to the server, deletions included.
function syncCartFromServer(token) {
  return fetch('/.netlify/functions/get-cart', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorToken: token })
  })
    .then(function (res) { return res.json(); })
    .then(function (data) {
      // Stage 2: the server now returns [{id, qty}] lines instead of
      // a flat array of IDs. Still accepts a plain array of ID
      // strings too (normalizeCartLines treats those as qty 1), so
      // this keeps working even if get-cart.js is ever rolled back.
      var serverLines = normalizeCartLines(Array.isArray(data.items) ? data.items : []);
      var currentLines = cartGetLines();
      var currentLocal = currentLines.map(function (l) { return l.id; });
      var lastSynced = getLastSynced(CART_LAST_SYNCED_KEY);

      // The "what's new on this device" diff is still decided purely
      // by ID, exactly as before -- qty doesn't change which items
      // count as added/removed, only what gets carried along with them.
      var addedByThisDevice = currentLocal.filter(function (id) { return lastSynced.indexOf(id) === -1; });
      var removedByThisDevice = lastSynced.filter(function (id) { return currentLocal.indexOf(id) === -1; });

      var qtyById = {};
      currentLines.forEach(function (l) { qtyById[l.id] = l.qty; });

      var newLines = serverLines.slice();
      addedByThisDevice.forEach(function (id) {
        if (newLines.filter(function (l) { return l.id === id; }).length === 0) {
          newLines.push({ id: id, qty: qtyById[id] || 1 });
        }
      });
      newLines = newLines.filter(function (l) { return removedByThisDevice.indexOf(l.id) === -1; });

      cartSaveLines(newLines);
      renderCartDrawer();
      // Same reasoning as the cart drawer above — Checkout may have
      // already rendered from local cache before this sync finished
      // (e.g. an already-verified visitor landing here directly, with
      // items added on a different device since). Re-render quietly if
      // we're on that page; safely does nothing everywhere else.
      if (typeof initCheckoutPage === 'function') initCheckoutPage();

      // Push this device's own genuinely-new additions/removals up —
      // and only mark them as "synced" in our own baseline once those
      // pushes actually confirm with the server, not the moment we
      // merely send them. Marking it synced too early meant a second
      // sync running shortly after (e.g. Checkout's own page load,
      // right after navigating here) could see a server that hadn't
      // received the push yet — and since the baseline already claimed
      // it was synced, it would trust that stale server view instead
      // of re-adding the item, silently losing it.
      var pushes = addedByThisDevice.map(function (id) {
        return fetch('/.netlify/functions/add-to-cart', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitorToken: token, sareeId: id, qty: qtyById[id] || 1 })
        }).catch(function (e) { console.error('could not sync local cart item to server:', e); });
      }).concat(removedByThisDevice.map(function (id) {
        // Defensive re-push: this device's own removals should already
        // have reached the server the moment they happened (see
        // cartRemoveItem), but if that request ever failed silently,
        // this repeats it rather than letting the item quietly reappear.
        return fetch('/.netlify/functions/remove-from-cart', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitorToken: token, sareeId: id })
        }).catch(function (e) { console.error('could not confirm cart removal with server:', e); });
      }));

      return Promise.all(pushes).then(function () {
        saveLastSynced(CART_LAST_SYNCED_KEY, newLines.map(function (l) { return l.id; }));
      });
    })
    .catch(function (e) { console.error('get-cart failed:', e); });
}

function syncWishlistFromServer(token) {
  return fetch('/.netlify/functions/get-wishlist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorToken: token })
  })
    .then(function (res) { return res.json(); })
    .then(function (data) {
      var serverItems = Array.isArray(data.items) ? data.items : [];
      var currentLocal = wishlistGetItems();
      var lastSynced = getLastSynced(WISHLIST_LAST_SYNCED_KEY);

      var addedByThisDevice = currentLocal.filter(function (id) { return lastSynced.indexOf(id) === -1; });
      var removedByThisDevice = lastSynced.filter(function (id) { return currentLocal.indexOf(id) === -1; });

      var newTruth = serverItems.slice();
      addedByThisDevice.forEach(function (id) { if (newTruth.indexOf(id) === -1) newTruth.push(id); });
      newTruth = newTruth.filter(function (id) { return removedByThisDevice.indexOf(id) === -1; });

      wishlistSaveItems(newTruth);
      renderWishlistDrawer();

      var pushes = addedByThisDevice.map(function (id) {
        return fetch('/.netlify/functions/add-to-wishlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitorToken: token, sareeId: id })
        }).catch(function (e) { console.error('could not sync local wishlist item to server:', e); });
      }).concat(removedByThisDevice.map(function (id) {
        return fetch('/.netlify/functions/remove-from-wishlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitorToken: token, sareeId: id })
        }).catch(function (e) { console.error('could not confirm wishlist removal with server:', e); });
      }));

      return Promise.all(pushes).then(function () {
        saveLastSynced(WISHLIST_LAST_SYNCED_KEY, newTruth);
      });
    })
    .catch(function (e) { console.error('get-wishlist failed:', e); });
}

function initCartWishlistSync() {
  var token = getVisitorToken();
  if (!token) {
    cartGetItems(); // just primes the cache from localStorage; guest mode needs no network call
    wishlistGetItems();
    return Promise.resolve();
  }
  return Promise.all([syncCartFromServer(token), syncWishlistFromServer(token)]);
}

// qty is optional and defaults to 1 -- every existing call site still
// calls this with just a product, so nothing about today's behavior
// changes. It's here so Stage 3's picker UI has somewhere to pass the
// quantity the customer actually chose.
function cartAddItem(product, qty) {
  qty = (parseInt(qty, 10) > 0) ? parseInt(qty, 10) : 1;
  var ids = cartGetItems();
  if (ids.indexOf(product.id) === -1) {
    cartSaveLines(cartGetLines().concat([{ id: product.id, qty: qty }]));
    fetch('/.netlify/functions/log-cart-activity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: product.id })
    }).catch(function () {});

    var token = getVisitorToken();
    if (token) {
      fetch('/.netlify/functions/add-to-cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorToken: token, sareeId: product.id, qty: qty })
      }).catch(function (e) { console.error('add-to-cart failed:', e); });
    }
  }
  renderCartDrawer();
  renderWishlistDrawer(); // keep wishlist "View Cart"/"Add to Cart" buttons in sync — the cart can change from several places (cart drawer, this wishlist itself, the saree detail popup), not just the wishlist's own button
}

function cartRemoveItem(id) {
  var ids = cartGetItems().filter(function (x) { return x !== id; });
  cartSaveItems(ids);
  renderCartDrawer();
  renderWishlistDrawer(); // same reasoning as cartAddItem above — this is exactly the path that was going stale (remove via the cart drawer left an already-open/already-rendered wishlist showing "View Cart" for an item no longer in the cart)

  var token = getVisitorToken();
  if (token) {
    fetch('/.netlify/functions/remove-from-cart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorToken: token, sareeId: id })
    }).catch(function (e) { console.error('remove-from-cart failed:', e); });
  }
}

function openCartDrawer() {
  // Mutually exclusive with the wishlist — opening one replaces the
  // other rather than stacking both, which just left whichever was
  // opened first invisible underneath until the second was closed.
  var wishlistOverlay = document.getElementById('wishlist-drawer-overlay');
  if (wishlistOverlay && wishlistOverlay.classList.contains('is-open')) closeWishlistDrawer();

  var overlay = document.getElementById('cart-drawer-overlay');
  if (overlay) overlay.classList.add('is-open');
  updateBodyScrollLock();

  // Catches changes made from another device since this page loaded —
  // opens instantly from whatever's already cached, then quietly
  // updates in place if the server has anything newer.
  var token = getVisitorToken();
  if (token) syncCartFromServer(token);
}

function closeCartDrawer() {
  var overlay = document.getElementById('cart-drawer-overlay');
  if (overlay) overlay.classList.remove('is-open');
  updateBodyScrollLock();
}

// ---------- Wishlist ----------
// Storage now mirrors the cart exactly — see cartGetItems/cartSaveItems
// and initCartWishlistSync above for how the in-memory cache and
// server sync work; wishlistGetItems/wishlistSaveItems are defined
// alongside those, not duplicated here.
function wishlistAddItem(product) {
  var ids = wishlistGetItems();
  if (ids.indexOf(product.id) === -1) {
    wishlistSaveItems(ids.concat([product.id]));

    var token = getVisitorToken();
    if (token) {
      fetch('/.netlify/functions/add-to-wishlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorToken: token, sareeId: product.id })
      }).catch(function (e) { console.error('add-to-wishlist failed:', e); });
    }
  }
  renderWishlistDrawer();
}

function wishlistRemoveItem(id) {
  var ids = wishlistGetItems().filter(function (x) { return x !== id; });
  wishlistSaveItems(ids);
  renderWishlistDrawer();

  var token = getVisitorToken();
  if (token) {
    fetch('/.netlify/functions/remove-from-wishlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorToken: token, sareeId: id })
    }).catch(function (e) { console.error('remove-from-wishlist failed:', e); });
  }
}

function openWishlistDrawer() {
  // Mutually exclusive with the cart — see the matching comment in
  // openCartDrawer.
  var cartOverlay = document.getElementById('cart-drawer-overlay');
  if (cartOverlay && cartOverlay.classList.contains('is-open')) closeCartDrawer();

  var overlay = document.getElementById('wishlist-drawer-overlay');
  renderWishlistDrawer(); // always reflect current cart state the moment it's actually opened, not whatever it happened to show last time it rendered
  if (overlay) overlay.classList.add('is-open');
  updateBodyScrollLock();

  // Same reasoning as openCartDrawer — catches changes made from
  // another device since this page loaded.
  var token = getVisitorToken();
  if (token) syncWishlistFromServer(token);
}

function closeWishlistDrawer() {
  var overlay = document.getElementById('wishlist-drawer-overlay');
  if (overlay) overlay.classList.remove('is-open');
  updateBodyScrollLock();
}

function initWishlistDrawer() {
  var wishlistBtn = document.getElementById('nav-wishlist-btn');
  if (document.getElementById('wishlist-drawer-overlay')) {
    renderWishlistDrawer();
    return;
  }

  var overlay = document.createElement('div');
  overlay.className = 'wishlist-drawer-overlay';
  overlay.id = 'wishlist-drawer-overlay';
  overlay.innerHTML =
    '<div class="wishlist-drawer">' +
      '<div class="wishlist-drawer-header">' +
        '<h3>Your Wishlist</h3>' +
        '<button type="button" class="cart-drawer-close" id="wishlist-drawer-close" aria-label="Close wishlist">&times;</button>' +
        '<button type="button" class="cart-drawer-close-mobile" id="wishlist-drawer-close-mobile" aria-label="Close wishlist">Close</button>' +
      '</div>' +
      '<div class="wishlist-drawer-items" id="wishlist-drawer-items-wrap"></div>' +
    '</div>';
  document.body.appendChild(overlay);

  if (wishlistBtn) wishlistBtn.addEventListener('click', openWishlistDrawer);
  document.getElementById('wishlist-drawer-close').addEventListener('click', closeWishlistDrawer);
  document.getElementById('wishlist-drawer-close-mobile').addEventListener('click', closeWishlistDrawer);
  overlay.addEventListener('click', function (e) { if (e.target === overlay) closeWishlistDrawer(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && overlay.classList.contains('is-open')) closeWishlistDrawer();
  });

  renderWishlistDrawer();
}

function renderWishlistDrawer() {
  var badge = document.getElementById('nav-wishlist-badge');
  var bbBadge = document.getElementById('bb-wishlist-badge');
  var itemsWrap = document.getElementById('wishlist-drawer-items-wrap');

  var ids = wishlistGetItems();
  if (badge) {
    badge.style.display = ids.length ? 'flex' : 'none';
    badge.textContent = ids.length;
  }
  if (bbBadge) {
    bbBadge.style.display = ids.length ? 'flex' : 'none';
    bbBadge.textContent = ids.length;
  }

  if (!itemsWrap) return;

  if (!ids.length) {
    itemsWrap.innerHTML = '<p class="cart-drawer-empty">Your wishlist is empty. Tap the heart on any saree to save it here.</p>';
    return;
  }

  var products = (window.PRODUCTS || []).filter(function (p) { return ids.indexOf(p.id) !== -1; });
  var cartIds = cartGetItems();

  itemsWrap.innerHTML = '<div class="wishlist-grid">' + products.map(function (p) {
    var soldRibbon = p.sold ? '<div class="wl-sold-ribbon"><span>Sold Out</span></div>' : '';
    var inCart = cartIds.indexOf(p.id) !== -1;
    var addCartBtn = p.sold
      ? '<button type="button" class="wl-add-btn" disabled>Sold Out</button>'
      : '<button type="button" class="wl-add-btn' + (inCart ? ' is-in-cart' : '') + '" data-id="' + p.id + '">' + (inCart ? 'View Cart' : 'Add to Cart') + '</button>';
    return (
      '<div class="wl-card">' +
        '<img src="' + p.image + '" alt="' + itemDisplayName(p) + '" class="wl-item-img" data-id="' + p.id + '" role="button" tabindex="0" aria-label="View ' + itemDisplayName(p) + '">' +
        soldRibbon +
        '<button type="button" class="wl-trash" data-id="' + p.id + '" aria-label="Remove from wishlist">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>' +
        '</button>' +
        '<div class="wl-info">' +
          '<span class="wl-name">' + itemDisplayName(p) + ' — ' + (p.baseId || p.id) + '</span>' +
          '<span class="wl-price">AED ' + formatAED(effectivePrice(p)) + '</span>' +
          addCartBtn +
        '</div>' +
      '</div>'
    );
  }).join('') + '</div>';

  itemsWrap.querySelectorAll('.wl-trash').forEach(function (btn) {
    btn.addEventListener('click', function () { wishlistRemoveItem(btn.getAttribute('data-id')); });
  });

  // "Add to Cart" persists as "View Cart" once the saree is actually in
  // the cart, same as the saree detail popup already does — no more
  // flashing "Added" text that quietly reverts a second later, which
  // looked like a glitch since it didn't reflect the real state.
  itemsWrap.querySelectorAll('.wl-add-btn:not(:disabled)').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var id = btn.getAttribute('data-id');
      if (cartGetItems().indexOf(id) !== -1) {
        closeWishlistDrawer();
        openCartDrawer();
        return;
      }
      var product = (window.PRODUCTS || []).find(function (p) { return p.id === id; });
      if (product) {
        cartAddItem(product);
        btn.textContent = 'View Cart';
        btn.classList.add('is-in-cart');
      }
    });
  });

  // Clicking a wishlist photo opens its full saree detail popup, same
  // as the cart's photo-click behavior — closing the drawer first.
  itemsWrap.querySelectorAll('.wl-item-img').forEach(function (img) {
    function openFromWishlist() {
      var product = (window.PRODUCTS || []).find(function (p) { return p.id === img.getAttribute('data-id'); });
      if (product) {
        closeWishlistDrawer();
        window.openLightbox(product);
      }
    }
    img.addEventListener('click', openFromWishlist);
    img.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFromWishlist(); } });
  });
}

// ---------- Mobile-only bottom navigation bar ----------
// Home / Shop / Search / Bag, fixed to the bottom of the screen on
// mobile widths only (see the max-width:880px rule in style.css — the
// same breakpoint the header's own hamburger menu switches on at).
// Built once, globally, on every page — same pattern as the cart
// drawer and lightbox popup.
function initMobileBottomBar() {
  if (document.getElementById('mobile-bottom-bar')) return;

  var path = window.location.pathname;
  var isHome = /(^|\/)(home\.html)?$/i.test(path) || /\/$/i.test(path);
  var isCollections = /collections\.html$/i.test(path);
  var showCartWishlist = window.__showCartWishlist;

  var bar = document.createElement('nav');
  bar.id = 'mobile-bottom-bar';
  bar.className = 'mobile-bottom-bar';
  bar.setAttribute('aria-label', 'Primary');
  bar.innerHTML =
    '<a href="home.html" class="bb-item' + (isHome ? ' is-active' : '') + '">' +
      '<span class="bb-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5 10v10a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V10"/></svg></span>' +
      '<span class="bb-label">Home</span>' +
    '</a>' +
    '<a href="collections.html" class="bb-item' + (isCollections ? ' is-active' : '') + '">' +
      '<span class="bb-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg></span>' +
      '<span class="bb-label">Shop</span>' +
    '</a>' +
    (showCartWishlist ?
      '<button type="button" class="bb-item" id="bb-wishlist-btn">' +
        '<span class="bb-icon" style="position:relative;">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.42 4.58a5.4 5.4 0 0 0-7.65 0l-.77.78-.77-.78a5.4 5.4 0 0 0-7.65 0 5.4 5.4 0 0 0 0 7.65l8.42 8.42 8.42-8.42a5.4 5.4 0 0 0 0-7.65z"/></svg>' +
          '<span class="bb-badge" id="bb-wishlist-badge" style="display:none;">0</span>' +
        '</span>' +
        '<span class="bb-label">Wishlist</span>' +
      '</button>' +
      '<button type="button" class="bb-item" id="bb-bag-btn">' +
        '<span class="bb-icon bb-icon-bag">' +
          '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>' +
          '<span class="bb-badge" id="bb-bag-badge" style="display:none;">0</span>' +
        '</span>' +
        '<span class="bb-label">Cart</span>' +
      '</button>'
    : '');
  document.body.appendChild(bar);

  if (showCartWishlist) {
    document.getElementById('bb-wishlist-btn').addEventListener('click', function () {
      var overlay = document.getElementById('wishlist-drawer-overlay');
      if (overlay && overlay.classList.contains('is-open')) closeWishlistDrawer();
      else openWishlistDrawer();
    });
    document.getElementById('bb-bag-btn').addEventListener('click', function () {
      var overlay = document.getElementById('cart-drawer-overlay');
      if (overlay && overlay.classList.contains('is-open')) closeCartDrawer();
      else openCartDrawer();
    });
    renderCartDrawer(); // sync the Cart badge to the current cart immediately
    renderWishlistDrawer(); // sync the Wishlist badge to the current wishlist immediately
  }
}

function renderCartDrawer() {
  var badge = document.getElementById('nav-cart-badge');
  var itemsWrap = document.getElementById('cart-drawer-items-wrap');
  var footer = document.getElementById('cart-drawer-footer');
  if (!badge) return;

  var ids = cartGetItems();
  // A stored id that no longer matches any real product (deleted from
  // the catalog in admin, say) used to still count toward the badge and
  // toward "is the cart empty" below -- it showed a "1" badge with
  // nothing to actually show for it, and because the order-summary
  // block further down filters against window.PRODUCTS too, its
  // subtotal came out AED 0 while shipping still got charged on that
  // (phantom) under-threshold total. Filtering here first, before
  // either check, means both now reflect only items that actually
  // exist. Falls back to the raw count only on the rare chance
  // window.PRODUCTS hasn't loaded yet at all (never actually empty on
  // a real page) -- that's a loading race, not a stale cart, and
  // shouldn't flash the drawer to "empty".
  var products = (window.PRODUCTS && window.PRODUCTS.length)
    ? window.PRODUCTS.filter(function (p) { return ids.indexOf(p.id) !== -1; })
    : null;
  var itemCount = products ? products.length : ids.length;

  badge.style.display = itemCount ? 'flex' : 'none';
  badge.textContent = itemCount;

  var bbBadge = document.getElementById('bb-bag-badge');
  if (bbBadge) {
    bbBadge.style.display = itemCount ? 'flex' : 'none';
    bbBadge.textContent = itemCount;
  }

  if (!itemsWrap) return;

  if (!itemCount) {
    itemsWrap.innerHTML =
      '<p class="cart-drawer-empty">Your cart is empty. Browse the collection to find something you love.</p>' +
      continueShoppingHTML();
    bindContinueShopping();
    if (footer) footer.style.display = 'none';
    return;
  }

  if (!products) products = (window.PRODUCTS || []).filter(function (p) { return ids.indexOf(p.id) !== -1; });
  // Stage 3: each line's total is unit price × its qty (1 for every
  // existing one-of-a-kind product, same as always).
  var subtotal = products.reduce(function (sum, p) { return sum + effectivePrice(p) * cartGetQty(p.id); }, 0);

  itemsWrap.innerHTML = products.map(function (p) {
    var isSaree = (p.department || 'saree') === 'saree';
    var nameText = isSaree ? (p.material || p.design) : (p.department === 'jewellery' ? p.type : (p.type || 'Accessory'));
    var subText = isSaree ? seriesTitleCase(p.series) : (p.department === 'jewellery' ? (p.colour || '') : '');
    var lineQty = cartGetQty(p.id);
    var qtyText = lineQty > 1 ? ('Qty: ' + lineQty + (p.qtyUnit ? ' ' + p.qtyUnit : '')) : '';
    return (
      '<div class="cart-drawer-item">' +
        '<img src="' + p.image + '" alt="' + nameText + '" class="cart-item-img" data-id="' + p.id + '" role="button" tabindex="0" aria-label="View ' + nameText + '">' +
        '<div class="item-info">' +
          '<span class="item-design">' + nameText + ' — ' + (p.baseId || p.id) + '</span>' +
          '<span class="item-series">' + subText + (p.size ? (subText ? ' · ' : '') + 'Size: ' + p.size : '') + (qtyText ? (subText || p.size ? ' · ' : '') + qtyText : '') + '</span>' +
          '<button type="button" class="item-remove" data-id="' + p.id + '">Remove</button>' +
        '</div>' +
        '<span class="item-price">AED ' + formatAED(effectivePrice(p) * lineQty) + '</span>' +
      '</div>'
    );
  }).join('') +
    continueShoppingHTML() +
    (function () {
      // Step 5: the cart drawer has no shipping-address context at all
      // (that's only collected on the checkout page itself), so this is
      // a UAE-assumed estimate using the same AED 25-under-AED 150 rule
      // -- the actual, address-aware fee is (re)computed at checkout,
      // which is also where a non-UAE address gets caught. Previously
      // this just hardcoded "Free within UAE" unconditionally, which is
      // what the customer was seeing regardless of cart value.
      var shippingEstimate = subtotal < SHIPPING_FEE_THRESHOLD_AED ? SHIPPING_FEE_AED : 0;
      // How much more (UAE-assumed) to add to the cart to clear the
      // free-shipping threshold -- shown in small text under the
      // Shipping row only while a fee would currently apply.
      var remainingForFree = SHIPPING_FEE_THRESHOLD_AED - subtotal;
      return '<div class="cart-order-summary">' +
        '<h4>Order Summary</h4>' +
        '<div class="os-row"><span>Subtotal (' + products.length + (products.length === 1 ? ' item' : ' items') + ')</span><span>AED ' + formatAED(subtotal) + '</span></div>' +
        '<div class="os-row"><span>Shipping</span><span class="os-free">' + (shippingEstimate > 0 ? 'AED ' + formatAED(shippingEstimate) + ' (UAE)' : 'Free within UAE') + '</span></div>' +
        (shippingEstimate > 0 ? '<p class="os-shipping-note">Add AED ' + formatAED(remainingForFree) + ' more to get free shipping</p>' : '') +
        '<div class="os-row os-total"><span>Total</span><span>AED ' + formatAED(subtotal + shippingEstimate) + '</span></div>' +
      '</div>';
    })();
  bindContinueShopping();

  // Clicking (or tapping/Enter-ing) a cart item's photo opens its full
  // saree detail popup, same as clicking it from the Collections grid.
  itemsWrap.querySelectorAll('.cart-item-img').forEach(function (img) {
    function openFromCart() {
      var product = (window.PRODUCTS || []).find(function (p) { return p.id === img.getAttribute('data-id'); });
      if (product) {
        closeCartDrawer();
        window.openLightbox(product);
      }
    }
    img.addEventListener('click', openFromCart);
    img.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFromCart(); } });
  });

  if (footer) footer.style.display = 'block';
}

/* Continue Shopping lives inside the cart body (below the total when the
   cart has items, below the empty-state text otherwise), so it's rebuilt
   and re-bound on every render. Goes to Collections — or, if the user is
   already on the Collections page, simply closes the drawer. */
function continueShoppingHTML() {
  return '<a href="collections.html" class="cart-continue-sm" id="cart-continue-btn">&larr;&nbsp; Continue Shopping</a>';
}
function bindContinueShopping() {
  var btn = document.getElementById('cart-continue-btn');
  if (!btn) return;
  btn.addEventListener('click', function (e) {
    var path = window.location.pathname;
    if (/collections\.html$/i.test(path) || /\/collections\/?$/i.test(path)) {
      e.preventDefault();
      closeCartDrawer();
    }
  });
}

function initCartDrawer() {
  var cartBtn = document.getElementById('nav-cart-btn');
  if (!cartBtn || document.getElementById('cart-drawer-overlay')) {
    renderCartDrawer();
    return;
  }

  var overlay = document.createElement('div');
  overlay.className = 'cart-drawer-overlay';
  overlay.id = 'cart-drawer-overlay';
  overlay.innerHTML =
    '<div class="cart-drawer">' +
      '<div class="cart-drawer-header">' +
        '<h3>Your Cart</h3>' +
        '<button type="button" class="cart-drawer-close" id="cart-drawer-close" aria-label="Close cart">&times;</button>' +
        '<button type="button" class="cart-drawer-close-mobile" id="cart-drawer-close-mobile" aria-label="Close cart">Close</button>' +
      '</div>' +
      '<div class="cart-drawer-items" id="cart-drawer-items-wrap"></div>' +
      '<div class="cart-drawer-footer" id="cart-drawer-footer" style="display:none;">' +
        '<a href="checkout.html" class="btn btn-primary" id="cart-proceed-btn" style="display:block; text-align:center; margin-bottom:10px;">Proceed to Checkout</a>' +
        '<button type="button" class="installment-btn" id="cart-installment-btn">' +
          '<span class="wa-icon">' +
            '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.5 14.4c-.3-.1-1.7-.9-2-1-.3-.1-.5-.1-.7.1s-.8 1-.9 1.2c-.2.2-.3.2-.6.1-.3-.1-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6.1-.1.3-.3.4-.5.1-.1.2-.3.3-.4.1-.2 0-.4 0-.5-.1-.1-.7-1.6-.9-2.2-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4s-1 1-1 2.4 1 2.8 1.2 3c.1.2 2.1 3.2 5 4.4.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.7-.7 2-1.4.2-.7.2-1.2.1-1.4-.1-.1-.3-.2-.6-.3z"/><path d="M12 2C6.5 2 2 6.5 2 12c0 1.8.5 3.6 1.4 5.1L2 22l5.1-1.3c1.5.8 3.2 1.3 4.9 1.3 5.5 0 10-4.5 10-10S17.5 2 12 2zm0 18.3c-1.6 0-3.1-.4-4.5-1.2l-.3-.2-3.3.9.9-3.2-.2-.3c-.9-1.4-1.3-3-1.3-4.6 0-4.6 3.8-8.4 8.4-8.4s8.4 3.8 8.4 8.4-3.8 8.4-8.1 8.4z"/></svg>' +
          '</span>' +
          '<span class="btn-text">' +
            '<span class="line1">Want to pay in installments?</span>' +
            '<span class="line2">Message us</span>' +
          '</span>' +
          '<span class="btn-arrow">' +
            '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>' +
          '</span>' +
        '</button>' +
        '<p>Proceed to Checkout to pay in full, or message us if you\u2019d like to pay in installments.</p>' +
      '</div>' +
    '</div>';
  document.body.appendChild(overlay);

  cartBtn.addEventListener('click', openCartDrawer);
  document.getElementById('cart-drawer-close').addEventListener('click', closeCartDrawer);
  document.getElementById('cart-drawer-close-mobile').addEventListener('click', closeCartDrawer);
  overlay.addEventListener('click', function (e) { if (e.target === overlay) closeCartDrawer(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && overlay.classList.contains('is-open')) closeCartDrawer();
  });

  overlay.addEventListener('click', function (e) {
    var removeBtn = e.target.closest('.item-remove');
    if (removeBtn) cartRemoveItem(removeBtn.getAttribute('data-id'));
  });

  document.getElementById('cart-installment-btn').addEventListener('click', function () {
    var ids = cartGetItems();
    if (!ids.length) return;
    var products = (window.PRODUCTS || []).filter(function (p) { return ids.indexOf(p.id) !== -1; });
    var lines = products.map(function (p) {
      var qty = cartGetQty(p.id);
      return '- ' + itemGroupLabel(p) + ' (' + (p.baseId || p.id) + ') — ' + itemDisplayName(p) + (qty > 1 ? ' — Qty: ' + qty + (p.qtyUnit ? ' ' + p.qtyUnit : '') : '');
    });
    var subtotal = products.reduce(function (sum, p) { return sum + effectivePrice(p) * cartGetQty(p.id); }, 0);
    // Same UAE-assumed estimate the cart drawer's own Order Summary
    // uses just above this button (see the Step 5 comment on that
    // block) -- without this, "Cart total" here was quoting the bare
    // product subtotal while the summary right above it was already
    // showing subtotal + shipping, so the two totals didn't match
    // whenever shipping applied.
    var shippingEstimate = subtotal < SHIPPING_FEE_THRESHOLD_AED ? SHIPPING_FEE_AED : 0;
    var total = subtotal + shippingEstimate;
    // Tabby/Tamara's merchant fee (6.75% + AED 1, plus 5% VAT on that
    // fee) is folded into this total rather than charged at the normal
    // checkout price — Nomod has no way to apply this only when
    // installments are chosen, so it's covered here instead. See
    // installmentChargeFor(): the amount is grossed up so we receive
    // exactly the cart total after the fee. The formula itself is never
    // shown to the customer, only the two final totals.
    var installmentTotal = installmentChargeFor(total);
    var msg = 'Hi Pavnika by Saranya, I\u2019d like to pay in installments (Tabby/Tamara) for the following items from my cart:\n' + lines.join('\n');
    msg += '\n\nCart total: AED ' + formatAED(total) + (shippingEstimate > 0 ? ' (incl. AED ' + formatAED(shippingEstimate) + ' shipping)' : '');
    msg += '\n\nTotal for installment (incl. processing charges): *AED ' + formatAED(installmentTotal) + '*';
    msg += '\n\nCould you please send me a payment link to proceed?';
    msg += '\n\nRequest Ref: Pav_Instal_' + installmentRequestRef();
    window.open('https://wa.me/971526630307?text=' + encodeURIComponent(msg), '_blank', 'noopener');
  });

  renderCartDrawer();
}

/* ---------- Checkout page ---------- */
// Step 5 shipping-fee state, kept at MODULE scope rather than inside
// initCheckoutPage(). initCheckoutPage() runs a second time once
// syncCartFromServer() finishes merging the server-side cart in (see
// the comment on window.__checkoutOneTimeSetupDone below) -- that
// second call is meant to just re-render the items/subtotal/total with
// whatever the merged cart now contains, short-circuiting before the
// listener setup via that guard. Two real bugs traced back to these
// values living as local `var`s inside initCheckoutPage instead:
//   1. Re-declared as locals, appliedDiscount/giftCardBalance reset to
//      0 on that second call, silently wiping an already-applied promo
//      code or store-credit balance.
//   2. The total shown was only ever brought up to date (discount +
//      shipping fee + gift card) by updateSummary(), which only ran
//      from inside the one-time-setup section -- so the second call's
//      early, guard-free render fell back to a bare
//      `totalEl.textContent = formatAED(subtotal)`, with no shipping
//      fee added, and nothing ever corrected it afterward. That's
//      exactly the "AED 25 shows under Shipping but isn't added to the
//      Total" bug.
// Living at module scope, these persist correctly across repeat calls
// within the same page load (reset only when the page itself reloads,
// which is the correct lifetime for "this checkout session's state"),
// and updateCheckoutSummary() below can be called unconditionally on
// EVERY initCheckoutPage() invocation, not just the first.
var SHIPPING_FEE_AED = 25;
var SHIPPING_FEE_THRESHOLD_AED = 150;

// Tabby/Tamara installment fee, as actually deducted from what we receive:
// (6.75% of the amount charged + AED 1 flat), plus 5% VAT on that fee.
//   fee = (rate * A + flat) * (1 + vat)
//   net = A - fee
// installmentChargeFor() solves that backwards, so that after the fee is
// taken we receive exactly `target` (the cart total, shipping included).
// Rounded UP to the fil so rounding can never leave us slightly short.
var INSTALLMENT_FEE_RATE = 0.0675;
var INSTALLMENT_FEE_FLAT_AED = 1;
var INSTALLMENT_FEE_VAT = 0.05;
function installmentChargeFor(target) {
  var k = 1 + INSTALLMENT_FEE_VAT;
  var amount = (target + INSTALLMENT_FEE_FLAT_AED * k) / (1 - INSTALLMENT_FEE_RATE * k);
  return Math.ceil(amount * 100 - 1e-6) / 100;
}
var checkoutSubtotal = 0;
var checkoutAppliedDiscount = 0;
var checkoutAppliedCode = '';
var checkoutAppliedMax = 0;      // AED limit on offer codes (0 = none)
var checkoutAppliedType = 'percent';

// Order value after the applied code. Offer codes with an AED limit give
// the smaller of that limit and their percentage of the current cart;
// older codes are a plain percentage rounded to whole dirhams.
function checkoutDiscountAmount() {
  if (!(checkoutAppliedDiscount > 0)) return 0;
  if (checkoutAppliedMax > 0) {
    return Math.min(checkoutAppliedMax, Math.round(checkoutSubtotal * checkoutAppliedDiscount) / 100, checkoutSubtotal);
  }
  return checkoutSubtotal - Math.round(checkoutSubtotal * (1 - checkoutAppliedDiscount / 100));
}
function checkoutAfterDiscount() { return checkoutSubtotal - checkoutDiscountAmount(); }
function checkoutDiscountText() {
  if (checkoutAppliedMax > 0) {
    var pctShown = (Math.round(checkoutAppliedDiscount * 100) / 100) + '%';
    var actual = checkoutDiscountAmount();
    // True when the order is smaller than the one the offer was made for,
    // so the percentage limit (not the AED figure) decides the saving.
    var limitedByPct = actual < checkoutAppliedMax - 0.005;
    if (checkoutAppliedType === 'amount') {
      return 'AED ' + formatAED(actual) + ' off' + (limitedByPct ? ', limited to ' + pctShown + ' of your order' : '');
    }
    return pctShown + ' off' + (limitedByPct ? '' : ', up to AED ' + formatAED(checkoutAppliedMax));
  }
  return checkoutAppliedDiscount + '% off';
}
var checkoutGiftCardBalance = 0;

// Step 5: AED 25 flat shipping fee, charged only on UAE orders whose
// value after any promo-code discount is under AED 150 -- the exact
// numbers Pavnika settled on. This is a display-only estimate; the
// real, binding calculation happens server-side in
// create-nomod-checkout.js (never trusted from here), so this just has
// to match that logic closely enough that the total shown here equals
// what's actually charged. Re-queries the country selects fresh each
// call (rather than closing over references from one particular
// initCheckoutPage() invocation) since this needs to work correctly
// when called from any of them.
function checkoutCurrentShippingFee() {
  var sameAddressBox = document.getElementById('checkout-same-address');
  var billingCountrySelect = document.getElementById('billing-country');
  var shippingCountrySelect = document.getElementById('shipping-country');
  if (!sameAddressBox || !billingCountrySelect) return 0;
  var effectiveCountry = sameAddressBox.checked
    ? billingCountrySelect.value
    : (shippingCountrySelect ? shippingCountrySelect.value : '');
  // Non-UAE addresses can't actually check out here at all (blocked by
  // checkUAEShipping/the Pay Online handler), so there's no fee to show
  // for them either -- an unset country also means no fee yet.
  if (!effectiveCountry || effectiveCountry !== 'United Arab Emirates') return 0;
  var afterDiscount = checkoutAfterDiscount();
  return afterDiscount < SHIPPING_FEE_THRESHOLD_AED ? SHIPPING_FEE_AED : 0;
}

function checkoutCurrentTotal() {
  var afterDiscount = checkoutAfterDiscount();
  var chargeable = afterDiscount + checkoutCurrentShippingFee();
  var giftCardCheckbox = document.getElementById('checkout-apply-giftcard');
  var giftCardEstimate = (giftCardCheckbox && giftCardCheckbox.checked) ? Math.min(checkoutGiftCardBalance, chargeable) : 0;
  return Math.max(0, chargeable - giftCardEstimate);
}

// The one place that renders the checkout summary box (discount row,
// shipping row, gift-card row, total) -- safe to call from ANY
// initCheckoutPage() invocation, or from any listener set up during
// the one-time setup, since it re-queries every element and reads only
// from the module-level state above rather than closing over one
// particular call's locals.
function updateCheckoutSummary() {
  var discountRow = document.getElementById('checkout-discount-row');
  var discountLabel = document.getElementById('checkout-discount-label');
  var discountAmountEl = document.getElementById('checkout-discount-amount');
  var totalEl = document.getElementById('checkout-total');
  var shippingAmountEl = document.getElementById('checkout-shipping-amount');
  if (!totalEl) return;

  if (checkoutAppliedDiscount > 0 && discountRow) {
    var discountAmount = checkoutDiscountAmount();
    if (checkoutAppliedMax > 0) {
      // Offer codes: code on its own line, the explanation smaller underneath.
      discountLabel.textContent = '';
      discountLabel.appendChild(document.createTextNode(checkoutAppliedCode));
      var note = document.createElement('small');
      note.className = 'checkout-discount-note';
      note.textContent = checkoutDiscountText();
      discountLabel.appendChild(note);
    } else {
      discountLabel.textContent = checkoutAppliedCode + ' (' + checkoutDiscountText() + ')';
    }
    discountAmountEl.textContent = '-AED ' + formatAED(discountAmount);
    discountRow.style.display = 'flex';
  } else if (discountRow) {
    discountRow.style.display = 'none';
  }

  var shippingFee = checkoutCurrentShippingFee();
  if (shippingAmountEl) {
    shippingAmountEl.textContent = shippingFee > 0 ? ('AED ' + formatAED(shippingFee)) : 'Free within UAE';
  }

  var giftCardRow = document.getElementById('checkout-giftcard-row');
  var giftCardCheckbox = document.getElementById('checkout-apply-giftcard');
  if (giftCardRow) {
    if (giftCardCheckbox && giftCardCheckbox.checked) {
      var afterDiscountForGC = checkoutAfterDiscount();
      var giftCardEstimate = Math.min(checkoutGiftCardBalance, afterDiscountForGC + shippingFee);
      document.getElementById('checkout-giftcard-amount').textContent = '-AED ' + formatAED(giftCardEstimate);
      giftCardRow.style.display = 'flex';
    } else {
      giftCardRow.style.display = 'none';
    }
  }

  totalEl.textContent = formatAED(checkoutCurrentTotal());
}

function initCheckoutPage() {
  var emptyEl = document.getElementById('checkout-empty');
  var contentEl = document.getElementById('checkout-content');
  var itemsEl = document.getElementById('checkout-items');
  var subtotalEl = document.getElementById('checkout-subtotal');
  // Discount/shipping/gift-card/total elements are no longer queried
  // here -- updateCheckoutSummary() (module-level, above) re-queries
  // them itself each time it runs, since it's now called from more
  // than just this one function's closure.
  if (!emptyEl || !contentEl) return;

  var ids = cartGetItems();
  var products = (window.PRODUCTS || []).filter(function (p) { return ids.indexOf(p.id) !== -1; });

  if (!products.length) {
    emptyEl.style.display = 'block';
    contentEl.style.display = 'none';
    return;
  }

  emptyEl.style.display = 'none';
  contentEl.style.display = 'block';

  // Stage 3: each line's total is unit price × its qty (1 for every
  // existing one-of-a-kind product, same as always).
  var subtotal = products.reduce(function (sum, p) { return sum + effectivePrice(p) * cartGetQty(p.id); }, 0);

  itemsEl.innerHTML = products.map(function (p) {
    var lineQty = cartGetQty(p.id);
    var qtyText = lineQty > 1 ? ('Qty: ' + lineQty + (p.qtyUnit ? ' ' + p.qtyUnit : '')) : '';
    return (
      '<div class="checkout-item" data-id="' + p.id + '">' +
        '<div class="checkout-item-photo">' +
          '<img src="' + p.image + '" alt="' + itemDisplayName(p) + '">' +
          '<div class="checkout-item-sold-ribbon" style="display:none;"><span>Sold Out</span></div>' +
        '</div>' +
        '<div class="item-info">' +
          '<span class="item-design">' + itemDisplayName(p) + ' — ' + (p.baseId || p.id) + '</span>' +
          '<span class="item-series">' + itemGroupLabel(p) + (p.size ? ' · Size: ' + p.size : '') + (qtyText ? ' · ' + qtyText : '') + '</span>' +
        '</div>' +
        '<span class="item-price">AED ' + formatAED(effectivePrice(p) * lineQty) + '</span>' +
      '</div>'
    );
  }).join('');

  subtotalEl.textContent = formatAED(subtotal);
  checkoutSubtotal = subtotal;

  // Populate both country dropdowns, UAE first (and selected by default).
  var billingCountrySelect = document.getElementById('billing-country');
  var shippingCountrySelect = document.getElementById('shipping-country');
  [billingCountrySelect, shippingCountrySelect].forEach(function (select) {
    select.innerHTML = COUNTRY_LIST.map(function (c) { return '<option value="' + c + '">' + c + '</option>'; }).join('');
  });

  // Renders the full summary (discount/shipping/gift-card/total), using
  // the module-level checkoutSubtotal/checkoutAppliedDiscount/etc. set
  // above and by the one-time promo/gift-card setup below. Runs on
  // EVERY call to initCheckoutPage() -- including the second call
  // syncCartFromServer() triggers after merging the server cart in,
  // which returns early at the one-time-setup guard just below and
  // would otherwise never get a correct (shipping-fee-inclusive) total
  // -- not just the first.
  updateCheckoutSummary();

  // Everything below this point — phone hint element, address
  // validation, promo code UI, and critically the Pay Online submit
  // handler — must only ever be set up ONCE. This function gets
  // called a second time by syncCartFromServer() after cart sync
  // completes (see that function's own comment on why), intended
  // only as a quiet re-render of the items/totals above. Without this
  // guard, that second call re-attached every listener a second time
  // — duplicating the phone hint text, the billing-address alert, and
  // the actual "Pay Online" click handler, which is what caused two
  // separate orders to be created in Supabase from a single click.
  if (window.__checkoutOneTimeSetupDone) return;
  window.__checkoutOneTimeSetupDone = true;

  // Store credit: only shown if the visitor has a genuine signed
  // visitorToken (real OTP verification, not just the plain display
  // cookie) AND actually has a balance. A missing/invalid token simply
  // means this card never appears — checkout otherwise works exactly
  // as it always has.
  applyGiftCardCheckbox = document.getElementById('checkout-apply-giftcard');
  var giftCardCard = document.getElementById('checkout-giftcard-card');
  var giftCardLabel = document.getElementById('checkout-giftcard-label');
  var giftCardCheckboxLabel = document.getElementById('checkout-giftcard-checkbox-label');
  var visitorToken = typeof getVisitorToken === 'function' ? getVisitorToken() : null;
  if (visitorToken && giftCardCard) {
    fetch('/.netlify/functions/lookup-gift-card-balance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorToken: visitorToken })
    })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (data.found && Number(data.balance) > 0) {
          checkoutGiftCardBalance = Number(data.balance);
          giftCardLabel.textContent = 'You have AED ' + formatAED(checkoutGiftCardBalance) + ' in store credit';
          giftCardCheckboxLabel.textContent = 'Apply my store credit (up to AED ' + formatAED(checkoutGiftCardBalance) + ')';
          giftCardCard.style.display = 'flex';
        }
      })
      .catch(function () { /* no balance shown — checkout still works normally */ });
  }
  if (applyGiftCardCheckbox) {
    applyGiftCardCheckbox.addEventListener('change', updateCheckoutSummary);
  }

  // Phone: the country code + number split is purely a UX convenience —
  // reuses the same PHONE_COUNTRY_CODES list as the appointment form.
  // Whatever the visitor picks/types, this reconstructs the exact same
  // "+971501234567" (E.164, no spaces) format into the hidden
  // #checkout-phone field, which is what the rest of this function
  // (validation, the Nomod payload) already reads — so nothing
  // downstream needed to change at all.
  var phoneCodeSelect = document.getElementById('checkout-phone-code');
  var phoneNumberInput = document.getElementById('checkout-phone-number');
  var phoneHiddenInput = document.getElementById('checkout-phone');
  phoneCodeSelect.innerHTML = PHONE_COUNTRY_CODES.map(function (c, i) {
    return '<option value="' + c.code + '"' + (i === 0 ? ' selected' : '') + '>' + c.label + '</option>';
  }).join('');

  var phoneNote = document.createElement('p');
  phoneNote.className = 'field-note';
  phoneNote.style.display = 'none';
  phoneNumberInput.closest('.checkout-phone-row').insertAdjacentElement('afterend', phoneNote);

  function syncPhone() {
    var codeEntry = PHONE_COUNTRY_CODES.find(function (c) { return c.code === phoneCodeSelect.value; });
    var digits = phoneNumberInput.value.replace(/[^\d]/g, '');
    var startsWithZero = digits.charAt(0) === '0';

    if (codeEntry && codeEntry.leadingZero && startsWithZero) {
      phoneHiddenInput.value = '';
      phoneNote.textContent = 'Don\u2019t include the leading 0 \u2014 with +' + codeEntry.code + ' already selected, just enter e.g. "50 123 4567".';
      phoneNote.classList.remove('ok');
      phoneNote.style.display = digits ? 'block' : 'none';
      phoneNumberInput.classList.toggle('field-invalid', !!digits);
      return false;
    }

    var full = '+' + phoneCodeSelect.value + digits;
    phoneHiddenInput.value = full;

    if (!digits) { // empty: neutral until submit, same as every other field here
      phoneNote.style.display = 'none';
      phoneNumberInput.classList.remove('field-invalid');
      return true;
    }
    if (!PHONE_RE.test(full)) {
      phoneNote.textContent = 'Please enter a valid mobile number.';
      phoneNote.classList.remove('ok');
      phoneNote.style.display = 'block';
      phoneNumberInput.classList.add('field-invalid');
      return false;
    }
    phoneNote.textContent = '\u2713 Looks good';
    phoneNote.classList.add('ok');
    phoneNote.style.display = 'block';
    phoneNumberInput.classList.remove('field-invalid');
    return true;
  }
  phoneNumberInput._pavnikaCheck = syncPhone;
  phoneCodeSelect.addEventListener('change', syncPhone);
  phoneNumberInput.addEventListener('input', syncPhone);
  syncPhone();

  var sameAddressBox = document.getElementById('checkout-same-address');
  var shippingBlock = document.getElementById('checkout-shipping-block');
  sameAddressBox.addEventListener('change', function () {
    shippingBlock.style.display = sameAddressBox.checked ? 'none' : 'block';
  });

  // Live UAE-shipping check: online payment/direct shipping is UAE
  // only. Which country actually governs that depends on whether
  // "Ship to the same address" is checked — same rule the submit
  // handler below already used, just now applied live as the visitor
  // picks a country, instead of only being caught at the last moment
  // when they click Pay Online.
  var addressMsgLive = document.getElementById('checkout-address-msg');
  var uaeBlocking = false;
  var soldItemsBlocking = false;
  function applyPayButtonState() {
    var payOnlineBtn = document.getElementById('checkout-pay-online');
    if (uaeBlocking || soldItemsBlocking) {
      payOnlineBtn.style.pointerEvents = 'none';
      payOnlineBtn.style.opacity = '0.5';
      payOnlineBtn.setAttribute('aria-disabled', 'true');
    } else {
      payOnlineBtn.style.pointerEvents = '';
      payOnlineBtn.style.opacity = '';
      payOnlineBtn.removeAttribute('aria-disabled');
    }
  }

  function checkUAEShipping() {
    var effectiveCountry = sameAddressBox.checked
      ? billingCountrySelect.value
      : shippingCountrySelect.value;

    // Only warn once a country has actually been chosen — an empty/
    // not-yet-selected value shouldn't show this prematurely.
    if (effectiveCountry && effectiveCountry !== 'United Arab Emirates') {
      addressMsgLive.className = 'checkout-promo-msg error';
      addressMsgLive.innerHTML = 'We currently offer online payment and direct shipping within the UAE only. For international orders, please <a href="' + buildOrderWhatsAppUrl() + '" target="_blank" rel="noopener" style="text-decoration:underline;">continue via WhatsApp</a> so we can arrange shipping and payment together.';
      uaeBlocking = true;
    } else {
      addressMsgLive.className = 'checkout-promo-msg';
      addressMsgLive.textContent = '';
      uaeBlocking = false;
    }
    applyPayButtonState();
    // Shipping fee depends on which country currently governs the
    // order (see checkoutCurrentShippingFee()), so re-render the
    // summary any time that changes.
    updateCheckoutSummary();
  }
  billingCountrySelect.addEventListener('change', checkUAEShipping);
  shippingCountrySelect.addEventListener('change', checkUAEShipping);
  sameAddressBox.addEventListener('change', checkUAEShipping);
  checkUAEShipping();

  // Catches exactly the scenario where something sat in a customer's
  // cart and sold to someone else in the meantime — window.PRODUCTS
  // is loaded once when this page opens and can go stale if the page
  // sits open a while, so this checks the live catalogue instead of
  // trusting that in-memory copy.
  var soldWarningEl = document.getElementById('checkout-sold-warning');
  function checkSoldItems() {
    // Stage 4 of the quantity feature: sends each line's qty along
    // with its id, so a quantity-tracked item that's dropped below
    // what's in this cart (but isn't fully at 0) gets caught too, not
    // just the all-the-way-sold-out case check-item-availability.js
    // already handled.
    return fetch('/.netlify/functions/check-item-availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: products.map(function (p) { return { id: p.id, qty: cartGetQty(p.id) }; }) })
    })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        var soldIds = data.soldIds || [];
        var insufficientStockIds = data.insufficientStockIds || [];
        soldItemsBlocking = soldIds.length > 0 || insufficientStockIds.length > 0;

        itemsEl.querySelectorAll('.checkout-item').forEach(function (card) {
          var id = card.getAttribute('data-id');
          var isSold = soldIds.indexOf(id) !== -1;
          var isShort = insufficientStockIds.indexOf(id) !== -1;
          card.classList.toggle('is-unavailable', isSold || isShort);
          var ribbon = card.querySelector('.checkout-item-sold-ribbon');
          if (ribbon) {
            ribbon.querySelector('span').textContent = isSold ? 'Sold Out' : 'Limited Stock';
            ribbon.style.display = (isSold || isShort) ? 'flex' : 'none';
          }
        });

        if (soldIds.length) {
          soldWarningEl.className = 'checkout-promo-msg error';
          soldWarningEl.textContent = 'One or more items in your order are no longer available and have been sold. Please open your cart and remove the sold item(s) to continue.';
          soldWarningEl.style.display = 'block';
        } else if (insufficientStockIds.length) {
          soldWarningEl.className = 'checkout-promo-msg error';
          soldWarningEl.textContent = 'One or more items in your order no longer have enough stock for the quantity you picked. Please open your cart, remove the affected item(s), and add them again at the quantity currently available.';
          soldWarningEl.style.display = 'block';
        } else {
          soldWarningEl.style.display = 'none';
        }
        applyPayButtonState();
        return soldItemsBlocking;
      })
      .catch(function () {
        // Fail open, matching the function's own fail-open behavior —
        // if the check itself is broken, don't block a legitimate
        // purchase over it.
        return false;
      });
  }
  checkSoldItems();

  document.getElementById('checkout-promo-apply').addEventListener('click', function () {
    var input = document.getElementById('checkout-promo-input');
    var msg = document.getElementById('checkout-promo-msg');
    var applyBtn = document.getElementById('checkout-promo-apply');
    var code = input.value.trim();

    if (!code) {
      msg.className = 'checkout-promo-msg error';
      msg.textContent = 'Please enter a code.';
      return;
    }
    if (checkoutAppliedCode) {
      msg.className = 'checkout-promo-msg error';
      msg.textContent = 'A code has already been applied to this order.';
      return;
    }

    applyBtn.disabled = true;
    applyBtn.textContent = 'Checking...';

    fetch('/.netlify/functions/validate-promo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code, visitorToken: getVisitorToken() })
    })
      .then(function (res) { return res.json(); })
      .then(function (result) {
        if (!result.valid) {
          msg.className = 'checkout-promo-msg error';
          msg.textContent = result.error || 'That code is not valid.';
          return;
        }
        checkoutAppliedDiscount = result.discountPercent;
        checkoutAppliedCode = result.code;
        checkoutAppliedMax = Number(result.maxDiscount) > 0 ? Number(result.maxDiscount) : 0;
        checkoutAppliedType = result.discountType === 'amount' ? 'amount' : 'percent';
        msg.className = 'checkout-promo-msg success';
        msg.textContent = checkoutAppliedCode + ' applied — ' + checkoutDiscountText() + '.';
        updateCheckoutSummary();
        input.disabled = true;
        applyBtn.style.display = 'none';
      })
      .catch(function () {
        msg.className = 'checkout-promo-msg error';
        msg.textContent = 'Network error — please try again.';
      })
      .finally(function () {
        applyBtn.disabled = false;
        applyBtn.textContent = 'Apply';
      });
  });

  // Arriving from the reminder popup's "Use my offer" button: the code
  // is in the link, so fill it in and apply it for the customer.
  (function autoApplyPromoFromLink() {
    if (window.__promoAutoApplied) return;
    var linked = '';
    try { linked = (new URLSearchParams(window.location.search).get('promo') || '').trim().toUpperCase(); } catch (e) { return; }
    if (!linked || !/^[A-Z0-9-]{4,40}$/.test(linked)) return;
    window.__promoAutoApplied = true;
    var input = document.getElementById('checkout-promo-input');
    var applyBtn = document.getElementById('checkout-promo-apply');
    if (!input || !applyBtn || checkoutAppliedCode) return;
    input.value = linked;
    applyBtn.click();
  })();

  function readAddress(prefix) {
    return {
      building: document.getElementById(prefix + '-building').value.trim(),
      street: document.getElementById(prefix + '-street').value.trim(),
      city: document.getElementById(prefix + '-city').value.trim(),
      state: document.getElementById(prefix + '-state').value.trim(),
      pincode: document.getElementById(prefix + '-pincode').value.trim(),
      country: document.getElementById(prefix + '-country').value
    };
  }

  function addressIsComplete(addr) {
    // UAE doesn't use postal codes, so pincode isn't required there —
    // still required for every other country, where it's genuinely
    // needed for delivery.
    var pincodeOk = addr.country === 'United Arab Emirates' || !!addr.pincode;
    return addr.building && addr.street && addr.city && addr.state && pincodeOk && addr.country;
  }

  /* ---- Live validation for Nomod-bound customer fields ----
     Nomod's API rejects anything but letters in name fields (its own
     error: "Customer names can only include letters ... without numbers
     or special characters" — spaces included, verified empirically),
     and expects phones in international E.164 format. Validating live
     here means the customer sees a clear note under the field instead
     of a generic "Could not start payment" after the API rejects it. */
  var NAME_RE = /^[A-Za-z\u00C0-\u024F]+$/; // letters only (incl. accented), no spaces/digits/specials
  var PHONE_RE = /^\+[1-9][0-9]{6,14}$/;      // E.164: + then 7-15 digits

  function attachFieldNote(inputId, validate) {
    var input = document.getElementById(inputId);
    if (!input) return;
    var note = document.createElement('p');
    note.className = 'field-note';
    note.style.display = 'none';
    input.insertAdjacentElement('afterend', note);
    function check() {
      var v = input.value.trim();
      if (!v) { // empty: neutral until submit
        note.style.display = 'none';
        input.classList.remove('field-invalid');
        return true;
      }
      var msg = validate(v);
      if (msg) {
        note.textContent = msg;
        note.classList.remove('ok');
        note.style.display = 'block';
        input.classList.add('field-invalid');
        return false;
      }
      note.textContent = '\u2713 Looks good';
      note.classList.add('ok');
      note.style.display = 'block';
      input.classList.remove('field-invalid');
      return true;
    }
    input.addEventListener('input', check);
    input._pavnikaCheck = check;
    return input;
  }

  function validateName(v) {
    if (!NAME_RE.test(v)) {
      return 'Letters only \u2014 our payment provider does not accept spaces, numbers or special characters in this field.';
    }
    return '';
  }

  attachFieldNote('checkout-first-name', validateName);
  attachFieldNote('checkout-last-name', validateName);
  // Phone validation/feedback is handled by syncPhone() above, attached
  // to the visible #checkout-phone-number field rather than the hidden
  // reconstructed #checkout-phone value.

  function customerFieldsValid() {
    var ids = ['checkout-first-name', 'checkout-last-name', 'checkout-phone-number'];
    var allOk = true;
    ids.forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el._pavnikaCheck && !el._pavnikaCheck()) allOk = false;
    });
    return allOk;
  }

  document.getElementById('checkout-pay-online').addEventListener('click', function (e) {
    e.preventDefault();
    var payBtn = document.getElementById('checkout-pay-online');
    var addressMsg = document.getElementById('checkout-address-msg');
    addressMsg.className = 'checkout-promo-msg';
    addressMsg.textContent = '';

    var firstName = document.getElementById('checkout-first-name').value.trim();
    var lastName = document.getElementById('checkout-last-name').value.trim();
    var phone = document.getElementById('checkout-phone').value.trim();
    var email = decodeURIComponent(gateGetCookie('pavnika_email') || '');

    if (!firstName || !lastName || !phone) {
      alert('Please enter your first name, last name, and mobile number before proceeding to payment.');
      return;
    }

    if (!customerFieldsValid()) {
      var firstInvalid = document.querySelector('#checkout-content input.field-invalid');
      if (firstInvalid) firstInvalid.focus();
      alert('Please fix the highlighted fields \u2014 our payment provider only accepts letters in names and international phone numbers (e.g. +971501234567).');
      return;
    }

    var billingAddress = readAddress('billing');
    if (!addressIsComplete(billingAddress)) {
      alert('Please complete all billing address fields before proceeding to payment.');
      return;
    }

    var sameAddress = document.getElementById('checkout-same-address').checked;
    var shippingAddress = sameAddress ? billingAddress : readAddress('shipping');
    if (!sameAddress && !addressIsComplete(shippingAddress)) {
      alert('Please complete all shipping address fields, or check "Ship to the same address".');
      return;
    }

    // Direct international orders to WhatsApp — online payment and direct
    // shipping is currently only available within the UAE.
    if (shippingAddress.country !== 'United Arab Emirates') {
      addressMsg.className = 'checkout-promo-msg error';
      addressMsg.innerHTML = 'We currently offer online payment and direct shipping within the UAE only. For international orders, please <a href="' + buildOrderWhatsAppUrl() + '" target="_blank" rel="noopener" style="text-decoration:underline;">continue via WhatsApp</a> so we can arrange shipping and payment together.';
      addressMsg.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    payBtn.textContent = 'Checking availability...';
    payBtn.style.pointerEvents = 'none';

    // One more availability check right before payment actually
    // starts — closes the (smaller, but real) window between the
    // page loading fine and the customer actually clicking Pay, in
    // case something sold in between.
    checkSoldItems().then(function (isBlocked) {
      if (isBlocked) {
        payBtn.textContent = 'Pay Online';
        payBtn.style.pointerEvents = '';
        applyPayButtonState(); // sold-items check already re-disabled it and re-applied the warning above; this just restores the button's own inline state to match
        soldWarningEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      payBtn.textContent = 'Starting payment...';

      var payload = {
        items: products.map(function (p) {
          return {
            id: p.id,
            // Was `p.design + ' — ' + p.id` -- p.design is a saree-only
            // field, so every Jewellery/Accessory item silently sent
            // Nomod a name like "undefined — SU016" (or blank where it
            // got coerced away), showing just the raw ID on the Nomod
            // hosted checkout page and the receipt. itemDisplayName(p)
            // is the same department-aware helper already used to show
            // this item correctly in the checkout item list just above
            // (and in the cart drawer, lightbox, wishlist, etc.).
            name: itemDisplayName(p) + ' — ' + p.id,
            price: effectivePrice(p),
            qty: cartGetQty(p.id), // the server (create-nomod-checkout.js) re-validates and clamps this -- never trusted as-is for the actual charge
            department: p.department, // lets the invoice email build a correct description per department, not just sarees
            series: p.series,
            type: p.type,
            sareeType: p.sareeType,
            pattern: p.pattern,
            colour: p.colour,
            category: p.category,
            note: p.note,
            size: p.size, // a bangle's size (e.g. "2.4"), shown on the invoice line alongside colour/type
            image: p.image
          };
        }),
        customer: { firstName: firstName, lastName: lastName, phone: phone, email: email },
        billingAddress: billingAddress,
        shippingAddress: shippingAddress,
        discountPercent: checkoutAppliedDiscount,
        promoCode: checkoutAppliedCode,
        visitorToken: typeof getVisitorToken === 'function' ? getVisitorToken() : null,
        applyGiftCard: !!(applyGiftCardCheckbox && applyGiftCardCheckbox.checked && checkoutGiftCardBalance > 0)
      };

      fetch('/.netlify/functions/create-nomod-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
        .then(function (res) { return res.json().then(function (data) { return { ok: res.ok, data: data }; }); })
        .then(function (result) {
          if (!result.ok || (!result.data.url && !result.data.directPaid)) {
            alert(result.data.error || 'Could not start payment. Please try WhatsApp checkout instead.');
            payBtn.textContent = 'Pay Online';
            payBtn.style.pointerEvents = '';
            return;
          }

          // Store credit alone covered the order — there's no Nomod
          // session to redirect to at all. The order is already
          // recorded as paid, so this just goes straight to the same
          // success page a normal payment lands on; it re-checks via
          // verify-nomod-order like always, which recognizes the order
          // is already 'paid' and confirms immediately.
          if (result.data.directPaid) {
            window.location.href = '/order-success.html?ref=' + encodeURIComponent(result.data.referenceId);
            return;
          }

          // Remember this checkout locally before leaving for Nomod. If the
          // server-side order record is ever missing when the customer comes
          // back, the success page sends this checkoutId along and
          // verify-nomod-order can recover the order directly from Nomod.
          try {
            localStorage.setItem('pavnika_last_checkout', JSON.stringify({
              referenceId: result.data.referenceId,
              checkoutId: result.data.id
            }));
          } catch (e) { /* storage unavailable — recovery fallback just won't apply */ }
          window.location.href = result.data.url;
        })
        .catch(function () {
          alert('Network error — could not start payment. Please try WhatsApp checkout instead.');
          payBtn.textContent = 'Pay Online';
          payBtn.style.pointerEvents = '';
        });
    });
  });

  // Reusable builder (no dedicated button on this page anymore — that
  // lives only in the cart drawer now) so the international-order
  // message above can still offer a working WhatsApp link inline.
  function buildOrderWhatsAppUrl() {
    var lines = products.map(function (p) {
      var qty = cartGetQty(p.id);
      var qtyPart = qty > 1 ? ' — Qty: ' + qty + (p.qtyUnit ? ' ' + p.qtyUnit : '') : '';
      return '- ' + itemGroupLabel(p) + ' (' + (p.baseId || p.id) + ') — ' + itemDisplayName(p) + qtyPart + ' — AED ' + formatAED(effectivePrice(p) * qty);
    });
    var msg = 'Hi Pavnika by Saranya, I would like to purchase the following items:\n' + lines.join('\n');
    if (checkoutAppliedCode) {
      msg += '\n\nPromo code applied: ' + checkoutAppliedCode + ' (' + checkoutDiscountText() + ')';
    }
    msg += '\n\nTotal: AED ' + formatAED(checkoutCurrentTotal());
    return 'https://wa.me/971526630307?text=' + encodeURIComponent(msg);
  }
}

/* ---------- Order success page ---------- */
function initOrderSuccessPage() {
  var loadingEl = document.getElementById('order-loading');
  var successEl = document.getElementById('order-success');
  var pendingEl = document.getElementById('order-pending');
  var errorEl = document.getElementById('order-error');
  var headingEl = document.getElementById('order-status-heading');
  if (!loadingEl) return;

  var params = new URLSearchParams(window.location.search);
  var ref = params.get('ref');

  var MAX_AUTO_RETRIES = 6;   // check up to 6 times...
  var RETRY_DELAY_MS = 3000;  // ...every 3 seconds (18 seconds total) before giving up automatically
  var attempt = 0;

  function showState(state) {
    loadingEl.style.display = state === 'loading' ? 'block' : 'none';
    successEl.style.display = state === 'success' ? 'block' : 'none';
    pendingEl.style.display = state === 'pending' ? 'block' : 'none';
    errorEl.style.display = state === 'error' ? 'block' : 'none';
    headingEl.textContent =
      state === 'success' ? 'Order Confirmed' :
      state === 'pending' ? 'Payment Not Yet Confirmed' :
      state === 'error' ? 'We Need to Check This Manually' :
      'Confirming Your Payment...';
  }

  function checkOrder(isAutoRetry) {
    if (!ref) {
      showState('error');
      return;
    }
    showState('loading');

    // If this browser remembers the checkoutId for this exact reference
    // (saved just before the redirect to Nomod), pass it along — it lets
    // the server recover the order straight from Nomod even if the
    // pending order record failed to save at checkout time.
    var recoveryCheckoutId = null;
    try {
      var saved = JSON.parse(localStorage.getItem('pavnika_last_checkout') || 'null');
      if (saved && saved.referenceId === ref) recoveryCheckoutId = saved.checkoutId;
    } catch (e) { /* ignore bad stored data */ }

    fetch('/.netlify/functions/verify-nomod-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ referenceId: ref, checkoutId: recoveryCheckoutId })
    })
      .then(function (res) { return res.json(); })
      .then(function (result) {
        if (result.paid) {
          var purchasedIds = cartGetItems();
          cartSaveItems([]); // clear the cart now that payment is genuinely confirmed
          var clearToken = getVisitorToken();
          if (clearToken) {
            purchasedIds.forEach(function (id) {
              fetch('/.netlify/functions/remove-from-cart', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ visitorToken: clearToken, sareeId: id })
              }).catch(function () {});
            });
          }
          renderCartDrawer();
          showState('success');
          return;
        }

        // Not confirmed yet — if we haven't exhausted automatic retries,
        // quietly try again rather than immediately telling the customer
        // something's wrong. Nomod can take a few seconds to finalize.
        if (isAutoRetry !== false && attempt < MAX_AUTO_RETRIES) {
          attempt++;
          setTimeout(function () { checkOrder(true); }, RETRY_DELAY_MS);
          return;
        }

        showState(result.error ? 'error' : 'pending');
      })
      .catch(function () {
        if (isAutoRetry !== false && attempt < MAX_AUTO_RETRIES) {
          attempt++;
          setTimeout(function () { checkOrder(true); }, RETRY_DELAY_MS);
          return;
        }
        showState('error');
      });
  }

  var retryBtn = document.getElementById('order-retry-btn');
  if (retryBtn) {
    retryBtn.addEventListener('click', function () {
      attempt = 0; // manual retry gets its own fresh round of auto-retries too
      checkOrder(true);
    });
  }

  checkOrder(true);
}

/* ---------- Site-wide fade + slide reveal animation ----------
   Automatically applies a subtle fade-up reveal to headings and
   section content as they scroll into view, and to product cards as
   they render — no per-page markup changes needed. Respects
   prefers-reduced-motion for accessibility. */
function initRevealAnimations() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });

  function observeAll(root) {
    (root || document).querySelectorAll('.reveal:not(.is-visible)').forEach(function (el) {
      observer.observe(el);
    });
  }

  // Tag common static structural elements that exist on page load.
  var staticSelectors = '.page-hero .eyebrow, .page-hero h1, .section-head, .hero-copy > *, .why-card, .journey-step, .category-tile';
  document.querySelectorAll(staticSelectors).forEach(function (el, i) {
    el.classList.add('reveal');
    el.style.transitionDelay = (Math.min(i % 5, 5) * 0.08) + 's';
  });

  observeAll();

  // Exposed so dynamically-rendered content (product grids, etc.) can
  // opt in after being inserted into the page.
  window.__revealElements = function (container, selector) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var items = container.querySelectorAll(selector || ':scope > *');
    items.forEach(function (el, i) {
      el.classList.add('reveal');
      el.style.transitionDelay = (Math.min(i % 8, 8) * 0.05) + 's';
      if (el.classList.contains('product-card')) {
        // The stagger delay is only for the entrance; once the card has
        // faded in, drop it so the hover lift reacts instantly.
        el.addEventListener('transitionend', function clearDelay(ev) {
          if (ev.target === el && ev.propertyName === 'opacity') {
            el.style.transitionDelay = '';
            el.removeEventListener('transitionend', clearDelay);
          }
        });
      }
    });
    observeAll(container);
  };
}

/* ---------- Reusable draggable, hover-pausing auto-scroll marquee ----------
   Used for the homepage reviews carousel and the series marquee. JS-driven
   (not CSS @keyframes) so it can pause exactly in place on hover, be
   click-and-dragged with the mouse, and resume smoothly from wherever it
   was left — a keyframe animation can't do the "resume from here" part. */
function initDraggableMarquee(container, track, options) {
  if (!container || !track) return;
  options = options || {};
  var speed = options.speed || 0.4;
  var dir = options.reverse ? 1 : -1;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var offset = 0;
  var halfWidth = 0;
  var isHovering = false;
  var isDragging = false;
  var dragStartX = 0;
  var dragStartOffset = 0;
  var dragDistance = 0;
  var dragStartFired = false;
  // Same 6px threshold already used further down to tell a genuine drag
  // apart from an ordinary tap/click — reused here so onDragStart fires
  // under the exact same definition of "this is actually a drag."
  var CLICK_VS_DRAG_THRESHOLD = 6;

  // Momentum/inertia after releasing a drag — this is what makes it
  // feel like native touch scrolling instead of stopping dead the
  // instant you lift your finger. Recent position samples (with
  // timestamps) are tracked during the drag; on release, velocity is
  // estimated from just the last ~100ms of movement (the actual flick,
  // not the whole drag), then that velocity carries the track forward,
  // decaying each frame until it naturally comes to rest.
  var momentumVelocity = 0;
  var recentSamples = [];
  var FRICTION = 0.95;
  var MIN_VELOCITY = 0.05;
  var MAX_VELOCITY = 40;

  function measure() {
    halfWidth = track.scrollWidth / 2;
  }
  measure();
  window.addEventListener('resize', measure);

  // Wrap the offset into the seamless range every frame — including
  // while dragging. Previously wrapping only ran during auto-scroll, so
  // a click-and-drag could run straight past the duplicated content and
  // show blank space at either end.
  function normalize() {
    if (halfWidth <= 0) return;
    while (offset <= -halfWidth) offset += halfWidth;
    while (offset > 0) offset -= halfWidth;
  }

  function tick() {
    if (isDragging) {
      // offset is already being set directly by dragMove
    } else if (Math.abs(momentumVelocity) > MIN_VELOCITY) {
      offset += momentumVelocity;
      momentumVelocity *= FRICTION;
    } else {
      momentumVelocity = 0;
      var paused = Date.now() < (track.__pauseAutoScrollUntil || 0);
      if (!reduced && !isHovering && !paused && halfWidth > 0) {
        offset += dir * speed;
      }
    }
    normalize();
    track.style.transform = 'translateX(' + offset + 'px)';
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // Hover-to-pause is a desktop-mouse concept only. Mobile browsers
  // synthesize a 'mouseenter' after a real tap (part of the standard
  // touch-to-mouse compatibility event sequence), but never follow it
  // with a 'mouseleave' since there's no cursor to actually leave —
  // so on a touch device the very first tap anywhere on the marquee
  // would set isHovering true and it would then stay stuck true
  // forever, permanently blocking tick()'s auto-scroll from ever
  // resuming again. Gating this to hover-capable devices leaves
  // isHovering correctly false (i.e. never pausing for this reason)
  // on touch, while desktop keeps hovering-to-pause exactly as before.
  if (window.matchMedia && window.matchMedia('(hover: hover)').matches) {
    container.addEventListener('mouseenter', function () { isHovering = true; });
    container.addEventListener('mouseleave', function () {
      isHovering = false;
      // Finish the drag properly rather than just clearing the flag — a
      // quick flick often carries the cursor off the marquee before the
      // button is released, and dropping the drag here would throw away
      // the momentum that gesture earned.
      if (isDragging) dragEnd();
    });
  }

  function dragStart(clientX) {
    isDragging = true;
    momentumVelocity = 0; // grabbing again cancels any leftover momentum, same as native scrolling
    dragStartX = clientX;
    dragStartOffset = offset;
    dragDistance = 0;
    dragStartFired = false;
    recentSamples = [{ x: clientX, t: performance.now() }];
    track.style.cursor = 'grabbing';
  }
  function dragMove(clientX) {
    if (!isDragging) return;
    var delta = clientX - dragStartX;
    dragDistance = Math.abs(delta);
    offset = dragStartOffset + delta;

    // onDragStart only fires once real movement is confirmed, not on
    // the initial mousedown/touchstart itself — mobile browsers also
    // fire a synthetic mousedown for an ordinary tap (as part of the
    // touch-to-mouse event emulation sequence), so firing this
    // immediately meant every single tap — not just genuine drags —
    // was clearing a tile's just-revealed "Explore more" state a
    // moment before its own click handler could see it, which is what
    // made a tile impossible to ever get past "reveal" to "navigate."
    if (!dragStartFired && dragDistance > CLICK_VS_DRAG_THRESHOLD) {
      dragStartFired = true;
      if (options.onDragStart) options.onDragStart();
    }

    var now = performance.now();
    recentSamples.push({ x: clientX, t: now });
    while (recentSamples.length > 2 && now - recentSamples[0].t > 100) {
      recentSamples.shift();
    }
  }
  function dragEnd() {
    // Both marquees attach their own window-level mouseup, so this runs
    // on every release anywhere on the page — including releases that
    // belong to the *other* carousel. Without this guard, finishing a
    // drag on one marquee also pushed this one's auto-scroll pause
    // forward, so they appeared to stop together.
    if (!isDragging) return;
    isDragging = false;
    track.style.cursor = 'grab';

    // If the most recent sample is stale (no movement for a while,
    // even though still held/touched — e.g. dragged fast, then paused
    // in place before actually releasing), there's no real velocity to
    // carry forward, regardless of how fast the earlier movement was.
    // Without this check, releasing from a dead stop could still
    // launch momentum at whatever speed was recorded before the pause.
    var STALE_THRESHOLD_MS = 100;
    var lastSampleAge = recentSamples.length ? performance.now() - recentSamples[recentSamples.length - 1].t : Infinity;

    if (lastSampleAge > STALE_THRESHOLD_MS) {
      momentumVelocity = 0;
    } else if (recentSamples.length >= 2) {
      var first = recentSamples[0];
      var last = recentSamples[recentSamples.length - 1];
      var dt = last.t - first.t;
      if (dt > 0) {
        var pxPerFrame = ((last.x - first.x) / dt) * 16.6;
        momentumVelocity = Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, pxPerFrame));
      }
    }
    recentSamples = [];
    track.__pauseAutoScrollUntil = Date.now() + 3000; // give a few seconds before auto-scroll resumes, rather than snapping back to motion immediately
  }

  container.addEventListener('mousedown', function (e) { dragStart(e.clientX); e.preventDefault(); });
  window.addEventListener('mousemove', function (e) { dragMove(e.clientX); });
  window.addEventListener('mouseup', dragEnd);

  // Touch needs its own handling, separate from mouse — a finger
  // starting a normal vertical page-scroll gesture often happens to
  // land on the marquee, and without this, any tiny horizontal wobble
  // during that scroll would drag the track along with it. This is the
  // same "direction locking" technique used by carousel libraries
  // (Swiper, Splide) and native iOS/Android nested scroll views: wait
  // for a small amount of movement, compare horizontal vs vertical
  // distance, and only commit to being a drag once it's clearly
  // horizontal — a clearly vertical gesture is left alone entirely, so
  // the page scrolls exactly as it would without this marquee here at
  // all. touch-action:pan-y in the CSS is the other half of this: it
  // guarantees the browser still scrolls the page smoothly even though
  // touch listeners are attached to this element.
  var touchStartX = 0;
  var touchStartY = 0;
  var touchDirection = null; // null = undecided, 'horizontal' or 'vertical' once determined
  var DIRECTION_THRESHOLD = 10;

  container.addEventListener('touchstart', function (e) {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    touchDirection = null;
  }, { passive: true });

  container.addEventListener('touchmove', function (e) {
    var t = e.touches[0];
    if (touchDirection === null) {
      var dx = Math.abs(t.clientX - touchStartX);
      var dy = Math.abs(t.clientY - touchStartY);
      if (dx < DIRECTION_THRESHOLD && dy < DIRECTION_THRESHOLD) return; // not enough movement yet to tell
      touchDirection = dx > dy ? 'horizontal' : 'vertical';
      if (touchDirection === 'horizontal') dragStart(touchStartX); // start from the true beginning, not this point, so nothing jumps
    }
    if (touchDirection === 'horizontal') dragMove(t.clientX);
    // else: vertical — leave it alone entirely, native page scroll handles it
  }, { passive: true });

  container.addEventListener('touchend', function () {
    if (touchDirection === 'horizontal') dragEnd();
    touchDirection = null;
  });

  // Suppress accidental navigation/clicks on inner links when the user was
  // actually dragging, not clicking.
  container.addEventListener('click', function (e) {
    if (dragDistance > 6) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
}

/* ---------- Homepage: Curated Excellence saree showcase ----------
   Shows 5 random, currently-available sarees — a different set on every
   page load. Clicking one goes to Collections with that saree's detail
   popup open, but the grid behind it stays fully unfiltered (the whole
   catalogue) — it's just the entry point, not a narrowed view. */
function initHomeBudget() {
  var tilesEl = document.getElementById('bud-tiles');
  if (!tilesEl || typeof window.PRODUCTS === 'undefined') return;

  // In-stock sarees only (jewellery and accessories have their own page)
  var prices = window.PRODUCTS.filter(function (p) {
    return p && p.price && p.type !== 'jewellery' && p.type !== 'accessory' && !isSoldOutExpired(p);
  }).map(function (p) { return effectivePrice(p); }).filter(function (n) { return n > 0; });
  if (!prices.length) { var sec = document.getElementById('budget-section'); if (sec) sec.style.display = 'none'; return; }
  var top = Math.ceil(Math.max.apply(null, prices) / 100) * 100;
  function countIn(lo, hi) { return prices.filter(function (n) { return n >= lo && n <= hi; }).length; }

  // Budget bands; one with nothing in it is left out. Each opens the Sarees
  // page already set to that price range.
  var bands = [
    { lo: 0, hi: 300, label: 'Under AED 300' },
    { lo: 300, hi: 600, label: 'AED 300 \u2013 600' },
    { lo: 600, hi: 900, label: 'AED 600 \u2013 900' },
    { lo: 900, hi: top, label: 'AED 900 & above' }
  ];
  var arrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  tilesEl.innerHTML = bands.map(function (b) {
    var n = countIn(b.lo, b.hi);
    if (!n) return '';
    return '<a class="bud-tile" href="collections.html?priceMin=' + b.lo + '&priceMax=' + b.hi + '"><span class="bud-txt"><span class="bud-k">' + b.label +
      '</span><span class="bud-n">' + n + (n === 1 ? ' saree' : ' sarees') + '</span></span><span class="bud-ar">' + arrow + '</span></a>';
  }).join('');
}

function initOccasionShowcase() {
  var wrap = document.getElementById('occasion-showcase');
  var track = document.getElementById('ocs-track');
  if (!wrap || !track) return;
  var real = Array.prototype.slice.call(track.querySelectorAll('.ocs-card'));
  var N = real.length;
  if (!N) return;

  // Occasions with no sarees yet are flagged "Coming soon" instead of linking
  // through to an empty filtered grid.
  if (typeof window.PRODUCTS !== 'undefined') {
    real.forEach(function (card) {
      var occasion = card.getAttribute('data-occasion');
      var count = window.PRODUCTS.filter(function (p) {
        return p.occasions && p.occasions.indexOf(occasion) !== -1 && !p.sold;
      }).length;
      if (count === 0) {
        card.classList.add('soon');
        card.removeAttribute('href');
        var badge = document.createElement('span');
        badge.className = 'ocs-soon';
        badge.textContent = 'Coming soon';
        card.appendChild(badge);
      }
    });
  }

  // Mobile carousel is endless: three copies of the set sit side by side and
  // we quietly jump back to the middle copy whenever the visitor drifts into
  // the first or last one, so it can be swiped either way without an end.
  function copySet() {
    return real.map(function (c) {
      var k = c.cloneNode(true);
      k.classList.add('ocs-clone');
      k.setAttribute('aria-hidden', 'true');
      k.setAttribute('tabindex', '-1');
      return k;
    });
  }
  var before = copySet(), after = copySet();
  before.forEach(function (k) { track.insertBefore(k, real[0]); });
  after.forEach(function (k) { track.appendChild(k); });
  var all = before.concat(real, after);

  var mq = window.matchMedia('(max-width: 900px)');
  var countEl = document.getElementById('ocs-count');
  var active = N, lastTouch = 0, visible = false, ticking = false, idleT = null;
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function centerLeft(i) {
    var c = all[i];
    return c.offsetLeft - (track.clientWidth - c.offsetWidth) / 2;
  }
  function setActive(i) {
    active = i;
    all.forEach(function (c, k) { c.classList.toggle('is-on', mq.matches && k === i); });
    if (countEl) countEl.innerHTML = '<i></i><span><b>' + pad((i % N) + 1) + '</b> / ' + pad(N) + '</span><i></i>';
  }
  function nearest() {
    var mid = track.scrollLeft + track.clientWidth / 2, best = 0, bd = 1e9;
    all.forEach(function (c, k) {
      var d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid);
      if (d < bd) { bd = d; best = k; }
    });
    return best;
  }
  function goTo(i, smooth) {
    track.scrollTo({ left: centerLeft(i), behavior: smooth ? 'smooth' : 'auto' });
  }
  function recenter() {
    if (!mq.matches) return;
    var i = nearest();
    if (i >= N && i < 2 * N) return;
    var target = (i % N) + N;
    track.classList.add('ocs-jump');
    track.style.scrollSnapType = 'none';
    track.scrollLeft = centerLeft(target);
    setActive(target);
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      track.style.scrollSnapType = '';
      track.classList.remove('ocs-jump');
    }); });
  }
  track.addEventListener('scroll', function () {
    if (!mq.matches) return;
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        var n = nearest();
        if (n !== active) setActive(n);
      });
    }
    clearTimeout(idleT);
    idleT = setTimeout(recenter, 160);
  }, { passive: true });
  ['touchstart', 'pointerdown', 'wheel'].forEach(function (ev) {
    track.addEventListener(ev, function () { lastTouch = Date.now(); }, { passive: true });
  });
  // A tap on a side card brings it to the centre; a tap on the centred card opens it.
  track.addEventListener('click', function (e) {
    if (!mq.matches) return;
    var card = e.target.closest('.ocs-card');
    if (!card) return;
    var k = all.indexOf(card);
    if (k !== active) { e.preventDefault(); lastTouch = Date.now(); goTo(k, true); }
  });
  function onMq() {
    if (mq.matches) { goTo(N + (active % N), false); setActive(nearest()); }
    else { all.forEach(function (c) { c.classList.remove('is-on'); }); track.scrollLeft = 0; }
  }
  if (mq.addEventListener) mq.addEventListener('change', onMq); else mq.addListener(onMq);

  // One step at a time: a timer tick and the scroll-triggered step used to
  // land close together and move the cards twice. Anything arriving while a
  // slide is still in motion is ignored.
  var lastAdvance = 0;
  function advance() {
    if (!mq.matches || document.hidden) return;
    var now = Date.now();
    if (now - lastAdvance < 1400) return;
    lastAdvance = now;
    goTo(active + 1, true);
  }

  // Each card stays for a couple of seconds, then the next one slides in
  // (paused for a few seconds after the visitor touches it).
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; }, { threshold: 0.4 }).observe(wrap);
  }
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce) {
    setInterval(function () {
      if (!visible || Date.now() - lastTouch < 5000) return;
      advance();
    }, 2600);
  }

  // Scrolling the page down to about the middle of this section also moves
  // on to the next card, once per visit (re-arms when it leaves the screen).
  var midFired = false;
  window.addEventListener('scroll', function () {
    if (!mq.matches) return;
    var r = wrap.getBoundingClientRect();
    if (r.top > window.innerHeight || r.bottom < 0) { midFired = false; return; }
    if (!midFired && r.top + r.height / 2 < window.innerHeight * 0.6) {
      midFired = true;
      advance();
    }
  }, { passive: true });

  onMq();
  setActive(mq.matches ? nearest() : N);
}

// Jewellery & Accessories home promo — LIVE to all visitors. Fills the
// empty #jewel-promo-mount div in home.html with a card stack on the
// left cycling through random individual products with their Category
// + short description burned into the image, and 4 tiles on the right
// showing 4 of the available categories at random, each cycling
// through that category's own product photos.
function initJewelPromoSection() {
  var mount = document.getElementById('jewel-promo-mount');
  if (!mount) return;
  if (typeof window.PRODUCTS === 'undefined') return;

  var items = window.PRODUCTS.filter(function (p) {
    return !p.sold && p.image && p.type && (p.department === 'jewellery' || p.department === 'accessory');
  });
  if (!items.length) return;

  var jewelleryOnly = items.filter(function (p) { return p.department === 'jewellery'; });
  var stackPool = jewelleryOnly.length ? jewelleryOnly : items;

  var categoryMap = {};
  items.forEach(function (p) {
    if (!categoryMap[p.type]) categoryMap[p.type] = { name: p.type, photos: [] };
    (p.images && p.images.length ? p.images : [p.image]).forEach(function (src) {
      if (src) categoryMap[p.type].photos.push(src);
    });
  });
  var categories = Object.keys(categoryMap).map(function (k) { return categoryMap[k]; });
  if (!categories.length) return;

  // Fixed, on-brand description per category (not a design count) —
  // shown only on hover/tap, same spot as the "hover detail" line in
  // Curated, Just for You. New types added to the catalogue later
  // fall back to CATEGORY_BLURB_FALLBACK rather than showing nothing.
  var CATEGORY_BLURBS = {
    'Necklaces': 'The finishing touch to any drape',
    'Bangles & Bracelets': 'Statement pieces for the wrist',
    'Jewellery Sets': 'Complete looks, beautifully paired',
    'Earrings': 'Delicate drama for every occasion',
    'Long Harams': 'Traditional layers, timeless elegance',
    'Reusable Flowers': 'Fresh blooms, worn again and again'
  };
  var CATEGORY_BLURB_FALLBACK = 'Beautifully crafted, just for you';

  mount.innerHTML =
    '<section class="jewel-promo-section">' +
      '<div class="container jewel-combo">' +
        '<div class="jp-stack-wrap" id="jp-stack" role="group" aria-label="Jewellery pieces">' +
          '<div class="jp-card pos-back"><div class="jp-card-gradient"></div><div class="jp-card-text"><span class="eyebrow jp-cat"></span><p class="jp-note"></p><p class="jp-price"></p><a class="jp-more" href="jewellery-accessories.html" tabindex="-1">Know more <span aria-hidden="true">&rarr;</span></a></div></div>' +
          '<div class="jp-card pos-mid"><div class="jp-card-gradient"></div><div class="jp-card-text"><span class="eyebrow jp-cat"></span><p class="jp-note"></p><p class="jp-price"></p><a class="jp-more" href="jewellery-accessories.html" tabindex="-1">Know more <span aria-hidden="true">&rarr;</span></a></div></div>' +
          '<div class="jp-card pos-front"><div class="jp-card-gradient"></div><div class="jp-card-text"><span class="eyebrow jp-cat"></span><p class="jp-note"></p><p class="jp-price"></p><a class="jp-more" href="jewellery-accessories.html" tabindex="-1">Know more <span aria-hidden="true">&rarr;</span></a></div></div>' +
          '<button type="button" class="jp-nav jp-prev" aria-label="Previous piece"><svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>' +
          '<button type="button" class="jp-nav jp-next" aria-label="Next piece"><svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>' +
        '</div>' +
        '<div class="jewel-right">' +
          '<div class="jewel-right-top">' +
            '<div class="jewel-promo-copy">' +
              '<span class="eyebrow">Tradition &middot; Craftsmanship &middot; Grace</span>' +
              '<h2>Timeless Jewellery</h2>' +
              '<p class="lede">Exquisite jewellery to complete your story.</p>' +
              '<a href="jewellery-accessories.html" class="btn btn-primary">Explore Jewellery</a>' +
            '</div>' +
            '<div class="jewel-access-heading">' +
              '<span class="eyebrow">Jewellery &amp; Accessories</span>' +
              '<h2>Shop by Category</h2>' +
            '</div>' +
          '</div>' +
          '<div class="jewel-access-grid" id="jewel-access-grid"></div>' +
        '</div>' +
      '</div>' +
    '</section>';

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // ---------- Left stack: individual products, browsable ----------
  // Desktop: < / > arrows cycle back and forth; hovering pauses the auto
  // cycle and slides up a "Know more" row; clicking opens the item.
  // Touch: swipe left/right to cycle; first tap reveals "Know more",
  // second tap opens the item. Every card also shows the price.
  (function () {
    var wrap = document.getElementById('jp-stack');
    if (!wrap) return;
    var cardEls = Array.prototype.slice.call(wrap.querySelectorAll('.jp-card'));
    if (cardEls.length < 3) return;

    var deck = shuffle(stackPool);
    var n = deck.length;
    var idx = 0; // deck index of the front card
    function at(i) { return deck[((i % n) + n) % n]; }

    var canHover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    function priceHtml(item) {
      var now = effectivePrice(item);
      var onSale = item.salePrice && Number(item.salePrice) > 0 && Number(item.salePrice) < Number(item.price);
      return onSale
        ? '<span class="jp-price-was">AED ' + formatAED(item.price) + '</span><span class="jp-price-now">AED ' + formatAED(now) + '</span>'
        : '<span class="jp-price-now">AED ' + formatAED(now) + '</span>';
    }
    function paint(cardEl, item) {
      cardEl.style.backgroundImage = "url('" + item.image + "')";
      cardEl.querySelector('.jp-cat').textContent = item.type;
      cardEl.querySelector('.jp-note').textContent = item.note || itemDisplayName(item);
      cardEl.querySelector('.jp-price').innerHTML = priceHtml(item);
      var more = cardEl.querySelector('.jp-more');
      var href = 'jewellery-accessories.html?open=' + encodeURIComponent(item.id);
      more.setAttribute('href', href);
      cardEl.setAttribute('data-href', href);
    }

    var order = [wrap.querySelector('.pos-front'), wrap.querySelector('.pos-mid'), wrap.querySelector('.pos-back')]; // [front, mid, back]
    paint(order[0], at(0)); paint(order[1], at(1)); paint(order[2], at(2));

    var CYCLE_MS = 3400, TRANSITION_MS = 760;
    var timer = null, hovering = false, revealed = false, isVisible = false, transitioning = false;

    function setRevealed(v) {
      revealed = v;
      wrap.classList.toggle('is-revealed', v);
      if (v) stop(); else maybeStart();
    }

    function go(dir) {
      if (transitioning) return;
      transitioning = true;
      if (revealed) { revealed = false; wrap.classList.remove('is-revealed'); }
      var front = order[0], mid = order[1], back = order[2];
      if (dir > 0) {
        front.classList.remove('pos-front'); front.classList.add('pos-exit');
        mid.classList.remove('pos-mid'); mid.classList.add('pos-front');
        back.classList.remove('pos-back'); back.classList.add('pos-mid');
        idx++;
        setTimeout(function () {
          paint(front, at(idx + 2));
          // Recycle the exited card to the back of the stack, but start it
          // invisible and fade it in (instead of popping in at once).
          front.classList.add('no-anim');
          front.style.opacity = '0';
          front.classList.remove('pos-exit'); front.classList.add('pos-back');
          void front.offsetWidth;
          front.classList.remove('no-anim');
          void front.offsetWidth;
          front.style.opacity = '';
          transitioning = false;
        }, TRANSITION_MS);
        order = [mid, back, front];
      } else {
        // previous: the back card is repainted with the previous item,
        // parked at the exit position, then glides in as the new front.
        idx--;
        paint(back, at(idx));
        back.classList.add('no-anim');
        back.classList.remove('pos-back'); back.classList.add('pos-exit');
        void back.offsetWidth; back.classList.remove('no-anim');
        back.classList.remove('pos-exit'); back.classList.add('pos-front');
        front.classList.remove('pos-front'); front.classList.add('pos-mid');
        mid.classList.remove('pos-mid'); mid.classList.add('pos-back');
        order = [back, front, mid];
        setTimeout(function () { transitioning = false; }, TRANSITION_MS);
      }
    }

    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    function maybeStart() { if (isVisible && !hovering && !revealed && !timer) timer = setInterval(function () { go(1); }, CYCLE_MS); }
    function restart() { stop(); maybeStart(); }

    wrap.addEventListener('mouseenter', function () { if (canHover) { hovering = true; stop(); } });
    wrap.addEventListener('mouseleave', function () { if (canHover) { hovering = false; maybeStart(); } });

    // Arrows (desktop only; hidden by CSS on touch screens)
    wrap.querySelector('.jp-prev').addEventListener('click', function (e) { e.stopPropagation(); go(-1); restart(); });
    wrap.querySelector('.jp-next').addEventListener('click', function (e) { e.stopPropagation(); go(1); restart(); });

    // Click / tap
    var swiped = false;
    wrap.addEventListener('click', function (e) {
      if (swiped) { swiped = false; return; }
      if (e.target.closest('.jp-nav')) return;
      var cardHit = e.target.closest('.jp-card');
      var front = order[0];
      if (cardHit && cardHit !== front) { go(1); restart(); return; } // peeking card behind
      if (revealed) { window.location.href = front.getAttribute('data-href'); }
      else setRevealed(true);
    });
    // Scrolling the page rolls the revealed "Know more" row back automatically
    window.addEventListener('scroll', function () { if (revealed) setRevealed(false); }, { passive: true });
    // Tap anywhere else on the page closes the revealed "Know more" row
    document.addEventListener('click', function (e) { if (revealed && !wrap.contains(e.target)) setRevealed(false); });

    // Swipe left / right on touch screens
    var sx = 0, sy = 0, dx = 0, tracking = false, dragging = false, pid = null;
    wrap.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      tracking = true; dragging = false; sx = e.clientX; sy = e.clientY; dx = 0; pid = e.pointerId;
    });
    wrap.addEventListener('pointermove', function (e) {
      if (!tracking || e.pointerId !== pid) return;
      dx = e.clientX - sx; var dy = e.clientY - sy;
      if (!dragging && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) { dragging = true; stop(); try { wrap.setPointerCapture(pid); } catch (err) {} }
    });
    function endDrag(cancel) {
      if (!tracking) return;
      tracking = false;
      if (dragging) {
        swiped = true; setTimeout(function () { swiped = false; }, 350);
        if (!cancel && Math.abs(dx) > 40 && !transitioning) { go(dx < 0 ? 1 : -1); }
        restart();
      }
      dragging = false;
    }
    wrap.addEventListener('pointerup', function () { endDrag(false); });
    wrap.addEventListener('pointercancel', function () { endDrag(true); });

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          isVisible = entry.isIntersecting;
          if (isVisible) maybeStart(); else stop();
        });
      }, { threshold: 0.15 });
      io.observe(wrap);
    } else {
      isVisible = true;
      maybeStart();
    }
  })();


  // ---------- Right tiles: 4 random categories, each cycling ----------
  (function () {
    var grid = document.getElementById('jewel-access-grid');
    if (!grid) return;

    var chosen = shuffle(categories).slice(0, Math.min(4, categories.length));

    chosen.forEach(function (cat, idx) {
      var a = document.createElement('a');
      a.href = 'jewellery-accessories.html?type=' + encodeURIComponent(cat.name);
      a.className = 'jewel-occ-tile';

      var photos = shuffle(cat.photos);
      var layersHtml = photos.map(function (url, i) {
        return '<div class="jewel-occ-img-layer' + (i === 0 ? ' is-active' : '') + '" style="background-image:url(\'' + url + '\')"></div>';
      }).join('');

      var blurb = CATEGORY_BLURBS[cat.name] || CATEGORY_BLURB_FALLBACK;
      a.innerHTML =
        '<div class="jewel-occ-photo">' + layersHtml +
        '<div class="jewel-occ-tile-gradient"></div>' +
        '<div class="jewel-occ-tile-text">' +
          '<span class="cat-name">' + cat.name + '</span>' +
          '<span class="jewel-occ-desc">' + blurb + '</span>' +
          '<span class="jewel-occ-explore">Explore More <span class="arrow">&rarr;</span></span>' +
        '</div>' +
        '</div>';
      grid.appendChild(a);

      if (photos.length > 1) {
        var layers = a.querySelectorAll('.jewel-occ-img-layer');
        var active = 0;
        setTimeout(function () {
          setInterval(function () {
            var next = (active + 1) % layers.length;
            layers[next].classList.add('is-active');
            layers[active].classList.remove('is-active');
            active = next;
          }, 2600);
        }, idx * 650);
      }
    });

    // Wires tap-to-reveal for these tiles on touch devices (desktop
    // hover is handled purely by the CSS above). Safe to call again —
    // it re-queries ALL_REVEALABLE_SELECTOR fresh every time, same as
    // initCuratedShowcase() does after building its own tiles.
    initTouchRevealTiles();
  })();
}

/*CAROUSEL-START*/
// Mobile "Curated, Just for You": one big card at a time, neighbours
// faded at both ends, auto-advancing (5s per card). Tapping the centred
// card slides its caption up ("Explore More"); tapping it again opens the
// item. Tapping a faded neighbour brings it to the centre; swiping
// left/right moves too. Scrolling or tapping elsewhere drops the caption.
function initCuratedCarousel(grid, tilesHtml) {
  var N = tilesHtml.length;
  grid.classList.add('is-carousel');
  grid.innerHTML = '<div class="cur-track">' + tilesHtml[N - 1] + tilesHtml.join('') + tilesHtml[0] + '</div>';
  var track = grid.querySelector('.cur-track');
  var slides = Array.prototype.slice.call(track.children);
  slides.forEach(function (s, i) {
    s.classList.add('cur-slide');
    if (i === 0 || i === N + 1) { s.setAttribute('aria-hidden', 'true'); s.tabIndex = -1; }
  });

  var GAP = 12, CYCLE_MS = 5700, SLIDE_MS = 700; // 5s settled + 0.7s slide
  var idx = 1, busy = false, visible = false, touching = false, swiped = false, revealed = false, timer = null;

  var flow = grid.classList.contains('cur-variant-b');
  if (flow) GAP = -52; // neighbours tuck behind the centre card
  var countEl = null;
  if (flow) {
    countEl = document.createElement('div');
    countEl.className = 'cur-count';
    countEl.setAttribute('aria-hidden', 'true');
    grid.parentNode.insertBefore(countEl, grid.nextSibling);
  }
  function paintFlow() {
    if (!flow) return;
    if (countEl) {
      var cur = ((idx - 1) % N + N) % N + 1;
      countEl.innerHTML = '<i></i><span><b>' + (cur < 10 ? '0' : '') + cur + '</b> / ' + (N < 10 ? '0' : '') + N + '</span><i></i>';
    }
    syncTrendingButtons(grid);
    slides.forEach(function (s, k) {
      var d = k - idx;
      s.classList.toggle('is-c', d === 0);
      s.classList.toggle('is-p', d === -1);
      s.classList.toggle('is-n', d === 1);
      s.classList.toggle('is-far', Math.abs(d) > 1);
    });
  }
  function place(animate) {
    var vw = grid.clientWidth, cw = slides[0].offsetWidth;
    var x = (vw - cw) / 2 - idx * (cw + GAP);
    track.style.transition = animate ? 'transform ' + SLIDE_MS + 'ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
    track.style.transform = 'translate3d(' + x + 'px,0,0)';
    if (!animate) slides.forEach(function (s) { s.style.transition = 'none'; });
    paintFlow();
    if (!animate) { void track.offsetWidth; slides.forEach(function (s) { s.style.transition = ''; }); }
  }
  function setRevealed(on) {
    revealed = on;
    slides.forEach(function (s) { s.classList.remove('is-revealed'); });
    if (on) slides[idx].classList.add('is-revealed');
    if (on) stop(); else start();
  }
  function goTo(newIdx) {
    if (busy) return;
    busy = true;
    revealed = false;
    slides.forEach(function (s) { s.classList.remove('is-revealed'); }); // caption drops as the slide starts
    idx = newIdx;
    place(true);
    setTimeout(function () {
      if (idx === 0) { idx = N; place(false); }
      else if (idx === N + 1) { idx = 1; place(false); }
      void track.offsetWidth;
      busy = false;
    }, SLIDE_MS + 40);
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }
  function start() { if (!timer && visible && !touching && !revealed) timer = setInterval(function () { goTo(idx + 1); }, CYCLE_MS); }
  function restart() { stop(); start(); }

  place(false);
  var io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(function (es) {
      visible = es[0].isIntersecting;
      if (visible) start(); else { stop(); if (revealed) setRevealed(false); }
    }, { threshold: 0.5 });
    io.observe(grid);
  } else { visible = true; start(); }

  function onResize() { place(false); }
  window.addEventListener('resize', onResize);
  function onScroll() { if (revealed) setRevealed(false); }
  function onDocClick(e) { if (revealed && !grid.contains(e.target)) setRevealed(false); }
  window.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('click', onDocClick);

  // swipe left / right (the card itself does not follow the finger)
  var sx = 0, sy = 0, dx = 0, tracking = false, dragging = false, pid = null;
  grid.addEventListener('dragstart', function (e) { e.preventDefault(); }); // no native link/image drag
  grid.addEventListener('pointerdown', function (e) {
    tracking = true; dragging = false; sx = e.clientX; sy = e.clientY; dx = 0; pid = e.pointerId; touching = true; stop();
  });
  grid.addEventListener('pointermove', function (e) {
    if (!tracking || e.pointerId !== pid) return;
    dx = e.clientX - sx;
    if (!dragging && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(e.clientY - sy)) {
      dragging = true;
      try { grid.setPointerCapture(pid); } catch (err) {}
    }
  });
  function endTouch(cancel) {
    if (!tracking) return;
    tracking = false; touching = false;
    if (dragging) {
      swiped = true; setTimeout(function () { swiped = false; }, 350);
      if (!cancel && Math.abs(dx) > 40) goTo(dx < 0 ? idx + 1 : idx - 1);
    }
    dragging = false; restart();
  }
  grid.addEventListener('pointerup', function () { endTouch(false); });
  grid.addEventListener('pointercancel', function () { endTouch(true); });

  grid.addEventListener('click', function (e) {
    if (swiped) { e.preventDefault(); swiped = false; return; }
    var s = e.target.closest('.cur-slide');
    if (!s) return;
    if (s !== slides[idx]) { e.preventDefault(); goTo(slides.indexOf(s)); restart(); return; }
    // centred card: first tap raises the caption, second tap opens the item
    if (!revealed && !grid.classList.contains('cur-variant-a') && !grid.classList.contains('cur-variant-b')) { e.preventDefault(); setRevealed(true); }
  });

  grid.__teardown = function () {
    stop(); if (io) io.disconnect();
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', onScroll);
    document.removeEventListener('click', onDocClick);
    grid.classList.remove('is-carousel');
    if (countEl && countEl.parentNode) countEl.parentNode.removeChild(countEl);
    grid.__teardown = null;
  };
}
/*CAROUSEL-END*/

// Trending Now cards: an item already in the cart keeps showing "Added" (and
// opens the cart when tapped) however far the carousel has moved since.
function syncTrendingButtons(grid) {
  if (!grid) return;
  var ids = cartGetItems();
  grid.querySelectorAll('.cur-add').forEach(function (a) {
    var inCart = ids.indexOf(a.getAttribute('data-pid')) !== -1;
    a.classList.toggle('is-added', inCart);
    var want = inCart ? 'Added \u2713' : 'Add to Cart';
    if (a.textContent !== want) a.textContent = want;
  });
}

function initCuratedShowcase() {
  var grid = document.getElementById('curated-showcase');
  if (!grid || typeof window.PRODUCTS === 'undefined') return;

  var available = window.PRODUCTS.filter(function (p) { return !p.sold && p.image && (p.department || 'saree') === 'saree'; });
  if (!available.length) return;

  var shuffled = available.slice().sort(function () { return Math.random() - 0.5; });
  var picks = shuffled.slice(0, Math.min(5, shuffled.length));

  // One of the tiles is swapped for a Jewellery & Accessories piece
  // (its main image only, same as the saree tiles use p.image rather
  // than the full gallery) so the section occasionally surfaces that
  // department too. Both which slot and which piece re-roll on every
  // page load/refresh. Falls back to an all-saree row if nothing is
  // in stock there yet.
  var jewelCandidates = window.PRODUCTS.filter(function (p) {
    return !p.sold && p.image && (p.department === 'jewellery' || p.department === 'accessory');
  });
  var jewelPick = jewelCandidates.length
    ? jewelCandidates[Math.floor(Math.random() * jewelCandidates.length)]
    : null;
  var jewelSlot = jewelPick ? Math.floor(Math.random() * picks.length) : -1;

  function curatedPriceHtml(item) {
    var now = effectivePrice(item);
    var onSale = item.salePrice && Number(item.salePrice) > 0 && Number(item.salePrice) < Number(item.price);
    return '<span class="curated-price">' +
      (onSale ? '<span class="curated-price-was">AED ' + formatAED(item.price) + '</span>' : '') +
      '<span class="curated-price-now">AED ' + formatAED(now) + '</span></span>';
  }

  var tilesHtml = picks.map(function (p, i) {
    if (i === jewelSlot) {
      // itemGroupLabel(jewelPick) gives the category (e.g. "Necklaces") --
      // used for the series line, same spot a saree shows its series.
      // The heading below it needs to be something OTHER than that same
      // category (itemDisplayName repeats it, e.g. "Necklaces — Antique
      // Gold Finish"), so it falls back through the item's own name/
      // finish/colour first and only repeats the category as a last resort.
      var jGroup = itemGroupLabel(jewelPick);
      var jHeading = jewelPick.note || jewelPick.colour || jewelPick.shade || jGroup;
      var jAlt = itemDisplayName(jewelPick);
      // Jewellery & Accessories detail popups live on their own page,
      // same ?open= pattern the saree tiles use for collections.html.
      var jHref = 'jewellery-accessories.html?open=' + encodeURIComponent(jewelPick.id);
      return (
        '<a class="curated-tile" href="' + jHref + '">' +
          '<div class="curated-tile-media"><img src="' + jewelPick.image + '" alt="' + jAlt + '" loading="lazy"><span class="id-badge">' + jewelPick.id + '</span></div>' +
          '<div class="curated-tile-gradient"></div>' +
          '<div class="curated-tile-text">' +
            '<span class="curated-series">' + jGroup + '</span>' +
            '<h3 class="curated-type">' + jHeading + '</h3>' +
            curatedPriceHtml(jewelPick) +
            '<p class="curated-hover-detail">From our Jewellery &amp; Accessories collection</p>' +
            '<span class="curated-explore">Explore More &rarr;</span>' +
          '</div>' +
        '</a>'
      );
    }
    var seriesLabel = seriesTitleCase(p.series);
    // Open this saree's detail popup with the Collections grid behind
    // it showing the full, unfiltered catalogue.
    var href = 'collections.html?open=' + encodeURIComponent(p.id);
    var detail = 'A ' + (p.category || '') + ' Category Saree in ' + (p.sareeType || p.material || p.type || '');
    return (
      '<a class="curated-tile" href="' + href + '">' +
        '<div class="curated-tile-media"><img src="' + p.image + '" alt="' + (p.material || p.type) + ' — ' + seriesLabel + ' saree" loading="lazy"><span class="id-badge">' + p.id + '</span></div>' +
        '<div class="curated-tile-gradient"></div>' +
        '<div class="curated-tile-text">' +
          '<span class="curated-series">' + seriesLabel + '</span>' +
          '<h3 class="curated-type">' + (p.material || p.type || '') + '</h3>' +
          curatedPriceHtml(p) +
          '<p class="curated-hover-detail">' + detail + '</p>' +
          '<span class="curated-explore">Explore More &rarr;</span>' +
        '</div>' +
      '</a>'
    );
  });

  // ---- Phone card variants with Add to Cart / Buy Now (preview: ?trend=a or ?trend=b) ----
  var trendVariant = 'b';
  var heartSvg = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.2-9.4C1.7 7.7 3.6 4.5 7 4.5c2 0 3.5 1 5 2.8 1.5-1.8 3-2.8 5-2.8 3.4 0 5.3 3.2 4.2 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"/></svg>';
  function variantTile(item, isJewel) {
    var seriesLabel = isJewel ? itemGroupLabel(item) : seriesTitleCase(item.series);
    var heading = isJewel ? (item.note || item.colour || item.shade || seriesLabel) : (item.material || item.type || '');
    var href = (isJewel ? 'jewellery-accessories.html?open=' : 'collections.html?open=') + encodeURIComponent(item.id);
    var inWish = wishlistGetItems().indexOf(item.id) !== -1;
    var actions =
      '<div class="cur-act">' +
        '<button type="button" class="cur-btn cur-add" data-act="add" data-pid="' + item.id + '">Add to Cart</button>' +
        '<button type="button" class="cur-btn cur-buy" data-act="buy" data-pid="' + item.id + '">Buy Now</button>' +
      '</div>';
    var heart = '<button type="button" class="cur-heart' + (inWish ? ' on' : '') + '" data-act="heart" data-pid="' + item.id + '" aria-label="Save to wishlist">' + heartSvg + '</button>';
    if (trendVariant === 'b') {
      var gal = (item.images && item.images.length ? item.images : [item.image]).filter(function (u) { return u && u !== item.image; }).slice(0, 3);
      var thumbs = gal.map(function (u) { return '<span class="cur-th"><img src="' + u + '" alt="" loading="lazy"></span>'; }).join('');
      return '<a class="curated-tile cur-v cur-vb" href="' + href + '">' +
        '<div class="cur-collage' + (gal.length ? '' : ' solo') + '">' + (gal.length ? '<div class="cur-thumbs">' + thumbs + '</div>' : '') +
          '<div class="cur-main"><img src="' + item.image + '" alt="" loading="lazy"><span class="cur-id">' + item.id + '</span></div></div>' +
        '<div class="cur-info"><div class="cur-info-row"><div><span class="cur-series">' + seriesLabel + '</span><h3 class="cur-name">' + heading + '</h3>' + curatedPriceHtml(item) + '</div>' + heart + '</div>' + actions + '</div>' +
      '</a>';
    }
    return '<a class="curated-tile cur-v cur-va" href="' + href + '">' +
      '<div class="cur-media"><img src="' + item.image + '" alt="" loading="lazy"><span class="id-badge">' + item.id + '</span></div>' +
      '<div class="cur-info"><div class="cur-info-row"><div><span class="cur-series">' + seriesLabel + '</span><h3 class="cur-name">' + heading + '</h3>' + curatedPriceHtml(item) + '</div>' + heart + '</div>' + actions + '</div>' +
    '</a>';
  }
  var variantHtml = picks.map(function (p, i) { return variantTile(i === jewelSlot ? jewelPick : p, i === jewelSlot); });
  function findItem(id) { return window.PRODUCTS.filter(function (x) { return x.id === id; })[0]; }
  if (trendVariant && !grid.__actWired) {
    grid.__actWired = true;
    grid.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      var p = findItem(b.getAttribute('data-pid'));
      if (!p) return;
      var act = b.getAttribute('data-act');
      if (act === 'add' && cartGetItems().indexOf(p.id) !== -1) { openCartDrawer(); return; }
      if (act === 'heart') {
        var has = wishlistGetItems().indexOf(p.id) !== -1;
        if (has) wishlistRemoveItem(p.id); else wishlistAddItem(p);
        grid.querySelectorAll('.cur-heart[data-pid="' + p.id + '"]').forEach(function (h) { h.classList.toggle('on', !has); });
      } else if (act === 'add') {
        cartAddItem(p, 1);
        syncTrendingButtons(grid);
      } else if (act === 'buy') {
        cartAddItem(p, 1);
        openCartDrawer();
      }
    }, true);
  }

  // Phones get the big auto-advancing carousel; larger screens keep the grid.
  var mq = window.matchMedia ? window.matchMedia('(max-width: 640px)') : null;
  function render() {
    if (grid.__teardown) grid.__teardown();
    if (mq && mq.matches) {
      grid.classList.toggle('cur-variant-a', trendVariant === 'a');
      grid.classList.toggle('cur-variant-b', trendVariant === 'b');
      initCuratedCarousel(grid, trendVariant ? variantHtml : tilesHtml);
    } else {
      grid.innerHTML = tilesHtml.join('');
    }
    initTouchRevealTiles();
  }
  render();
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', render); else if (mq.addListener) mq.addListener(render); }
}


/* ---------- Homepage: JS-driven static hero positioning ----------
   Deliberately not pure CSS position:sticky — sticky silently stops
   working if ANY ancestor has certain transform/filter/perspective
   properties, which is easy to trip on unintentionally as a site
   grows.

   Behavior (modelled on siahbyahadishika.com): the hero is FULLY
   STATIC. It is fixed permanently just below the sticky header and
   sized to fill the rest of the viewport, so it never moves at all —
   there is no absolute↔fixed handoff on scroll (that handoff was the
   source of the jitter where the banner slid under the header). The
   in-flow wrapper is a same-size spacer; all content after it scrolls
   up and over the banner, and since the banner stays fixed behind
   that opaque, higher-z content, it never reappears further down.
   No scroll listener needed — only re-layout on resize. */
function initPinnedHero() {
  var wrapper = document.querySelector('.hero-pin-wrapper');
  var hero = document.querySelector('.hero-banner-pinned');
  if (!wrapper || !hero) return;
  var header = document.querySelector('header.site-header');

  // The banner artwork is authored at 1900x540 (ratio 3.52:1). On
  // desktop the hero height follows that ratio at full viewport width,
  // so the images display essentially uncropped; it's floored at 460px
  // (so the overlay text always fits) and capped at the space below the
  // header. On mobile the hero fills the viewport below the header as
  // before — a 3.52:1 image on a portrait screen crops regardless, and
  // the gradient + text carry the layout there.
  var BANNER_RATIO = 1900 / 640;

  function layout() {
    var headerH = header ? header.offsetHeight : 0;
    hero.classList.add('is-fixed');
    hero.style.position = 'fixed';
    hero.style.top = headerH + 'px';
    hero.style.left = '0';
    hero.style.right = '0';

    if (window.innerWidth <= 880) {
      // 100svh = the SMALL viewport height, i.e. the size when the
      // browser's address bar is fully visible. Unlike
      // window.innerHeight (which grows as the address bar collapses
      // during scroll), this value never changes — so the hero can't
      // suddenly resize mid-scroll and jolt the page. Browsers without
      // svh support (very old) fall back to the plain vh value above it.
      var heightExpr = 'calc(100vh - ' + headerH + 'px)';
      var heightExprSvh = 'calc(100svh - ' + headerH + 'px)';
      hero.style.height = heightExpr;
      hero.style.height = heightExprSvh;
      wrapper.style.height = heightExpr;
      wrapper.style.height = heightExprSvh;
    } else {
      var maxH = window.innerHeight - headerH;
      var ratioH = Math.round(window.innerWidth / BANNER_RATIO);
      var heroH = Math.min(Math.max(ratioH, 540), maxH);
      hero.style.height = heroH + 'px';
      wrapper.style.height = heroH + 'px';
    }
  }

  layout();
  window.addEventListener('resize', layout);
  // Re-run once everything (fonts, images) has loaded, in case the
  // header height changed after first paint.
  window.addEventListener('load', layout);
}
/* ---------- Customer account page ---------- */
(function () {
  if (!document.getElementById('account-content')) return;

  var accountData = null;
  var currentReceipt = null; // { source, id }

  function money(n) {
    return Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function shortDate(d) {
    return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function longDate(d) {
    return new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function parseItems(raw) {
    if (Array.isArray(raw)) return raw;
    try { return JSON.parse(raw || '[]'); } catch (e) { return []; }
  }
  function itemImage(items) {
    for (var i = 0; i < items.length; i++) {
      var p = (window.PRODUCTS || []).filter(function (x) { return x.id === items[i].id; })[0];
      if (p && p.image) return p.image;
      if (items[i].image) return items[i].image;
    }
    return '';
  }
  function itemsSummary(items) {
    if (!items.length) return 'No items on record';
    var first = items[0];
    var name = first.name || first.material || first.id || 'Item';
    var extra = items.length > 1 ? ' + ' + (items.length - 1) + ' more' : '';
    var qty = Number(first.qty) || 1;
    return name + (qty > 1 ? ' \u00d7 ' + qty : '') + extra;
  }

  function statusBadge(status) {
    var s = String(status || '').toLowerCase();
    var label = s.replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
    var cls = 'warn';
    if (['delivered', 'delivered_direct_pay', 'paid'].indexOf(s) !== -1) cls = 'good';
    if (['cancelled', 'refunded', 'refunded_giftcard', 'payment_error'].indexOf(s) !== -1) cls = 'bad';
    if (s === 'delivered_direct_pay') label = 'Delivered';
    if (s === 'refunded_giftcard') label = 'Refunded to gift card';
    if (s === 'cod_pending') { label = 'Cash on delivery'; cls = 'warn'; }
    return '<span class="acct-badge ' + cls + '">' + esc(label) + '</span>';
  }

  // ---- Rendering ----
  function renderGiftCard(data) {
    var card = document.getElementById('acct-gift-card');
    // Only show the block at all if there's a balance or any history —
    // an empty "AED 0.00" panel is noise for most customers.
    if (!data.giftCardBalance && !(data.giftHistory || []).length) {
      card.style.display = 'none';
      return;
    }
    card.style.display = 'block';
    document.getElementById('acct-gift-balance').textContent = 'AED ' + money(data.giftCardBalance);

    var histEl = document.getElementById('acct-gift-history');
    var hist = data.giftHistory || [];
    if (!hist.length) { histEl.innerHTML = ''; return; }

    histEl.innerHTML = '<p class="gh-title">History</p>' + hist.map(function (h) {
      var sign = h.type === 'credit' ? '+ ' : '\u2212 ';
      return '<div class="gh-row">' +
        '<div><p class="gh-label">' + esc(h.label) + (h.reference ? ' \u00b7 ' + esc(h.reference) : '') + '</p>' +
        '<p class="gh-date">' + shortDate(h.date) + '</p></div>' +
        '<span class="gh-amt ' + h.type + '">' + sign + money(h.amount) + '</span>' +
      '</div>';
    }).join('');
  }

  function timeLeftToExpire(createdAt) {
    var cutoff = new Date(createdAt).getTime() + 24 * 60 * 60 * 1000;
    var remaining = cutoff - Date.now();
    if (remaining <= 0) return 'any moment now';
    var h = Math.floor(remaining / (60 * 60 * 1000));
    var m = Math.floor((remaining % (60 * 60 * 1000)) / (60 * 1000));
    return h + 'h ' + m + 'm';
  }

  function renderOrders(data) {
    document.getElementById('acct-count-online').textContent = data.onlineOrders.length;
    document.getElementById('acct-count-shop').textContent = data.shopSales.length;

    var onlineEl = document.getElementById('acct-list-online');
    onlineEl.innerHTML = data.onlineOrders.length
      ? data.onlineOrders.map(function (o) {
          var items = parseItems(o.items);
          var img = itemImage(items);
          // A truly "pending" order hasn't been paid yet — there's
          // nothing to receipt, and it's also the one status subject to
          // cleanup-pending-orders.js's 24-hour window, so it gets a
          // countdown instead of being clickable. Cash on Delivery
          // orders are real, permanent orders and never get this
          // treatment, even though payment is also still outstanding.
          var isPending = o.status === 'pending';
          var countdown = isPending
            ? '<p class="ao-countdown">Reserved for you \u2014 complete payment within ' + timeLeftToExpire(o.created_at) + ' to keep this order</p>' +
              '<button type="button" class="continue-payment-btn" data-order-id="' + esc(o.id) + '">Continue Payment</button>' +
              '<p class="acct-msg" data-order-error="' + esc(o.id) + '"></p>'
            : '';
          return '<div class="acct-order' + (isPending ? ' pending' : '') + '" data-source="online" data-id="' + esc(o.id) + '"' + (isPending ? ' data-pending="1"' : '') + '>' +
            (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '') +
            '<div class="ao-mid">' +
              '<p class="ao-ref">' + esc(o.order_number || o.id) + '</p>' +
              '<p class="ao-items">' + esc(itemsSummary(items)) + '</p>' +
              '<p class="ao-date">' + shortDate(o.created_at) + '</p>' +
              countdown +
            '</div>' +
            '<div class="ao-right"><p class="ao-total">AED ' + money(o.total) + '</p>' + statusBadge(o.status) + '</div>' +
          '</div>';
        }).join('')
      : '<p class="acct-empty">No online orders yet.</p>';

    var shopEl = document.getElementById('acct-list-shop');
    shopEl.innerHTML = data.shopSales.length
      ? data.shopSales.map(function (s) {
          var items = parseItems(s.items);
          var img = itemImage(items);
          return '<div class="acct-order" data-source="shop" data-id="' + esc(s.id) + '">' +
            (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '') +
            '<div class="ao-mid">' +
              '<p class="ao-ref">' + esc(s.bill_number) + '</p>' +
              '<p class="ao-items">' + esc(itemsSummary(items)) + '</p>' +
              '<p class="ao-date">' + shortDate(s.created_at) + '</p>' +
            '</div>' +
            '<div class="ao-right"><p class="ao-total">AED ' + money(s.total) + '</p>' +
              '<span class="acct-badge good">In store</span></div>' +
          '</div>';
        }).join('')
      : '<p class="acct-empty">No in-store purchases on record for this email.</p>';

    document.querySelectorAll('.acct-order').forEach(function (row) {
      if (row.getAttribute('data-pending') === '1') return; // nothing to show a receipt for yet
      row.addEventListener('click', function () {
        showReceipt(row.getAttribute('data-source'), row.getAttribute('data-id'));
      });
    });

    // "Continue Payment": the original Nomod session has almost
    // certainly expired by now, so this asks the server to create a
    // fresh one for the same order (re-verifying price/availability)
    // rather than trying to relink to a dead session.
    document.querySelectorAll('.continue-payment-btn').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation(); // the row itself has no click handler for pending orders, but keep this defensive
        var orderId = btn.getAttribute('data-order-id');
        var errorEl = document.querySelector('[data-order-error="' + orderId + '"]');
        if (errorEl) { errorEl.textContent = ''; errorEl.className = 'acct-msg'; }
        btn.disabled = true;
        var originalText = btn.textContent;
        btn.textContent = 'Preparing payment\u2026';

        fetch('/.netlify/functions/resume-nomod-checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitorToken: gateGetCookie('pavnika_verified'), orderId: orderId })
        })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
          .then(function (result) {
            if (!result.ok || (!result.data.checkoutUrl && !result.data.directPaid)) {
              btn.disabled = false;
              btn.textContent = originalText;
              if (errorEl) {
                errorEl.textContent = result.data.error || 'Could not continue this order right now. Please try again.';
                errorEl.className = 'acct-msg error';
              }
              return;
            }
            // Freshly re-checked store credit fully covered it — the
            // order is already finalized server-side, no Nomod involved.
            if (result.data.directPaid) {
              window.location.href = '/order-success.html?ref=' + encodeURIComponent(result.data.referenceId);
              return;
            }
            window.location.href = result.data.checkoutUrl;
          })
          .catch(function () {
            btn.disabled = false;
            btn.textContent = originalText;
            if (errorEl) {
              errorEl.textContent = 'Network error. Please check your connection and try again.';
              errorEl.className = 'acct-msg error';
            }
          });
      });
    });

    // Keep the countdown honest without needing a manual refresh —
    // cheap since it only touches already-in-memory order data, same
    // pattern as the admin panel's "Awaiting dispatch" auto-refresh.
    if (!renderOrders._intervalStarted) {
      renderOrders._intervalStarted = true;
      setInterval(function () {
        if (accountData) renderOrders(accountData);
      }, 60000);
    }
  }

  function render(data) {
    accountData = data;
    document.getElementById('acct-email').textContent = data.email;
    renderGiftCard(data);
    renderOrders(data);
    document.getElementById('acct-total-amount').textContent = 'AED ' + money(data.totalSpent);
    document.getElementById('acct-total-sub').textContent =
      data.orderCount + (data.orderCount === 1 ? ' order' : ' orders');

    document.getElementById('account-loading').style.display = 'none';
    document.getElementById('account-content').style.display = 'block';
  }

  // ---- Receipt ----
  // Reduces whatever's actually in payment_method (a raw Nomod response
  // like "visa"/"card", "Nomod (confirmed manually)" from a logged
  // manual sale, "Bank Transfer", "Cash", "COD", or already one of the
  // clean admin-set categories) down to one customer-facing label. This
  // used to just guess from the order's status instead of looking at
  // the real payment_method field at all — which meant anything that
  // wasn't literally cash-on-delivery got labelled "Card (Nomod)" even
  // when it plainly wasn't (a bank transfer order, for instance).
  function paymentModeLabel(order) {
    var v = String(order.payment_method || '').toLowerCase();
    if (v.indexOf('cash') !== -1 || v === 'cod') return 'Cash';
    if (v.indexOf('bank') !== -1 || v.indexOf('transfer') !== -1) return 'Bank Transfer';
    if (v) return 'Card'; // Nomod (confirmed manually), visa, mastercard, card, any other gateway string
    // No payment_method recorded at all (an older order, or a gap in
    // some other flow) — fall back to the old cod-vs-not-cod guess from
    // status rather than showing nothing on the receipt.
    return /cod/i.test(String(order.status || '')) ? 'Cash' : null;
  }

  function showReceipt(source, id) {
    var rec = null;
    if (source === 'online') {
      var o = accountData.onlineOrders.filter(function (x) { return String(x.id) === String(id); })[0];
      if (!o) return;
      rec = {
        reference: o.order_number || o.id,
        date: o.created_at,
        items: parseItems(o.items),
        subtotal: o.subtotal != null ? o.subtotal : o.total,
        discount: o.discount_amount || 0,
        promo: o.promo_code || '',
        shippingFee: o.shipping_fee || 0,
        total: o.total,
        status: o.status,
        mode: paymentModeLabel(o),
        payments: o.payment_method ? [{ label: o.payment_method, amount: o.total }] : [],
        returns: o.returns || []
      };
    } else {
      var s = accountData.shopSales.filter(function (x) { return String(x.id) === String(id); })[0];
      if (!s) return;
      var breakdown = s.payment_breakdown;
      if (typeof breakdown === 'string') {
        try { breakdown = JSON.parse(breakdown); } catch (e) { breakdown = null; }
      }
      var payments = Array.isArray(breakdown) && breakdown.length
        ? breakdown.map(function (p) {
            return {
              label: String(p.method || '').replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }),
              amount: p.amount
            };
          })
        : (s.payment_method ? [{ label: s.payment_method, amount: s.total }] : []);
      rec = {
        reference: s.bill_number,
        date: s.created_at,
        items: parseItems(s.items),
        subtotal: s.subtotal != null ? s.subtotal : s.total,
        discount: s.discount_amount || 0,
        promo: '',
        total: s.total,
        // In-store sales are always completed at the point of sale —
        // "mode" here would just duplicate the "Paid by" breakdown
        // already shown below, so it's left out for this source only.
        status: 'paid',
        mode: null,
        payments: payments,
        // In-store returns (pos_returns) aren't attached per-sale by
        // account-get-summary.js today, only rolled into the aggregate
        // Gift Card history above -- left empty here rather than
        // guessing, so this receipt just doesn't show a return section
        // for an in-store sale yet.
        returns: []
      };
    }

    currentReceipt = { source: source, id: id };

    document.getElementById('rc-meta').innerHTML =
      '<div class="rc-row"><span>Reference</span><span>' + esc(rec.reference) + '</span></div>' +
      '<div class="rc-row"><span>Date</span><span>' + longDate(rec.date) + '</span></div>' +
      '<div class="rc-row"><span>Customer</span><span>' + esc(accountData.name || accountData.email) + '</span></div>';

    document.getElementById('rc-payment-status').innerHTML =
      '<div class="rc-row"><span>Payment Status</span><span>' + statusBadge(rec.status) + '</span></div>' +
      (rec.mode ? '<div class="rc-row"><span>Payment Mode</span><span>' + esc(rec.mode) + '</span></div>' : '');

    document.getElementById('rc-items').innerHTML = rec.items.length
      ? rec.items.map(function (it) {
          var qty = Number(it.qty) || 1;
          var price = Number(it.price) || 0;
          var orig = Number(it.originalPrice) > price ? Number(it.originalPrice) : 0;
          return '<div class="rc-item">' +
            '<div><span>' + esc((it.id ? it.id + ' \u2014 ' : '') + (it.name || it.material || 'Item')) + '</span>' +
            (orig ? '<p class="rc-item-sub"><s>' + money(orig) + '</s> \u2192 ' + money(price) + (qty > 1 ? ' \u00d7 ' + qty : '') + ' \u00b7 <span style="color:#3B6D11; font-weight:600;">Sale \u2212' + Math.round((1 - price / orig) * 100) + '%</span></p>'
              : (qty > 1 ? '<p class="rc-item-sub">' + qty + ' \u00d7 ' + money(price) + '</p>' : '')) + '</div>' +
            '<span>' + money(price * qty) + '</span>' +
          '</div>';
        }).join('')
      : '<p class="rc-item-sub">No items on record.</p>';

    // Sale-price savings (original vs. charged) -- only when an item carries originalPrice.
    var rcOrig = 0, rcSale = 0;
    rec.items.forEach(function (it) {
      var q = Number(it.qty) || 1, cur = Number(it.price) || 0;
      rcOrig += (Number(it.originalPrice) > cur ? Number(it.originalPrice) : cur) * q; rcSale += cur * q;
    });
    var rcSavings = Math.round((rcOrig - rcSale) * 100) / 100;
    var totalsHtml = '';
    if (rcSavings > 0) {
      totalsHtml += '<div class="rc-row"><span>Original price</span><span>' + money(rcOrig) + '</span></div>' +
        '<div class="rc-row" style="color:#3B6D11; font-weight:600;"><span>Sale discount</span><span>\u2212 ' + money(rcSavings) + '</span></div>';
    }
    totalsHtml += '<div class="rc-row"><span>Subtotal</span><span>' + money(rec.subtotal) + '</span></div>';
    if (Number(rec.discount) > 0) {
      totalsHtml += '<div class="rc-row"><span>Discount' + (rec.promo ? ' (' + esc(rec.promo) + ')' : '') +
        '</span><span>\u2212 ' + money(rec.discount) + '</span></div>';
    }
    if (Number(rec.shippingFee) > 0) {
      totalsHtml += '<div class="rc-row"><span>Shipping (non-refundable)</span><span>' + money(rec.shippingFee) + '</span></div>';
    }
    totalsHtml += '<div class="rc-grand"><span>Total</span><span>AED ' + money(rec.total) + '</span></div>';
    document.getElementById('rc-totals').innerHTML = totalsHtml;

    var payEl = document.getElementById('rc-payment');
    payEl.innerHTML = rec.payments.length
      ? '<p class="rc-pay-label">Paid by</p>' + rec.payments.map(function (p) {
          return '<div class="rc-row"><span>' + esc(p.label) + '</span><span>' + money(p.amount) + '</span></div>';
        }).join('')
      : '';
    payEl.style.display = rec.payments.length ? 'block' : 'none';

    // Return/refund history — previously the only place this ever
    // appeared to the customer was the one-off return confirmation
    // email, with no lasting record on the account page or the
    // printable receipt itself. RETURN_METHOD_LABEL mirrors the same
    // labels the admin side already uses for consistency.
    var RETURN_METHOD_LABEL = { cash: 'Cash', bank_transfer: 'Bank transfer', gift_card: 'Gift card' };
    var returnsEl = document.getElementById('rc-returns');
    if (returnsEl) {
      var returns = rec.returns || [];
      returnsEl.innerHTML = returns.length
        ? '<p class="rc-pay-label">Refund' + (returns.length > 1 ? 's' : '') + ' issued</p>' +
          returns.map(function (r) {
            var items = Array.isArray(r.items_returned) ? r.items_returned : [];
            var itemNames = items.map(function (it) { return it.name || it.id; }).filter(Boolean).join(', ');
            return '<div class="rc-return-entry">' +
              (itemNames ? '<p class="rc-return-items">' + esc(itemNames) + '</p>' : '') +
              '<div class="rc-row"><span>' + longDate(r.created_at) + '</span><span>− ' + money(r.refund_amount) + '</span></div>' +
              '<div class="rc-row"><span>Refunded via</span><span>' + esc(RETURN_METHOD_LABEL[r.refund_method] || r.refund_method) + '</span></div>' +
            '</div>';
          }).join('')
        : '';
      returnsEl.style.display = returns.length ? 'block' : 'none';
    }

    // Real, scannable CODE128 barcode — same library already used for
    // the printable saree tags — encoding this receipt's own reference
    // number, so a receipt can be looked up again with a scan instead
    // of typing it in (see the admin Orders barcode-scan button).
    document.getElementById('rc-barcode-text').textContent = rec.reference;
    if (typeof JsBarcode !== 'undefined') {
      try {
        JsBarcode('#rc-barcode-svg', String(rec.reference), {
          format: 'CODE128', width: 1.6, height: 40, displayValue: false, margin: 0
        });
      } catch (e) {
        console.error('Could not render receipt barcode:', e);
        document.getElementById('rc-barcode').style.display = 'none';
      }
    }

    document.getElementById('receipt-msg').textContent = '';
    document.getElementById('receipt-msg').className = 'acct-msg';
    document.getElementById('account-content').style.display = 'none';
    document.getElementById('receipt-view').style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  document.getElementById('receipt-back').addEventListener('click', function () {
    document.getElementById('receipt-view').style.display = 'none';
    document.getElementById('account-content').style.display = 'block';
    currentReceipt = null;
  });

  // Download uses the browser's own print-to-PDF rather than bundling a
  // PDF library — it's instant, adds no page weight, and on phones the
  // share sheet offers "Save as PDF" or sending it on directly.
  document.getElementById('receipt-download').addEventListener('click', function () {
    window.print();
  });

  document.getElementById('receipt-email').addEventListener('click', function () {
    if (!currentReceipt) return;
    var btn = document.getElementById('receipt-email');
    var msg = document.getElementById('receipt-msg');
    btn.disabled = true;
    btn.textContent = 'Sending…';
    msg.className = 'acct-msg';
    msg.textContent = '';

    fetch('/.netlify/functions/account-email-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        visitorToken: gateGetCookie('pavnika_verified'),
        source: currentReceipt.source,
        id: currentReceipt.id
      })
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
      .then(function (res) {
        btn.disabled = false;
        btn.textContent = 'Email it to me';
        if (!res.ok) {
          msg.className = 'acct-msg error';
          msg.textContent = res.data.error || 'Could not send the receipt.';
          return;
        }
        msg.className = 'acct-msg success';
        msg.textContent = 'Sent to ' + accountData.email;
      })
      .catch(function () {
        btn.disabled = false;
        btn.textContent = 'Email it to me';
        msg.className = 'acct-msg error';
        msg.textContent = 'Network error — please try again.';
      });
  });

  // ---- Tabs ----
  document.querySelectorAll('.acct-tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      var channel = tab.getAttribute('data-channel');
      document.querySelectorAll('.acct-tab').forEach(function (t) { t.classList.remove('active'); });
      tab.classList.add('active');
      document.getElementById('acct-list-online').style.display = channel === 'online' ? 'block' : 'none';
      document.getElementById('acct-list-shop').style.display = channel === 'shop' ? 'block' : 'none';
    });
  });

  // ---- Offers & updates switch ----
  function initOffersToggle(token) {
    var box = document.getElementById('acct-offers-toggle');
    var label = document.querySelector('.acct-switch-label');
    if (!box) return;
    function show() { if (label) label.textContent = box.checked ? 'On' : 'Off'; }
    function call(payload) {
      payload.visitorToken = token;
      return fetch('/.netlify/functions/account-marketing-pref', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); });
    }
    box.checked = false; show();
    call({ action: 'get' }).then(function (res) {
      if (res.ok) { box.checked = !!res.data.optIn; show(); }
    }).catch(function () {});
    box.addEventListener('change', function () {
      var wanted = box.checked;
      show();
      call({ action: 'set', optIn: wanted }).then(function (res) {
        if (!res.ok) { box.checked = !wanted; show(); }
      }).catch(function () { box.checked = !wanted; show(); });
    });
  }

  // ---- Load ----
  window.initAccountPage = function () {
    var token = gateGetCookie('pavnika_verified');
    initOffersToggle(token);
    fetch('/.netlify/functions/account-get-summary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorToken: token })
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
      .then(function (res) {
        if (!res.ok) {
          var _l=document.getElementById('account-loading');_l.className='acct-loading';_l.textContent =
            res.data.error || 'Could not load your account.';
          return;
        }
        render(res.data);
      })
      .catch(function () {
        var _l2=document.getElementById('account-loading');_l2.className='acct-loading';_l2.textContent =
          'Could not reach the server. Please check your connection and try again.';
      });
  };
})();

/* ---------- "Your selection is waiting" reminder popup ----------
   Shown when items have sat untouched in the cart for 3 days or more.
   A plain reminder; if we have emailed this customer an offer that is
   still usable, it reminds them of that code instead. At most once a
   day and 3 times per untouched stretch, never on payment pages. */
(function () {
  var page = (window.location.pathname.split('/').pop() || 'home').toLowerCase().replace(/\.html$/, '');
  var skip = ['checkout', 'payment', 'order-success', 'index', 'admin', 'pos', 'scan', 'unsubscribe', 'account'];
  if (skip.indexOf(page) !== -1) return;

  var IDLE_MS = 3 * 24 * 60 * 60 * 1000;
  var DAY_MS = 24 * 60 * 60 * 1000;
  var MAX_SHOWS = 3;
  var STATE_KEY = 'pavnika_cart_reminder';

  function readState() { try { return JSON.parse(localStorage.getItem(STATE_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function writeState(st) { try { localStorage.setItem(STATE_KEY, JSON.stringify(st)); } catch (e) { /* ignore */ } }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function localLastChange() {
    var v = 0;
    try { v = Number(localStorage.getItem('pavnika_cart_changed')) || 0; } catch (e) { /* ignore */ }
    if (!v) {
      // Cart existed before tracking began: start its clock now.
      v = Date.now();
      try { localStorage.setItem('pavnika_cart_changed', String(v)); } catch (e) { /* ignore */ }
    }
    return v;
  }

  function show(ids, offer, lastChange) {
    if (document.getElementById('crp-pop')) return;
    var products = (window.PRODUCTS || []);
    var items = ids.map(function (id) { return products.find(function (p) { return p.id === id; }); }).filter(Boolean);
    if (!items.length) return;
    var thumbs = items.slice(0, 3).map(function (p) { return '<img src="' + esc(p.image) + '" alt="" loading="lazy">'; }).join('');
    var count = items.length + (items.length === 1 ? ' selection' : ' selections') + ' in your cart';
    var offerHtml = '';
    if (offer) {
      var until = '';
      try { until = new Date(offer.expiresAt).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true }); } catch (e) { /* ignore */ }
      offerHtml = '<div class="crp-offer"><div class="crp-offer-top"><b>' + esc(offer.code) + '</b><button type="button" class="crp-copy" aria-label="Copy code">Copy</button></div><div class="crp-offer-bottom"><small>Valid until ' + esc(until) + '</small><span class="crp-pct">' + esc(offer.type === 'amount' ? 'AED ' + offer.maxDiscount + ' off' : (Math.round(offer.percent * 100) / 100) + '% off') + '</span></div></div>';
    }
    var el = document.createElement('div');
    el.id = 'crp-pop';
    el.className = 'crp-pop';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Your curated selection awaits');
    el.innerHTML =
      '<button type="button" class="crp-x" aria-label="Close">&times;</button>' +
      '<div class="crp-body">' +
        '<p class="crp-eyebrow">' + (offer ? 'Your offer is waiting' : 'Still thinking it over?') + '</p>' +
        '<p class="crp-title">Your curated selection awaits</p>' +
        '<p class="crp-text">' + (offer
          ? 'Your personal offer is still active. Use it on your selection before it ends.'
          : 'The pieces you chose are still available. Return to your selection whenever you are ready.') + '</p>' +
        '<div class="crp-thumbs">' + thumbs + '<span>' + count + '</span></div>' +
        offerHtml +
        '<button type="button" class="crp-cta">' + (offer ? 'Use my offer' : 'View my selection') + '</button>' +
        '<button type="button" class="crp-later">Maybe later</button>' +
      '</div>';
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('is-in'); });

    // Count this showing right away, so closing the tab can't repeat it.
    var st = readState();
    var same = st.stretch === lastChange;
    writeState({ stretch: lastChange, shown: (same ? (st.shown || 0) : 0) + 1, lastShown: Date.now() });

    function close() { el.classList.remove('is-in'); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 350); }
    el.querySelector('.crp-x').addEventListener('click', close);
    el.querySelector('.crp-later').addEventListener('click', close);
    var copyBtn = el.querySelector('.crp-copy');
    if (copyBtn && offer) copyBtn.addEventListener('click', function () {
      function done() { copyBtn.textContent = 'Copied'; setTimeout(function () { copyBtn.textContent = 'Copy'; }, 1800); }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(offer.code).then(done, done); return; }
      } catch (e) { /* fall through */ }
      var ta = document.createElement('textarea'); ta.value = offer.code; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e) { /* ignore */ }
      document.body.removeChild(ta); done();
    });
    el.querySelector('.crp-cta').addEventListener('click', function () {
      close();
      // With an offer: straight to checkout with the code applied for them.
      if (offer) { window.location.href = 'checkout.html?promo=' + encodeURIComponent(offer.code); return; }
      if (typeof openCartDrawer === 'function') openCartDrawer(); else window.location.href = 'checkout.html';
    });
  }

  function decide(lastChange, offer) {
    if (!lastChange || Date.now() - lastChange < IDLE_MS) return;
    var ids = typeof cartGetItems === 'function' ? cartGetItems() : [];
    if (!ids.length) return;
    var st = readState();
    var shown = st.stretch === lastChange ? (st.shown || 0) : 0;
    if (shown >= MAX_SHOWS) return;
    if (st.stretch === lastChange && st.lastShown && Date.now() - st.lastShown < DAY_MS) return;
    // Don't pop up over an open drawer or login overlay.
    if (document.getElementById('gate-overlay-root') || document.querySelector('.cart-drawer-overlay.is-open, #cart-drawer-overlay.is-open')) return;
    show(ids, offer, lastChange);
  }

  function run() {
    var ids = typeof cartGetItems === 'function' ? cartGetItems() : [];
    if (!ids.length) return;
    var token = typeof getVisitorToken === 'function' ? getVisitorToken() : null;
    var local = localLastChange();
    if (!token) { decide(local, null); return; }
    fetch('/.netlify/functions/get-cart-reminder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorToken: token })
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        // Server time is shared across devices; fall back to this browser's.
        var last = d && d.cartUpdatedAt ? new Date(d.cartUpdatedAt).getTime() : local;
        decide(last, d ? d.offer : null);
      })
      .catch(function () { decide(local, null); });
  }

  // Give the page (and the cart sync) a few seconds to settle first.
  window.addEventListener('load', function () { setTimeout(run, 4000); });
})();
