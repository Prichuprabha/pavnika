// netlify/functions/_offer-status.js
// Shared rules for a cart offer's state.
//   active       code still usable
//   used         customer redeemed it
//   deactivated  switched off by admin (or the code row no longer exists)
//   expired      ran out of time unused
// Only a live or a redeemed offer holds back the next offer; an expired
// or deactivated one does not.

const PAUSE_MS = 30 * 24 * 60 * 60 * 1000;

// promo: the promo_codes row; null = looked up but missing; undefined = not looked up.
function offerStatus(offer, promo, now) {
  if (!offer) return null;
  now = now || Date.now();
  if (promo === null) return 'deactivated';
  if (promo) {
    if (promo.used) return 'used';
    if (promo.active === false) return 'deactivated';
  }
  if (new Date(offer.expires_at).getTime() <= now) return 'expired';
  return 'active';
}

// Timestamp (ms) until which a new offer is blocked, or 0 when free to send.
function blockedUntil(offer, status, now) {
  now = now || Date.now();
  if (!offer) return 0;
  if (status === 'active') return new Date(offer.expires_at).getTime();
  if (status === 'used') {
    const t = new Date(offer.sent_at).getTime() + PAUSE_MS;
    return t > now ? t : 0;
  }
  return 0;
}

module.exports = { offerStatus, blockedUntil, PAUSE_MS };
