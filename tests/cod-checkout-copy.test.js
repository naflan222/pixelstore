'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const apiClient = fs.readFileSync(path.join(root, 'js/api-client.js'), 'utf8');
const checkout = fs.readFileSync(path.join(root, 'checkout.html'), 'utf8');
const success = fs.readFileSync(path.join(root, 'payment-success.html'), 'utf8');

function codSnippet() {
  const start = apiClient.indexOf('/* cod-success-copy:start */');
  const end = apiClient.indexOf('/* cod-success-copy:end */');
  assert.ok(start !== -1 && end !== -1 && end > start, 'COD success-copy snippet markers must exist in js/api-client.js');
  return apiClient.slice(start, end);
}

// Runs the extracted success-page copy block with a stubbed order/document.
function runSnippet(paymentMethod) {
  const heading = { textContent: 'Payment successful' };
  const texts = {};
  const sandbox = {
    order: { payment_method: paymentMethod },
    document: { getElementById: (id) => (id === 'paymentSuccessHeading' ? heading : null) },
    text: (sel, value) => { texts[sel] = value; },
  };
  vm.createContext(sandbox);
  vm.runInContext(codSnippet(), sandbox, { filename: 'cod-success-copy.js' });
  return { heading: heading.textContent, texts };
}

test('checkout button says "Continue to Payment" and never "Confirm & Pay"', () => {
  new vm.Script(apiClient, { filename: 'api-client.js' });
  assert.ok(checkout.includes('>Continue to Payment</a>'), 'checkout.html must link to the payment step as "Continue to Payment"');
  assert.ok(checkout.includes('href="checkout-payment.html"'), 'the button must still go to checkout-payment.html');
  assert.ok(!checkout.includes('Confirm & Pay'), 'checkout.html must not contain "Confirm & Pay"');
  assert.ok(!apiClient.includes('Confirm & Pay'), 'js/api-client.js must not contain "Confirm & Pay"');
});

test('payment-success page keeps "Payment successful" as the default heading with a hook for COD', () => {
  assert.ok(success.includes('id="paymentSuccessHeading"'), 'payment-success.html heading must have id="paymentSuccessHeading"');
  assert.ok(success.includes('>Payment successful</h5>'), 'default heading must stay "Payment successful" (paid orders)');
  assert.ok(success.includes('Thank you. Your order has been received.'), 'subtext must be unchanged');
});

test('COD orders show "Order placed successfully" and "pay on delivery"', () => {
  const result = runSnippet('cash');
  assert.equal(result.heading, 'Order placed successfully');
  assert.equal(result.texts['#invoicePaymentMethod'], '· pay on delivery');
  assert.ok(!result.heading.includes('Payment successful'), 'COD heading must not claim payment succeeded');
  assert.ok(!result.texts['#invoicePaymentMethod'].includes('paid with'), 'COD total must not claim it was paid');
});

test('bank orders keep "Payment successful" and "paid with bank"', () => {
  const result = runSnippet('bank');
  assert.equal(result.heading, 'Payment successful');
  assert.equal(result.texts['#invoicePaymentMethod'], '· paid with bank');
});

test('COD copy change does not touch GA4 purchase tracking', () => {
  // The purchase event still fires from the order API success only, with
  // the same value/transaction_id logic — the copy block must not mention it.
  const snippet = codSnippet();
  assert.ok(!snippet.includes('gtag('), 'copy block must not touch analytics');
  assert.ok(!snippet.includes('trackEcommerce'), 'copy block must not touch the purchase event');
  assert.ok(apiClient.includes("trackEcommerce(event.eventName, event.params)"), 'pending-ecommerce flush must be intact');
  assert.ok(apiClient.includes("transaction_id: 'PH-'"), 'purchase transaction_id must be intact');
});
