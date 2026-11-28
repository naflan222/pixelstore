// Unverified original ("was") prices must not appear on product pages.
// The database keeps old_price so a price can be restored if genuine pricing
// history is confirmed, but the storefront never renders it: neither the
// static HTML templates nor the client-side hydration in js/api-client.js,
// and the JSON-LD structured data in server/seo.js never included it.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'admin', 'android', 'whatsapp-bot', '.stagged-uploads']);

function htmlFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) htmlFiles(path.join(dir, entry.name), out);
    } else if (entry.name.endsWith('.html')) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

test('static product pages show no struck-through original price', () => {
  const offenders = [];
  for (const file of htmlFiles(ROOT)) {
    const html = fs.readFileSync(file, 'utf8');
    // A sale-price paragraph must contain only the current price.
    for (const match of html.matchAll(/<p class="sale-price[^>]*>([\s\S]*?)<\/p>/g)) {
      if (/<span>Rs\./.test(match[1])) offenders.push(path.relative(ROOT, file));
    }
  }
  assert.deepEqual([...new Set(offenders)], [], 'sale-price with old-price span');
});

test('advertised products show only their current price in the static template', () => {
  const cases = [
    ['single-product.html', 'Rs. 8,000'],
    ['wpdcase.html', 'Rs. 4,300'],
    ['3mstick.html', 'Rs. 8,500'],
  ];
  for (const [file, price] of cases) {
    const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const main = html.match(/<div class="p-title-price">([\s\S]*?)<\/div>/);
    assert.ok(main, `${file}: main price block`);
    assert.ok(main[1].includes(price), `${file}: shows ${price}`);
    assert.ok(!/<span>Rs\./.test(main[1]), `${file}: no old-price span in main price block`);
  }
});

test('storefront script never renders an old price', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'api-client.js'), 'utf8');
  assert.ok(!/money\([^)]*old_price/.test(src), 'no money(old_price) rendering');
  assert.ok(!/old_price \? '<span/.test(src), 'no old-price span rendering');
  // The API still returns old_price (kept in the database); only its
  // display is removed, so the data field itself is not asserted away here.
});

test('structured data never carries an original price', () => {
  const seo = fs.readFileSync(path.join(ROOT, 'server', 'seo.js'), 'utf8');
  assert.ok(!seo.includes('old_price'), 'seo.js has no old_price reference');
});
