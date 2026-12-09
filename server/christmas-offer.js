'use strict';

const offer = Object.freeze({
  id: 'christmas-2026',
  percent: 5,
  ends_at: '2026-12-26T18:30:00Z',
});

function activeOffer(now = Date.now()) {
  return now < Date.parse(offer.ends_at) ? offer : null;
}

const toCents = amount => Math.round(Number(amount) * 100);

function merchandisePricing(items, campaign) {
  const cents = items.reduce((sum, item) => sum + toCents(item.price) * item.quantity, 0);
  const discount = campaign ? Math.round(cents * campaign.percent / 100) : 0;
  return {
    subtotal: cents / 100,
    christmas_discount: discount / 100,
    merchandise_total: (cents - discount) / 100,
    offer_id: campaign?.id || null,
  };
}

module.exports = { activeOffer, merchandisePricing, toCents };
