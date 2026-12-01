/* Pixels store — frontend API client.
   Wires the existing static HTML pages to the Express/SQLite backend.
   Included at the bottom of every page; no changes to the template's design. */
(function () {
  'use strict';

  const cleanPages = { '/gopro-accessories': 'catagory.html', '/osmo-accessories': 'osmocat.html', '/products': 'products.html' };
  const page = globalThis.PixelHouseRoutes?.data?.page || document.body?.dataset?.storefrontPage || cleanPages[location.pathname] || (location.pathname.split('/').pop() || 'index.html');
  const isHomepage = page === 'home.html' || page === 'index.html';
  let currentUser = null;

  /* ---------- helpers ---------- */
  async function api(path, options = {}) {
    const res = await fetch('/api' + path, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('Request failed (' + res.status + ')'));
    return data;
  }
  const get = (p) => api(p);
  const post = (p, body) => api(p, { method: 'POST', body: JSON.stringify(body || {}) });
  const put = (p, body) => api(p, { method: 'PUT', body: JSON.stringify(body || {}) });
  const del = (p) => api(p, { method: 'DELETE' });

  const money = (n) => 'Rs. ' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const legacySelector = sel => sel.replace(/\[href=/g, '[data-legacy-href=');
  const $ = (sel, root) => (root || document).querySelector(sel) || (sel.includes('[href=') ? (root || document).querySelector(legacySelector(sel)) : null);
  const $$ = (sel, root) => {
    const nodes = Array.from((root || document).querySelectorAll(sel));
    if (sel.includes('[href=')) nodes.push(...Array.from((root || document).querySelectorAll(legacySelector(sel)) || []));
    return Array.from(new Set(nodes));
  };
  const routeHref = value => globalThis.PixelHouseRoutes?.href ? globalThis.PixelHouseRoutes.href(value) : value;
  const productUrlFor = product => product.url_path || routeHref('single-product.html?product=' + encodeURIComponent(product.slug));
  function slugFromLink(value) {
    const mapped = globalThis.PixelHouseRoutes?.productSlug?.(value);
    if (mapped) return mapped;
    try { const url = new URL(value, location.href); return url.searchParams.get('product') || url.pathname.split('/').pop().replace(/\.html$/, ''); }
    catch (_) { return ''; }
  }

  // Send product/order data to GA4; never send customers' billing details.
  function ga4Item(product, quantity = 1) {
    if (!product) return null;
    const id = product.id ?? product.item_id ?? product.slug;
    const name = product.name || product.item_name;
    const price = Number(product.price);
    if (id == null || !name || !Number.isFinite(price) || price < 0) return null;
    return { item_id: String(id), item_name: String(name), price,
      quantity: Math.max(1, Math.floor(Number(quantity) || 1)) };
  }
  function ga4SingleItemPayload(product, quantity = 1) {
    const item = ga4Item(product, quantity);
    return item ? { currency: 'LKR', value: Math.round(item.price * item.quantity * 100) / 100,
      items: [item] } : null;
  }
  function ga4CartPayload(products, total) {
    const items = Array.isArray(products)
      ? products.map(product => ga4Item(product, product.quantity)).filter(Boolean) : [];
    if (!items.length) return null;
    const computed = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const amount = Number(total);
    return { currency: 'LKR',
      value: Math.round((Number.isFinite(amount) ? amount : computed) * 100) / 100, items };
  }
  function trackEcommerce(eventName, params) {
    if (!params) return;
    try {
      if (typeof window.gtag === 'function') window.gtag('event', eventName, params);
    } catch (_) { /* Analytics must never interrupt shopping or checkout. */ }
  }
  // Redirecting immediately can drop a tracking request; fire on the next page.
  function queueEcommerceForNextPage(eventName, params) {
    if (!params) return;
    try {
      sessionStorage.setItem('pixelhouse_ga4_pending_event', JSON.stringify({ eventName, params }));
    } catch (_) { trackEcommerce(eventName, params); }
  }
  function flushPendingEcommerce() {
    try {
      const pending = sessionStorage.getItem('pixelhouse_ga4_pending_event');
      if (!pending) return;
      sessionStorage.removeItem('pixelhouse_ga4_pending_event');
      const event = JSON.parse(pending);
      if (event && ['add_to_cart', 'purchase'].includes(event.eventName))
        trackEcommerce(event.eventName, event.params);
    } catch (_) { /* Never block the page for tracking. */ }
  }

  /* whatsapp-click-tracking:start */
  // WhatsApp click tracking (GA4): one delegated listener for every wa.me
  // link on the site — product "Order on WhatsApp" buttons, footer social
  // link, rental "Book on WhatsApp" buttons, policy-page links, and any
  // future floating WhatsApp button. Sends only a fixed link-location
  // label; never sends the WhatsApp message text, a phone number, a
  // product name, or any customer information.
  function trackWhatsAppClick(link) {
    if (!link) return;
    let linkLocation = 'other';
    if (link.classList.contains('btn-whatsapp')) linkLocation = 'product_button';
    else if (link.classList.contains('btn-rental-book')) linkLocation = 'rental_button';
    else if (link.closest('footer, .site-footer-main, #footerNav')) linkLocation = 'footer';
    else if (link.closest('.floating-whatsapp, .whatsapp-float, [data-whatsapp-float]')) linkLocation = 'floating_button';
    try {
      if (typeof window.gtag === 'function') window.gtag('event', 'whatsapp_click', { link_location: linkLocation });
    } catch (_) { /* Analytics must never interrupt shopping. */ }
  }
  function initWhatsAppClickTracking() {
    if (window.__pixelhouseWhatsAppTracking) return;
    window.__pixelhouseWhatsAppTracking = true;
    document.addEventListener('click', (event) => {
      const link = event.target && event.target.closest ? event.target.closest('a[href*="wa.me/"]') : null;
      if (link) trackWhatsAppClick(link);
    });
  }
  /* whatsapp-click-tracking:end */

  function updateStockProgress(container, product) {
    const progressBar = $('.progress-bar', container);
    const progressTitle = $('.progress-title, .mb-1', container);
    if (!progressBar || product.stock == null) return;
    const stock = Math.max(0, Number(product.stock));
    const stockPercent = Math.min(100, stock);
    if (progressTitle) { progressTitle.textContent = ''; progressTitle.hidden = true; }
    progressBar.style.width = stockPercent + '%';
    progressBar.setAttribute('aria-valuenow', String(stockPercent));
    progressBar.setAttribute('aria-label', 'Product availability');
    progressBar.setAttribute('aria-valuetext', stock > 0 ? 'In stock' : 'Out of stock');
    progressBar.classList.remove('bg-danger');
    progressBar.classList.add('bg-warning');
  }

  async function updateFlashSaleStockBars() {
    const cards = $$('.flash-sale-card');
    if (!cards.length) return;
    try {
      const { products } = await get('/products');
      const productsBySlug = new Map(products.map((product) => [product.slug, product]));
      cards.forEach((card) => {
        const link = $('a[href$=".html"]', card);
        const slug = link && slugFromLink(link.getAttribute('href'));
        const product = productsBySlug.get(slug);
        if (product) updateStockProgress(card, product);
      });
    } catch (_) {}
  }

  function alertBox(form, message, type) {
    let box = $('.api-alert', form.parentElement || form);
    if (!box) {
      box = document.createElement('div');
      box.className = 'api-alert';
      form.parentElement.insertBefore(box, form);
    }
    box.className = 'api-alert alert alert-' + (type || 'danger') + ' py-2 px-3 mb-3';
    box.style.fontSize = '13px';
    box.textContent = message;
    box.style.display = 'block';
    if (type === 'success') setTimeout(() => { box.style.display = 'none'; }, 4000);
  }

  function productRatingHTML(product) {
    const count = Math.max(0, Math.floor(Number(product.rating_count) || 0));
    if (!count) return '<div class="product-rating" hidden></div>';
    const average = Math.max(0, Math.min(5, Number(product.rating) || 0)).toFixed(1);
    const label = count + ' review' + (count === 1 ? '' : 's');
    return '<div class="product-rating" aria-label="' + average + ' out of 5 stars, ' + label + '">' +
      '<i class="ti ti-star-filled" aria-hidden="true"></i>' + average + ' <span class="ms-1" title="' + label + '">(' + count + ')</span></div>';
  }

  let homepageRatingsLoading = false;
  let homepageRatingSignature = '';
  async function refreshHomepageRatings() {
    if (!isHomepage || homepageRatingsLoading) return;
    homepageRatingsLoading = true;
    try {
      const { products } = await api('/products', { cache: 'no-store' });
      if (!Array.isArray(products)) return;
      const bySlug = new Map(products.map(product => [String(product.slug), product]));
      $$('.product-card, .horizontal-product-card, .featured-product-card').forEach(card => {
        const rating = $('.product-rating', card);
        const link = $('.product-title[href], .product-thumbnail[href]', card);
        if (!rating || !link) return;
        try {
          const url = new URL(link.getAttribute('href'), location.href);
          const slug = slugFromLink(link.getAttribute('href'));
          const product = bySlug.get(slug);
          if (product) rating.outerHTML = productRatingHTML(product);
        } catch (_) { /* A malformed card link must not prevent other updates. */ }
      });
      const signature = products.map(product => [product.slug, product.rating, product.rating_count].join(':')).sort().join('|');
      if (signature !== homepageRatingSignature) {
        homepageRatingSignature = signature;
        document.dispatchEvent(new CustomEvent('pixelhouse:reviews-r…33414 tokens truncated…const html = fs.readFileSync(filePath, 'utf8');
      const dynamicSlug = filename === 'single-product.html' ? String(req.query.product || '') : '';
      const isProductPage = Boolean(extractProduct(html));
      const shouldResolveProduct = filename !== 'single-product.html' || Boolean(dynamicSlug) || Boolean(readableSlug);
      if (!catalogProduct && productLookup && isProductPage && shouldResolveProduct) {
        catalogProduct = await productLookup(dynamicSlug || path.basename(filename, '.html'));
      }
      // ?product= may also carry the public URL slug (dome-port) instead of
      // the database slug (domeport). Resolve that the same way, or the
      // product 404s even though /product/dome-port exists.
      if (!catalogProduct && dynamicSlug && productUrlLookup && isProductPage && shouldResolveProduct) {
        catalogProduct = await productUrlLookup(dynamicSlug);
      }
      // The generic legacy product page is itself a real catalog item.
      if (!catalogProduct && filename === 'single-product.html' && !dynamicSlug && productLookup) catalogProduct = await productLookup('single-product');
      if (catalogProduct && productPath(catalogProduct) && !readableSlug) {
        const query = new URL(req.originalUrl || req.url, SITE_URL).searchParams; query.delete('product');
        return res.redirect(301, productPath(catalogProduct) + (query.size ? '?' + query : ''));
      }
      if (dynamicSlug && !productUrlLookup) {
        const staticFilename = staticProductFilenameForSlug(rootDir, dynamicSlug);
        if (staticFilename) return res.redirect(301, '/' + staticFilename);
      }
      if (productLookup && isProductPage && shouldResolveProduct && !catalogProduct) {
        return res.status(404).type('html').send('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Product unavailable | PixelHouse</title><h1>Product unavailable</h1><a href="/products">Browse products</a></html>');
      }
      const snapshot = filename === 'products.html' && catalogList
        ? renderCatalogSnapshot(html, await catalogList(), req.query || {}, rootDir) : null;
      // The catalog clamps out-of-range requests to the last available page.
      // Canonicalize to that actual page, not an arbitrary requested page.
      const canonicalPage = snapshot && snapshot.page != null ? snapshot.page : Number(req.query.page);
      const paginatedRoute = ['/products','/gopro-accessories','/osmo-accessories','/insta360-accessories'].includes(req.path);
      const routeCanonical = ROUTE_FILES[req.path]
        ? SITE_URL + req.path + (paginatedRoute && Number.isSafeInteger(canonicalPage) && canonicalPage > 1 ? '?page=' + canonicalPage : '') : null;
      const canonicalOverride = productPath(catalogProduct) ? SITE_URL + productPath(catalogProduct) : routeCanonical || (dynamicSlug && catalogProduct ? SITE_URL + '/single-product.html?product=' + encodeURIComponent(dynamicSlug) : null);
      let pageHtml = snapshot ? snapshot.html : html;
      if (filename === 'catagory.html' && catalogList) {
        const comparison = goproBuyingPages.renderCategoryComparison(await catalogList(), escapeHtml);
        if (comparison) pageHtml = pageHtml.replace('<!-- GoPro buying comparison -->',
          '<ul class="list-group list-group-flush mb-2">' + comparison + '</ul>');
      }
      if (filename === 'promotions.html' && promotionList) pageHtml = require('./promotion-view').renderPromotionList(pageHtml, await promotionList());
      const enriched = enhanceHtml(pageHtml, filename, catalogProduct, canonicalOverride);
      // Customer pages are never cached; public catalog HTML must revalidate.
      res.set('Cache-Control', INDEXABLE_SET.has(filename) ? 'public, max-age=0, must-revalidate' : 'private, no-store');
      res.type('html').send(routeHtml(enriched, filename, catalogProduct, productRoutes ? await productRoutes() : [], req.originalUrl || req.path));
    } catch (error) { next(error); }
  };
}

// Home aliases share the root canonical; make that preference explicit to crawlers.
function canonicalHomepageRedirect(req, res, next) {
  if (!['GET', 'HEAD'].includes(req.method)
      || !['/home.html', '/index.html'].includes(req.path)) return next();
  const queryIndex = req.originalUrl.indexOf('?');
  const query = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : '';
  return res.redirect(301, `/${query}`);
}

function xmlEscape(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function createSitemapHandler({ rootDir, productList = null }) {
  return async function serveSitemap(req, res) {
    const products = productList ? await productList() : null;
    const urls = INDEXABLE_PAGES
      .filter((filename) => fs.existsSync(path.join(rootDir, filename)) && !(products && PRODUCT_PAGES.includes(filename)))
      .map((filename) => {
        const stat = fs.statSync(path.join(rootDir, filename));
        const lastmod = stat.mtime.toISOString().slice(0, 10);
        return `  <url>\n    <loc>${xmlEscape(canonicalFor(filename))}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`;
      });

    if (productList) {
      for (const product of products) {
        if (!product.url_slug && staticProductFilenameForSlug(rootDir, product.slug)) {
          const filename = staticProductFilenameForSlug(rootDir, product.slug);
          urls.push('  <url><loc>' + xmlEscape(canonicalFor(filename)) + '</loc></url>');
          continue;
        }
        const url = product.url_slug ? SITE_URL + productPath(product) : `${SITE_URL}/single-product.html?product=${encodeURIComponent(product.slug)}`;
        urls.push(`  <url>\n    <loc>${xmlEscape(url)}</loc>\n    <lastmod>${xmlEscape(String(product.updated_at || product.created_at || '').slice(0, 10))}</lastmod>\n  </url>`);
      }
    }

    res.type('application/xml').send(
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      `${urls.join('\n')}\n` +
      `</urlset>\n`
    );
  };
}

module.exports = {
  canonicalHomepageRedirect,
  INDEXABLE_PAGES,
  enhanceHtml,
  extractProduct,
  createHtmlHandler,
  createSitemapHandler,
  staticProductFilenameForSlug,
};
