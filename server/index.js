// Pixels store — Express server (API + static frontend)
const fs = require('fs');
const path = require('path');

// Minimal .env loader (no dependency) — only fills variables that are not
// already set, so platform-provided env vars (e.g. on Railway) always win.
(function loadDotEnv() {
  const file = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let value = m[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
      value = value.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
})();

const express = require('express');
const cookieParser = require('cookie-parser');

const { attachUser } = require('./auth');
const { describeConfig: describeMailConfig } = require('./mailer');
const { maintenanceMode } = require('./maintenance');
const apiRoutes = require('./routes');
const adminRoutes = require('./admin-routes');
const db = require('./database');
const { ensureProductUrls } = require('./product-urls');
const { registerMetaCatalogRoutes } = require('./meta-catalog');
const { registerWhatsAppCatalogRoute } = require('./whatsapp-catalog');
const { ROUTE_FILES, cleanStorefrontRedirect } = require('./storefront-urls');
const { createHtmlHandler, createSitemapHandler, canonicalHomepageRedirect } = require('./seo');
const { rateLimit, securityHeaders } = require('./security');
const { hideAccidentalStoreReview } = require('./review-cleanup');
const { goproPageCount, goproPageProducts } = require('./catalog-category');

const app = express();
const PORT = process.env.PORT || 3000;

if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(securityHeaders);
app.use(canonicalHomepageRedirect);
app.use(cleanStorefrontRedirect);

app.use(express.json({ limit: '7mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// ---- Health check (always available, even during maintenance) ----
// Reports only non-sensitive facts: engine name and reachability. Never
// includes DATABASE_URL, credentials, or any record contents.
app.get('/api/health', async (req, res) => {
  let reachable = false;
  try {
    await db.get('SELECT 1 AS ok');
    reachable = true;
  } catch (_) {
    reachable = false;
  }
  res.status(reachable ? 200 : 503).json({
    ok: reachable,
    engine: db.engine,
    db_reachable: reachable,
    maintenance: process.env.MAINTENANCE_MODE === 'true',
  });
});

app.use(attachUser);
// Cutover guard: blocks state-changing API calls while enabled. Registered
// after /api/health so health checks keep working during maintenance.
app.use('/api', maintenanceMode);

// ---- Chat endpoint ----
// Works in TWO modes:
//  1) Built-in smart shop assistant (always available, answers from the real product DB)
//  2) Gemini AI (used automatically when GEMINI_API_KEY is set)

async function shopAssistant(message) {
  const msg = String(message).toLowerCase();
  const products = await db.all('SELECT name, price, old_price, slug, stock, badge FROM products');
  const fmt = (n) => 'Rs. ' + Number(n).toLocaleString('en-US');

  // Product search: match any word of the question against product names
  const words = msg.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2);
  const matches = products.filter(p =>
    words.some(w => p.name.toLowerCase().includes(w))
  );

  if (/price|cost|how much|rate/.test(msg) && matches.length) {
    const p = matches[0];
    return `The ${p.name} costs ${fmt(p.price)}${p.old_price ? ` (was ${fmt(p.old_price)})` : ''}. We currently have ${p.stock} in stock — you can add it to your cart right from the product page!`;
  }
  if (matches.length) {
    const list = matches.slice(0, 3).map(p => `• ${p.name} — ${fmt(p.price)}`).join('\n');
    return `Here's what I found for you:\n${list}\n\nWould you like the price or details of any of these?`;
  }
  if (/cheap|budget|low price|afford/.test(msg)) {
    const cheapest = [...products].sort((a, b) => a.price - b.price).slice(0, 3);
    return 'Our most affordable items right now:\n' + cheapest.map(p => `• ${p.name} — ${fmt(p.price)}`).join('\n');
  }
  if (/sale|offer|discount|deal|flash/.test(msg)) {
    const onSale = products.filter(p => p.old_price).slice(0, 4);
    return 'Here are our current deals:\n' + onSale.map(p => `• ${p.name} — ${fmt(p.price)} (was ${fmt(p.old_price)})`).join('\n');
  }
  if (/buy|order|how can i get|purchase/.test(msg))
    return 'Ordering is easy — no account needed! Just tap a product, hit the "+" button to add it to your cart, then open the Cart tab and tap "Checkout Now". Fill in your name, phone and address, choose delivery and payment — done! 🛒';
  if (/shipping|deliver|courier|dispatch/.test(msg))
    return 'At checkout you can choose standard delivery (Rs. 500) or free pickup from PixelHouse. Contact us before ordering if you need a special delivery arrangement.';
  if (/payment|pay|card|paypal|cash/.test(msg))
    return 'We currently accept Cash on Delivery and Bank Transfer. Card and PayPal options are not available yet.';
  if (/order|track|status|purchase/.test(msg))
    return 'You can see all your orders on the "My Orders" page (my-order.html) after logging in. Each order shows its items, total and status.';
  if (/return|refund|exchange|warranty/.test(msg))
    return 'For returns, refunds or warranty questions, please reach out via our Contact page and the PixelHouse team will help you within 24 hours.';
  if (/hi|hello|hey|assalam|salam/.test(msg))
    return 'Hello! 👋 Welcome to PixelHouse. I can help you find GoPro accessories, check prices, explain shipping or payments. What are you looking for?';
  if (/thank/.test(msg))
    return 'You\'re most welcome! Happy shooting 📷 Anything else I can help with?';

  return 'I can help with product prices, availability, current deals, shipping options and payment methods. Try asking "price of dome port" or "any deals?" 😊';
}

app.post('/api/chat', rateLimit({ windowMs: 60 * 1000, max: 20 }), async (req, res) => {
  try {
    const { message } = req.body || {};
    if (!message) return res.status(400).json({ error: 'Message is required.' });
    if (String(message).length > 500) return res.status(400).json({ error: 'Message must be 500 characters or fewer.' });

    // Mode 2: Gemini when an API key is configured
    if (process.env.GEMINI_API_KEY) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: message }] }] }),
        }
      );
      const data = await response.json();
      if (response.ok && data.candidates && data.candidates.length)
        return res.json({ reply: data.candidates[0].content.parts[0].text });
      // Fall through to the built-in assistant if Gemini fails
    }

    // Mode 1: built-in assistant (always works)
    res.json({ reply: await shopAssistant(message) });
  } catch (error) {
    console.error('[CHAT ERROR]', error.message);
    res.status(500).json({ error: 'Chat is temporarily unavailable. Please try again.' });
  }
});

// ---- Store API ----
app.use('/api', apiRoutes);

// ---- Admin API ----
// COD supports the existing admin roles in both clients. Other native modules remain owner-only.
app.use('/api/admin/cod-shipments', require('./cod-routes'));
app.use('/api/admin', (req, res, next) => {
  if (req.get('X-PixelHouse-Android') === '1' && req.user?.role !== 'owner')
    return res.status(req.user ? 403 : 401).json({ error: 'Owner access is required for the Android app.' });
  next();
});
app.use('/api/admin', adminRoutes);
const { createMobilePush, firebaseSender, firebaseConfigured } = require('./mobile-push');
const mobilePush = createMobilePush({ db, send: firebaseSender(), enabled: process.env.MOBILE_PUSH_ENABLED === 'true' && firebaseConfigured() });
app.use('/api/mobile', mobilePush.router);

// ---- Search-friendly storefront pages ----
// HTML is enriched at response time with metadata and structured data. The
// source markup and CSS are left unchanged, so this cannot alter the design.
const publicRoot = path.join(__dirname, '..');
const seoHtmlHandler = createHtmlHandler({
  rootDir: publicRoot,
  goProPages: () => goproPageCount(db),
  goProProducts: page => goproPageProducts(db, page),
  productUrlLookup: (slug) => db.get("SELECT * FROM products WHERE url_slug = ? AND status = 'active'", slug),
  promotionList: () => require('./promotions').listPromotions(db, true),
  productRoutes: () => db.all("SELECT id, slug, url_slug FROM products WHERE status = 'active' ORDER BY id"),
  productLookup: (slug) => db.get("SELECT id, name, description, price, image, stock, status, sku, brand, mpn, gtin, slug, url_slug FROM products WHERE slug = ? AND status = 'active'", slug),
  // A lightweight catalog snapshot renders in the first HTML response, while
  // the client script continues handling interactive filters and checkout.
  catalogList: () => db.all(`SELECT id, slug, url_slug, name, description, category, price, old_price, stock,
    CASE WHEN length(image) < 1024 THEN image ELSE NULL END AS image
    FROM products WHERE status = 'active' ORDER BY id DESC`),
});
// Public read-only product feed and images for Meta Commerce Manager.
registerMetaCatalogRoutes(app, db);
// This feed uses custom WhatsApp cards; the website catalog remains untouched.
registerWhatsAppCatalogRoute(app, db);

const legacyStorefrontRedirects = new Map([
  ['/featured-products.html', '/products'],
  ['/flash-sale.html', '/products'],
  ['/shop-grid.html', '/products'],
  ['/shop-list.html', '/products'],
  ['/blog-grid.html', '/'],
  ['/blog-details.html', '/'],
  ['/vendor-shop.html', '/products'],
  ['/become-vendor', '/products'],
  ['/vendors', '/products'],
  ['/checkout-credit-card.html', '/checkout-payment'],
  ['/checkout-paypal.html', '/checkout-payment'],
]);
app.get([...legacyStorefrontRedirects.keys()], (req, res) => {
  res.redirect(301, legacyStorefrontRedirects.get(req.path));
});
app.get('/', seoHtmlHandler);
app.get(Object.keys(ROUTE_FILES).filter(route => !['/', '/admin/'].includes(route)), seoHtmlHandler);
app.get(/^\/product\/[a-z0-9][a-z0-9-]*$/, seoHtmlHandler);
app.get(/^\/[A-Za-z0-9][A-Za-z0-9._-]*\.html$/, seoHtmlHandler);
app.get('/sitemap.xml', createSitemapHandler({
  rootDir: publicRoot,
  goProPages: () => goproPageCount(db),
  productList: () => db.all("SELECT slug, url_slug, created_at FROM products WHERE status = 'active' ORDER BY id"),
}));

// Serve only storefront assets. The project root also contains application
// source and, by default, the customer database; those must never be public.
app.get(['/js/product-images.js', '/js/api-client.js'], require('./public-script-cache').publicScriptCache(publicRoot));
// Enhanced picture URLs carry source hashes; reuse them across repeat visits.
app.use('/img/product/enhanced-20261115', express.static(path.join(publicRoot, 'img/product/enhanced-20261115'), { maxAge: '1y', immutable: true }));
for (const directory of ['css', 'js', 'img', 'admin']) {
  app.use(`/${directory}`, express.static(path.join(publicRoot, directory)));
}
app.get([
  '/style.css', '/service-worker.js', '/manifest.json', '/robots.txt',
], express.static(publicRoot));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

async function start(port = PORT) {
  await db.init();
  await ensureProductUrls(db);
  try { if (process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) await require('./invoice-serials').pauseBankTransfer(db); }
  catch (error) { console.error('[CHECKOUT CONFIGURATION] Bank pause not applied:', error.message); }
  try { if (process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) await require('./promotions').launch(db); }
  catch (error) { console.error('[PROMOTION LAUNCH] Not applied:', error.message); }
  try {
    const updated = await require('./product-presentation').cleanStoredDescriptions(db);
    if (updated) console.log(`[CATALOG] Cleaned product descriptions: ${updated}.`);
  } catch (error) { console.error('[CATALOG COPY] Cleanup unavailable; storefront continues:', error.message); }
  try {
    if (await hideAccidentalStoreReview(db)) console.log('[REVIEWS] Hid the owner-requested accidental store review #2.');
  } catch (error) {
    // A one-record cleanup must not take the storefront offline. The helper's
    // transaction rolls back its writes if any part fails.
    console.error('[REVIEW CLEANUP]', error.message);
  }
  let stopMobilePush = () => {};
  if (process.env.MOBILE_PUSH_ENABLED === 'true' && !firebaseConfigured()) console.error('[MOBILE PUSH] Disabled: valid Firebase server credentials are required.');
  try { if (await mobilePush.init()) stopMobilePush = mobilePush.start(); }
  catch (_) { console.error('[MOBILE PUSH] Setup unavailable; storefront stays online.'); }
  const server = await new Promise((resolve) => {
    const listener = app.listen(port, () => resolve(listener));
  });
  server.once('close', () => stopMobilePush());
  const actualPort = server.address() && server.address().port;
  console.log(`Pixels server running at http://localhost:${actualPort} (db: ${db.engine})`);
  const mail = describeMailConfig();
  if (mail.email_enabled) {
    const where = mail.transport === 'brevo_api'
      ? 'Brevo HTTP API (api.brevo.com, HTTPS)'
      : `SMTP ${mail.smtp_host}:${mail.smtp_port} as ${mail.smtp_user}`;
    console.log(`[MAIL] enabled — transport: ${where}, from: ${mail.mail_from || '(SMTP user)'}` +
      (mail.force_dev_codes ? ', FORCE_DEV_CODES=1 (dev mode — codes returned in API, no mail sent)' : ''));
    if (mail.brevo_pixel_tracking_consent === 'declined')
      console.log(mail.transport === 'brevo_api'
        ? '[MAIL] Brevo open/click tracking declined for transactional sends (BREVO_PIXEL_TRACKING_CONSENT=off). Brevo still adds its List-Unsubscribe header — that is Brevo-side and cannot be removed from this app.'
        : '[MAIL] BREVO_PIXEL_TRACKING_CONSENT=off has no effect on the SMTP transport — only the Brevo HTTP API carries per-recipient tracking consent. Set BREVO_API_KEY to use it, or ask Brevo Support to disable tracking for transactional mail on the account.');
  } else {
    console.log('[MAIL] NOT configured — reset codes will be printed to this log (dev mode). Set SMTP_* or BREVO_API_KEY env vars.');
  }
  return { server, port: actualPort };
}

if (require.main === module) {
  start().catch((error) => {
    console.error('Failed to start server:', error);
    process.exit(1);
  });
}

module.exports = { app, start };
