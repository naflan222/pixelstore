'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/api-client.js'), 'utf8');

function trackingSnippet() {
  const start = source.indexOf('/* whatsapp-click-tracking:start */');
  const end = source.indexOf('/* whatsapp-click-tracking:end */');
  assert.ok(start !== -1 && end !== -1 && end > start, 'WhatsApp tracking snippet markers must exist in js/api-client.js');
  return source.slice(start, end);
}

function makeLink(classes, closestResult) {
  return {
    classList: { contains: (name) => classes.includes(name) },
    closest: (selector) => (closestResult && closestResult[selector]) || null,
  };
}

function runSnippet({ gtag } = {}) {
  const listeners = [];
  const sandbox = {
    window: { gtag },
    document: { addEventListener: (type, fn) => { listeners.push({ type, fn }); } },
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(trackingSnippet(), sandbox, { filename: 'whatsapp-click-tracking.js' });
  vm.runInContext('initWhatsAppClickTracking();', sandbox);
  return { sandbox, listeners };
}

test('js/api-client.js parses and wires WhatsApp click tracking once at boot', () => {
  new vm.Script(source, { filename: 'api-client.js' });
  assert.ok(source.includes("initWhatsAppClickTracking();"), 'boot must call initWhatsAppClickTracking()');
  assert.equal((source.match(/initWhatsAppClickTracking\(\)/g) || []).length, 2, 'init must be defined once and called once');
  assert.ok(source.includes('window.__pixelhouseWhatsAppTracking'), 'init must guard against duplicate listeners');
  assert.ok(source.includes('a[href*="wa.me/"]'), 'tracking must use one delegated wa.me selector');
});

test('WhatsApp click sends only a fixed link_location label, never message text or personal data', () => {
  const snippet = trackingSnippet();
  assert.ok(snippet.includes("gtag('event', 'whatsapp_click'"), 'must fire a whatsapp_click GA4 event');
  assert.ok(!snippet.includes('buildOrderMessage'), 'must not read the WhatsApp message');
  assert.ok(!snippet.includes('encodeURIComponent'), 'must not transmit message text');
  assert.ok(!snippet.includes('94777466675'), 'must not transmit the phone number');
  assert.ok(!snippet.includes('item_name'), 'must not transmit item data');
  assert.ok(snippet.includes("gtag('event', 'whatsapp_click', { link_location: linkLocation })"), 'event must send only link_location');
  assert.ok(snippet.includes('link_location'), 'must send only link_location');
});

test('delegated WhatsApp clicks fire exactly once per click, by location, and ignore other links', () => {
  const calls = [];
  const { sandbox, listeners } = runSnippet({ gtag: (command, name, params) => calls.push([command, name, params]) });
  assert.equal(listeners.length, 1, 'exactly one document click listener');
  assert.equal(listeners[0].type, 'click');
  const click = (link) => listeners[0].fn({ target: { closest: (sel) => (link ? link.closest(sel) : null) } });

  // Product button: closest('a[href*="wa.me/"]') returns the link itself.
  const product = makeLink(['btn-whatsapp'], { 'a[href*="wa.me/"]': null });
  product.closest = (sel) => (sel === 'a[href*="wa.me/"]' ? product : null);
  click(product);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'event');
  assert.equal(calls[0][1], 'whatsapp_click');
  assert.equal(calls[0][2].link_location, 'product_button');

  // Footer link: no button classes, closest footer matches.
  const footer = makeLink([], { 'a[href*="wa.me/"]': null, 'footer, .site-footer-main, #footerNav': {} });
  footer.closest = (sel) => (sel === 'a[href*="wa.me/"]' ? footer : (sel === 'footer, .site-footer-main, #footerNav' ? {} : null));
  click(footer);
  assert.equal(calls.length, 2);
  assert.equal(calls[1][2].link_location, 'footer');

  // Non-WhatsApp link: no event.
  click(null);
  assert.equal(calls.length, 2);

  // Second init must not register a second listener (no duplicate events).
  vm.runInContext('initWhatsAppClickTracking();', sandbox);
  assert.equal(listeners.length, 1, 're-init must not add another listener');
  click(product);
  assert.equal(calls.length, 3, 'one click still fires exactly once after re-init');
});

test('WhatsApp click tracking never throws when gtag is absent', () => {
  const { listeners } = runSnippet({ gtag: undefined });
  const product = makeLink(['btn-whatsapp'], {});
  product.closest = (sel) => (sel === 'a[href*="wa.me/"]' ? product : null);
  assert.doesNotThrow(() => listeners[0].fn({ target: { closest: (sel) => product.closest(sel) } }));
});
