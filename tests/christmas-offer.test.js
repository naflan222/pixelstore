'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { freshSqlitePath, withServer } = require('./helpers');

const cutoff = Date.parse('2026-12-26T18:30:00Z');
const billing = {
  full_name: 'Holiday Shopper', email: 'holiday@example.test',
  phone: '0771234567', address: 'Sample address, Colombo', payment_method: 'cash',
};

test('Christmas pricing, coupons, delivery, invoices and expiry', async t => {
  let now = cutoff - 1;
  await withServer(t, {
    DB_ENGINE: 'sqlite', SQLITE_DB_PATH: freshSqlitePath(), NODE_ENV: 'test', SEED_DEMO_DATA: 'true',
  }, async ({ db, makeSession }) => {
    const owner = makeSession();
    const guest = makeSession();
    const member = makeSession();
    assert.equal((await owner.post('/api/auth/login', { username: 'demo', password: 'demo1234' })).status, 200);
    assert.equal((await member.post('/api/auth/register', {
      username: 'holidaycustomer', email: billing.email, password: 'Sample-password-2026',
    })).status, 200);
    assert.equal((await member.post('/api/auth/login', { username: 'holidaycustomer', password: 'Sample-password-2026' })).status, 200);

    assert.equal(await require('../server/promotions').launch(db), true);
    const bundle = (await guest.get('/api/promotions')).data.promotions.find(promotion => promotion.slug === 'gopro-hero13-bundle');
    assert.equal(bundle.show_popup, 0);
    assert.equal(bundle.status, 'active');

    const item = await db.get("SELECT id FROM products WHERE slug = 'domeport'");
    const second = await db.get("SELECT id FROM products WHERE slug = 'fhstick'");
    await db.run('UPDATE products SET price = 101.13, old_price = 150, stock = 12 WHERE id = ?', item.id);
    await db.run('UPDATE products SET price = 33.15, stock = 12 WHERE id = ?', second.id);
    const options = [{ method: 'standard', enabled: true }, { method: 'express', enabled: true, fee: 500 }];
    await db.run('UPDATE store_settings SET shipping_fee = 250, delivery_options = ? WHERE id = 1', JSON.stringify(options));
    assert.equal((await owner.post('/api/admin/coupons', {
      code: 'HOLIDAY10', discount_type: 'percentage', discount_value: 10, usage_limit: 2,
    })).status, 201);

    for (const shopper of [guest, member]) {
      assert.equal((await shopper.post('/api/cart', { product_id: item.id, quantity: 2 })).status, 200);
      assert.equal((await shopper.post('/api/cart', { product_id: second.id })).status, 200);
    }
    const cart = (await guest.get('/api/cart')).data;
    assert.equal(cart.subtotal, 235.41);
    assert.equal(cart.christmas_discount, 11.77);
    assert.equal(cart.merchandise_total, 223.64);
    assert.equal(cart.offer_id, 'christmas-2026');
    const settings = (await guest.get('/api/checkout-settings')).data;
    assert.equal(settings.delivery_options.find(option => option.method === 'standard').fee, 0);
    assert.equal(settings.delivery_options.find(option => option.method === 'express').fee, 0);
    await db.run('UPDATE store_settings SET delivery_options = ? WHERE id = 1', JSON.stringify([options[0], { ...options[1], enabled: false }]));
    const disabled = (await guest.get('/api/checkout-settings')).data.delivery_options;
    assert.ok(!disabled.some(option => option.method === 'express'));
    await db.run('UPDATE store_settings SET delivery_options = ? WHERE id = 1', JSON.stringify(options));
    assert.equal((await guest.get('/api/promotions')).data.christmas_offer.ends_at, '2026-12-26T18:30:00Z');
    const quote = (await guest.post('/api/coupons/validate', { code: 'HOLIDAY10' })).data;
    assert.equal(quote.discount_amount, 22.36);
    assert.equal(quote.total, 201.28);

    for (const [shopper, method, couponCode, totalCents, totalDiscount] of [
      [guest, 'express', 'HOLIDAY10', 20128, 34.13],
      [member, 'standard', undefined, 22364, 11.77],
    ]) {
      const placed = await shopper.post('/api/orders', { ...billing, shipping_method: method,
        coupon_code: couponCode, checkout_quote: { offer_id: cart.offer_id, total_cents: totalCents } });
      assert.equal(placed.status, 200, JSON.stringify(placed.data));
      assert.equal(placed.data.total, totalCents / 100);
      assert.equal(placed.data.shipping_fee, 0);
      assert.equal(placed.data.discount_amount, totalDiscount);
      const persisted = await db.get('SELECT total, shipping_fee, discount_amount FROM orders WHERE id = ?', placed.data.order_id);
      assert.deepEqual([persisted.total, persisted.shipping_fee, persisted.discount_amount], [totalCents / 100, 0, totalDiscount]);
      const invoice = await shopper.request('GET', placed.data.invoice_url + '?format=html');
      assert.equal(invoice.status, 200);
      const invoiceHtml = await invoice.text();
      assert.match(invoiceHtml, /Delivery.*Free/);
      assert.ok(invoiceHtml.includes((totalCents / 100).toFixed(2)));
    }

    await guest.post('/api/cart', { product_id: item.id, quantity: 2 });
    const stale = (await guest.post('/api/coupons/validate', { code: 'HOLIDAY10' })).data;
    const stockBefore = (await db.get('SELECT stock FROM products WHERE id = ?', item.id)).stock;
    now = cutoff;
    const rejected = await guest.post('/api/orders', { ...billing, shipping_method: 'express', coupon_code: 'HOLIDAY10',
      checkout_quote: { offer_id: stale.offer_id, total_cents: Math.round(stale.total * 100) } });
    assert.equal(rejected.status, 409);
    assert.equal(rejected.data.code, 'CHECKOUT_CHANGED');
    assert.equal((await db.get('SELECT stock FROM products WHERE id = ?', item.id)).stock, stockBefore);
    assert.equal((await db.get("SELECT usage_count FROM coupons WHERE code = 'HOLIDAY10'")).usage_count, 1);
    assert.equal((await guest.get('/api/cart')).data.items.length, 1);
    assert.equal((await guest.get('/api/promotions')).data.christmas_offer, null);
    const expired = (await guest.get('/api/checkout-settings')).data;
    assert.equal(expired.delivery_options.find(option => option.method === 'standard').fee, 250);
    assert.equal(expired.delivery_options.find(option => option.method === 'express').fee, 500);
    const confirmed = await guest.post('/api/orders', { ...billing, shipping_method: 'express',
      checkout_quote: { offer_id: null, total_cents: 70226 } });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.data.total, 702.26);
  }, { offerClock: () => now });
});
