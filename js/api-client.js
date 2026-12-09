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
    if (!res.ok) throw Object.assign(new Error(data.error || ('Request failed (' + res.status + ')')), { code: data.code });
    return data;
  }
  const get = (p) => api(p);
  const post = (p, body) => api(p, { method: 'POST', body: JSON.stringify(body || {}) });
  const put = (p, body) => api(p, { method: 'PUT', body: JSON.stringify(body || {}) });
  const del = (p) => api(p, { method: 'DELETE' });

  const money = (n) => 'Rs. ' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function showSavings(card, pricing, couponDiscount = 0) {
    if (!card) return;
    let summary = card.querySelector('.checkout-savings');
    if (!pricing.christmas_discount && !couponDiscount) {
      summary?.remove();
      return;
    }
    if (!summary) {
      summary = document.createElement('div');
      summary.className = 'checkout-savings px-3 pt-2 small';
      summary.setAttribute('aria-live', 'polite');
      card.prepend(summary);
    }
    const lines = ['Subtotal ' + money(pricing.subtotal)];
    if (pricing.christmas_discount) lines.push('Christmas 5% off −' + money(pricing.christmas_discount));
    if (couponDiscount) lines.push('Coupon −' + money(couponDiscount));
    summary.replaceChildren(...lines.map(line => {
      const row = document.createElement('div');
      row.textContent = line;
      return row;
    }));
  }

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
        document.dispatchEvent(new CustomEvent('pixelhouse:reviews-refreshed'));
      }
    } catch (_) { /* Keep the last successfully displayed rating during an outage. */ }
    finally { homepageRatingsLoading = false; }
  }

  function startHomepageRatingSync() {
    if (!isHomepage) return;
    refreshHomepageRatings();
    const refreshVisible = () => {
      if (document.visibilityState !== 'hidden') refreshHomepageRatings();
    };
    setInterval(refreshVisible, 60 * 1000);
    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    document.addEventListener('pixelhouse:review-published', refreshVisible);
    window.addEventListener('storage', event => {
      if (event.key === 'pixelhouse:reviews-updated') refreshVisible();
    });
  }

  function productCardHTML(p) {
    const name = escapeHtml(p.name);
    const slug = escapeHtml(p.slug);
    const productUrl = productUrlFor(p);
    const badge = p.badge ? '<span class="badge rounded-pill badge-warning">' + escapeHtml(p.badge) + '</span>' : '';
    const outOfStock = p.stock != null && p.stock <= 0;
    const stockBadge = outOfStock ? '<span class="badge rounded-pill badge-danger" style="position:absolute;top:8px;left:8px;">Out of Stock</span>' : '';
    const rating = productRatingHTML(p);
    const addBtn = outOfStock
      ? '<button class="btn btn-secondary btn-sm product-cart-button" type="button" disabled>Out of Stock</button>'
      : '<button class="btn btn-success btn-sm product-cart-button" type="button" data-cart-id="' + p.id + '">Add to Cart</button>';
    return (
      '<div class="col-6 col-md-4">' +
        '<div class="card product-card catalog-product-card" style="position:relative">' +
          '<div class="card-body">' +
            (outOfStock ? stockBadge : badge) +
            '<a class="product-thumbnail d-block" href="' + productUrl + '"><img class="mb-2" ' + pictureAttributes(p.image) + ' alt="' + name + '" loading="lazy" decoding="async"></a>' +
            '<a class="product-title" href="' + productUrl + '">' + name + '</a>' +
            '<p class="sale-price">' + money(p.price) + '</p>' +
            rating +
            addBtn +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function bindProductButtons(root) {
    // Buttons with data-cart-id (numeric product ID — used on dynamically rendered grids)
    $$('[data-cart-id]', root).forEach((el) => {
      if (el.dataset.cartBound) return;
      el.dataset.cartBound = '1';
      el.addEventListener('click', async (e) => {
        e.preventDefault();
        try {
          const result = await post('/cart', { product_id: Number(el.dataset.cartId) });
          trackEcommerce('add_to_cart', ga4SingleItemPayload(result.product));
          el.innerHTML = el.classList.contains('product-cart-button') ? 'Added to Cart' : '<i class="ti ti-check"></i>';
          setTimeout(() => { el.innerHTML = el.classList.contains('product-cart-button') ? 'Add to Cart' : '<i class="ti ti-plus"></i>'; }, 1500);
          refreshCartBadge();
        } catch (err) { alert(err.message); }
      });
    });
    // Buttons with data-cart-slug (used on static product cards like home.html)
    $$('[data-cart-slug]', root).forEach((el) => {
      if (el.dataset.cartBound) return;
      el.dataset.cartBound = '1';
      el.addEventListener('click', async (e) => {
        e.preventDefault();
        try {
          const result = await post('/cart/by-slug', { slug: el.dataset.cartSlug });
          trackEcommerce('add_to_cart', ga4SingleItemPayload(result.product));
          el.innerHTML = el.classList.contains('product-cart-button') ? 'Added to Cart' : '<i class="ti ti-check"></i>';
          setTimeout(() => { el.innerHTML = el.classList.contains('product-cart-button') ? 'Add to Cart' : '<i class="ti ti-plus"></i>'; }, 1500);
          refreshCartBadge();
        } catch (err) { alert(err.message); }
      });
    });
    // Generic "+" add-to-cart buttons without any data attribute —
    // extract the slug from the nearest .product-title link inside the same card.
    // Only match buttons that contain a ti-plus icon to avoid catching other btn-primary buttons.
    $$('.product-card .btn-primary:not([data-cart-id]):not([data-cart-slug])', root).forEach((el) => {
      if (el.dataset.cartBound) return;
      if (!el.querySelector('.ti-plus')) return; // only cart buttons
      el.classList.add('product-cart-button');
      el.textContent = 'Add to Cart';
      el.dataset.cartBound = '1';
      el.addEventListener('click', async (e) => {
        e.preventDefault();
        const card = el.closest('.product-card') || el.closest('.card');
        const titleLink = card && $('.product-title', card);
        if (!titleLink) return;
        const href = titleLink.getAttribute('href') || '';
        const slug = slugFromLink(href);
        if (!slug || slug === '#' || slug === 'single-product') return; // skip demo products
        try {
          const result = await post('/cart/by-slug', { slug });
          trackEcommerce('add_to_cart', ga4SingleItemPayload(result.product));
          el.innerHTML = el.classList.contains('product-cart-button') ? 'Added to Cart' : '<i class="ti ti-check"></i>';
          setTimeout(() => { el.innerHTML = el.classList.contains('product-cart-button') ? 'Add to Cart' : '<i class="ti ti-plus"></i>'; }, 1500);
          refreshCartBadge();
        } catch (err) { alert(err.message); }
      });    });
  }

  // Match only information stated in the catalog. A camera family is not a
  // guarantee that an accessory fits every model; product details still apply.
  function cameraFilterMatches(product, values) {
    const text = [product.brand, product.name, product.description, product.category].join(' ').toLowerCase();
    const brandText = text.replace(/insta\s+360/g, 'insta360');
    const brands = { gopro: /\bgopro\b|\bhero\s*\d/, dji: /\bdji\b|\bosmo\b/, insta360: /insta360/ };
    const compatibility = { hero: /\bgopro\b|\bhero\b/, action: /\bosmo\s+action\b|\bdji\b.*\baction\b|\baction\s*\d/, pocket: /\bpocket\b/, insta360: /insta360/ };
    const types = { mount: /mount|strap/, stick: /stick|grip|handle|tripod/, power: /batter|charg|power/, case: /case|bag|housing|sleeve/, lens: /filter|lens|glass|protector|anti.fog/, kit: /\bkit\b|\bbundle\b|\d+\s*(?:in|[-–])\s*1/ };
    return [['brand', brands], ['compatibility', compatibility], ['type', types]].every(([key, patterns]) =>
      !values[key].length || values[key].some(value => patterns[value] && patterns[value].test(brandText))
    ) && (values.min === '' || Number(product.price) >= Number(values.min))
      && (values.max === '' || Number(product.price) <= Number(values.max));
  }

  function wireCameraFilters(onApply) {
    const drawer = $('#suhaFilterOffcanvas');
    if (!drawer || !$('[data-camera-apply]', drawer)) return products => products;
    const params = new URLSearchParams(location.search);
    let values = { brand: [], compatibility: [], type: [], min: '', max: '' };
    for (const key of ['brand', 'compatibility', 'type']) {
      $$('[data-camera-filter="' + key + '"]', drawer).forEach(input => {
        input.checked = (params.get('camera_' + key) || '').split(',').includes(input.value);
      });
    }
    for (const key of ['min', 'max']) $('#camera-' + key, drawer).value = params.get('camera_' + key) || '';
    function read() {
      const next = { min: $('#camera-min', drawer).value, max: $('#camera-max', drawer).value };
      for (const key of ['brand', 'compatibility', 'type']) next[key] = $$('[data-camera-filter="' + key + '"]:checked', drawer).map(input => input.value);
      return next;
    }
    values = read();
    async function apply(reset) {
      const next = read();
      const error = $('#camera-filter-error', drawer);
      const invalid = ['min', 'max'].some(key => next[key] !== '' && (!Number.isFinite(Number(next[key])) || Number(next[key]) < 0))
        || (next.min !== '' && next.max !== '' && Number(next.min) > Number(next.max));
      error.hidden = !invalid;
      if (invalid) { error.textContent = 'Enter a valid price range with Min no higher than Max.'; return; }
      values = next;
      const url = new URL(location.href);
      for (const key of Object.keys(values)) {
        const value = Array.isArray(values[key]) ? values[key].join(',') : values[key];
        if (value) url.searchParams.set('camera_' + key, value);
        else url.searchParams.delete('camera_' + key);
      }
      url.searchParams.delete('page');
      history.replaceState(null, '', url.pathname + url.search);
      const applied = await onApply();
      if (applied === false) return;
      if (!reset && window.bootstrap) bootstrap.Offcanvas.getInstance(drawer)?.hide();
    }
    $('[data-camera-apply]', drawer).addEventListener('click', () => apply(false));
    $('[data-camera-reset]', drawer).addEventListener('click', () => {
      $$('input', drawer).forEach(input => { input.checked = false; if (input.type === 'number') input.value = ''; });
      apply(true);
    });
    return products => products.filter(product => cameraFilterMatches(product, values));
  }

  async function wireCategoryCatalog() {
    const section = $('[data-catalog-category]');
    if (!section) return;
    const grid = $('.row.g-2', section);
    if (!grid) return;
    const category = section.dataset.catalogCategory || '';
    const perPage = 12;
    const queryPage = Number(new URLSearchParams(location.search).get('page'));
    let currentPage = Number.isInteger(queryPage) && queryPage > 0
      ? queryPage
      : (page === 'gpproducts2.html' ? 2 : 1);
    const fallbackHTML = grid.innerHTML;
    let paginationNav = $('nav[aria-label="Page navigation"]', section);
    if (!paginationNav) {
      paginationNav = document.createElement('nav');
      paginationNav.setAttribute('aria-label', 'Page navigation');
      paginationNav.innerHTML = '<ul class="pagination pagination-sm justify-content-center flex-wrap mb-0"></ul>';
    }
    if (paginationNav.parentElement === grid) grid.after(paginationNav);
    if (!paginationNav.isConnected) grid.after(paginationNav);
    paginationNav.classList.add('mt-4');
    let pagination = $('.pagination', paginationNav);
    if (!pagination) {
      pagination = document.createElement('ul');
      pagination.className = 'pagination pagination-sm justify-content-center flex-wrap mb-0';
      paginationNav.appendChild(pagination);
    }
    pagination.classList.add('pagination-sm', 'mb-0');

    // Remove template products immediately so stale sample cards do not look
    // like the live catalog while its first page is loading.
    grid.innerHTML = '<div class="col-12"><div class="catalog-loading" role="status">Loading products…</div></div>';
    try {
      const params = new URLSearchParams({
        category,
      });
      const hasSavedFilters = [...new URLSearchParams(location.search)].some(([key, value]) => key.startsWith('camera_') && value);
      if (!hasSavedFilters) { params.set('page', String(currentPage)); params.set('limit', String(perPage)); }
      let { products, pagination: pageInfo } = await get('/products?' + params.toString());

      if (!Array.isArray(products)) {
        grid.innerHTML = fallbackHTML;
        return;
      }

      function pageHref(targetPage) {
        if (category.toLowerCase() === 'gopro accessories') {
          const params = new URLSearchParams(location.search);
          if (targetPage === 1) params.delete('page');
          else params.set('page', String(targetPage));
          return '/gopro-accessories' + (params.size ? '?' + params.toString() : '');
        }
        const params = new URLSearchParams(location.search);
        if (targetPage === 1) params.delete('page');
        else params.set('page', String(targetPage));
        return (Object.keys(cleanPages).find(path => cleanPages[path] === page) || page) + (params.size ? '?' + params.toString() : '');
      }

      const filter = wireCameraFilters(async () => {
        try {
          if (pageInfo) {
            const data = await get('/products?' + new URLSearchParams({ category }));
            if (!Array.isArray(data.products)) throw new Error('Invalid catalog response');
            products = data.products;
            pageInfo = null;
          }
          currentPage = 1;
          render();
        } catch (_) {
          const error = $('#camera-filter-error');
          if (error) { error.hidden = false; error.textContent = 'Could not load filtered products. Please try again.'; }
          return false;
        }
      });
      function render() {
        const matches = filter(products);
        const pageCount = Math.max(1, pageInfo ? Number(pageInfo.pages) : Math.ceil(matches.length / perPage));
        const renderedPage = pageInfo ? Number(pageInfo.page) : Math.min(currentPage, pageCount);
        if (renderedPage !== currentPage) history.replaceState(history.state, '', pageHref(renderedPage));
        currentPage = renderedPage;
        const visibleProducts = pageInfo ? matches : matches.slice((currentPage - 1) * perPage, currentPage * perPage);
        grid.innerHTML = visibleProducts.length
          ? visibleProducts.map(productCardHTML).join('')
          : '<div class="col-12"><div class="catalog-empty-state">No products match these filters. Try clearing filters or choosing another category.</div></div>';
        paginationNav.hidden = pageCount < 2;
        paginationNav.style.display = pageCount < 2 ? 'none' : '';
        if (pageCount < 2) pagination.innerHTML = '';
        else {
          const arrow = (label, icon, target, disabled) => '<li class="page-item' + (disabled ? ' disabled' : '') + '">' +
            (disabled ? '<span class="page-link" aria-label="' + label + '" aria-disabled="true">' : '<a class="page-link" href="' + pageHref(target) + '" aria-label="' + label + '">') +
            '<i class="ti ti-chevron-' + icon + '" aria-hidden="true"></i>' + (disabled ? '</span>' : '</a>') + '</li>';
          const numbers = Array.from({ length: pageCount }, (_, index) => {
            const targetPage = index + 1;
            const active = targetPage === currentPage;
            return '<li class="page-item' + (active ? ' active' : '') + '"><a class="page-link" href="' +
              pageHref(targetPage) + '" aria-label="Page ' + targetPage + '"' + (active ? ' aria-current="page"' : '') + '>' + targetPage + '</a></li>';
          }).join('');
          pagination.innerHTML = arrow('Previous page', 'left', currentPage - 1, currentPage === 1) + numbers +
            arrow('Next page', 'right', currentPage + 1, currentPage === pageCount);
        }
        bindProductButtons(grid);
      }
      render();
    } catch (_) {
      // Fall back to the page's existing cards if the catalog API is unavailable.
      grid.innerHTML = fallbackHTML;
    }
  }

  async function hideRemovedCatalogCards() {
    if (page !== 'home.html' && !$('.related-product-wrapper')) return;
    try {
      const { products } = await get('/products');
      const activeSlugs = new Set((products || []).map((product) => String(product.slug)));
      const cards = page === 'home.html'
        ? $$('.product-card, .horizontal-product-card, .featured-product-card')
        : $$('.related-product-wrapper .product-card');
      cards.forEach((card) => {
        const link = $('.product-title[href], .product-thumbnail[href]', card);
        if (!link) return;
        const href = link.getAttribute('href') || '';
        let slug = '';
        try {
          const target = new URL(href, location.href);
          slug = slugFromLink(href);
        } catch (_) { return; }
        if (!slug || slug === 'single-product' || slug === 'products' || activeSlugs.has(slug)) return;
        const column = card.parentElement && /\bcol(?:-|\s)/.test(card.parentElement.className) ? card.parentElement : null;
        (column || card).remove();
      });
    } catch (_) {
      // Keep static markup if the public catalog cannot be reached.
    }
  }

  function requireLogin() {
    if (!currentUser) {
      location.href = routeHref('login.html');
      return false;
    }
    return true;
  }

  // Payment pages (cash / credit-card / bank / paypal): clicking the order button
  // places the REAL order with the chosen payment + shipping method.
  function placeOrderPage(paymentMethod) {
    return function () {
      const btn = $('a[href="payment-success.html"]');
      if (!btn) return;
      function showPaymentNotice(message) {
        const notice = document.createElement('p');
        const back = document.createElement('a');
        back.href = '/checkout-payment';
        back.textContent = 'Return to payment options';
        notice.append(message + ' ', back);
        btn.before(notice);
      }
      get('/checkout-settings').then(settings => {
        if (settings.payment_methods.includes(paymentMethod)) btn.style.removeProperty('display');
        else showPaymentNotice('This payment method is currently paused.');
      }).catch(() => showPaymentNotice('Payment options could not be verified.'));
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        if (btn.classList.contains('disabled')) return;
        // Billing details were validated & saved on the checkout page
        let billing = null;
        try { billing = JSON.parse(sessionStorage.getItem('guest_billing') || 'null'); } catch (_) {}
        if (!billing && currentUser) {
          billing = {
            full_name: currentUser.full_name || currentUser.username,
            email: currentUser.email,
            phone: currentUser.phone || '',
            address: currentUser.address || '',
          };
        }
        if (!billing || !billing.phone || !billing.address || !billing.full_name) {
          alert('Please fill in your billing information first.');
          location.href = routeHref('checkout.html');
          return;
        }
        let quote;
        try { quote = JSON.parse(sessionStorage.getItem('checkout_quote') || 'null'); } catch (_) {}
        if (!quote) {
          location.href = routeHref('checkout.html');
          return;
        }
        btn.classList.add('disabled');
        btn.textContent = 'Placing order...';
        try {
          const r = await post('/orders', {
            ...billing,
            shipping_method: sessionStorage.getItem('shipping_method') || 'standard',
            payment_method: paymentMethod,
            coupon_code: quote.coupon_code,
            checkout_quote: { offer_id: quote.offer_id, total_cents: quote.total_cents },
          });
          // Count a purchase only after the order API confirms it succeeded.
          const purchase = ga4CartPayload(r.items, Math.max(0, Number(r.subtotal) - Number(r.discount_amount || 0)));
          if (purchase && r.order_id) queueEcommerceForNextPage('purchase', {
            ...purchase, transaction_id: 'PH-' + r.order_id,
            shipping: Number(r.shipping_fee) || 0,
          });
          sessionStorage.setItem('last_order', JSON.stringify({
            order_id: r.order_id,
            total: r.total,
            payment_method: paymentMethod,
            invoice_number: r.invoice_number || '',
            invoice_file: r.invoice_file || '',            invoice_url: r.invoice_url || ('/api/orders/' + r.order_id + '/invoice'),
          }));
          sessionStorage.removeItem('guest_billing');
          sessionStorage.removeItem('checkout_quote');
          location.href = routeHref(r.redirect || 'payment-success.html');
        } catch (err) {
          if (err.code === 'CHECKOUT_CHANGED') {
            sessionStorage.removeItem('checkout_quote');
            sessionStorage.setItem('checkout_changed', err.message);
            location.href = routeHref('checkout.html');
            return;
          }
          btn.classList.remove('disabled');
          btn.textContent = 'Try Again';
          alert(err.message);
        }
      });
    };
  }

  /* ---------- session ---------- */
  function setSessionNavigation(isAuthenticated) {
    $$('a[href="intro.html"], a[href="login.html"]').forEach((link) => {
      link.href = isAuthenticated ? 'intro.html' : 'login.html';
      link.innerHTML = isAuthenticated
        ? '<i class="ti ti-logout"></i>Sign Out'
        : '<i class="ti ti-login"></i>Sign In';
    });
  }

  async function loadSession() {
    try {
      const data = await get('/auth/me');
      currentUser = data.user;
      setSessionNavigation(true);
      // Sidenav identity
      const name = $('.sidenav-profile .user-name');
      if (name) name.textContent = currentUser.username;
      const accountName = document.getElementById('accountDisplayName');
      if (accountName) accountName.textContent = currentUser.username;
      // Notification badge
      const badge = $('.sidenav-nav .badge');
      if (badge) {
        badge.textContent = data.unread_notifications;
        badge.style.display = data.unread_notifications ? '' : 'none';
      }
      // Cart count badges used by the template
      updateCartBadge(data.cart_count);
      // Wire sign-out link
      $$('a[href="intro.html"]').forEach((a) => {
        if (/sign\s*out/i.test(a.textContent)) {
          a.addEventListener('click', async (e) => {
            e.preventDefault();
            await post('/auth/logout');
            location.href = routeHref('home.html');
          });
        }
      });
    } catch (_) {
      currentUser = null;
      setSessionNavigation(false);
      const name = $('.sidenav-profile .user-name');
      if (name) name.textContent = 'Guest';
      const accountName = document.getElementById('accountDisplayName');
      if (accountName) accountName.textContent = 'Guest';
      // Guests still get a cart badge
      refreshCartBadge();
    }
  }

  function updateCartBadge(count) {
    $$('.cart-count, [data-cart-count]').forEach((el) => { el.textContent = count; });
  }

  async function refreshCartBadge() {
    try {
      const data = await get('/cart');
      updateCartBadge(data.items.reduce((s, i) => s + i.quantity, 0));
    } catch (_) {}
  }

  /* ---------- page wiring ---------- */
  const wiring = {
    'login.html': function () {
      const form = $('form');
      if (!form) return;
      form.removeAttribute('action');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const r = await post('/auth/login', {
            username: $('#username').value.trim(),
            password: $('#password').value,
          });
          location.href = routeHref(r.redirect || 'home.html');
        } catch (err) { alertBox(form, err.message); }
      });
    },

    'register.html': function () {
      const form = $('form');
      if (!form) return;
      form.removeAttribute('action');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = form.querySelector('button[type="submit"]');
        if (btn) { btn.disabled = true; btn.textContent = 'Creating account...'; }
        try {
          await post('/auth/register', {
            username: $('#username').value.trim(),
            email: $('#email').value.trim(),
            password: $('#registerPassword').value,
          });
          // Show professional success message, then redirect to login
          const wrap = $('.register-form') || form.parentElement;
          wrap.innerHTML =
            '<div class="text-center py-4">' +
              '<div style="width:64px;height:64px;margin:0 auto 16px;border-radius:50%;background:#22c55e;display:flex;align-items:center;justify-content:center">' +
                '<i class="ti ti-check" style="font-size:32px;color:#fff"></i>' +
              '</div>' +
              '<h5 style="color:#1f0755;font-weight:700;margin-bottom:8px">Successfully Signed Up!</h5>' +
              '<p style="color:#6b7280;font-size:14px;margin-bottom:16px">Your account has been created. Please log in to continue shopping.</p>' +
              '<a class="btn btn-warning btn-lg w-100" href="login.html">Go to Login</a>' +
            '</div>';
        } catch (err) {
          alertBox(form, err.message);
          if (btn) { btn.disabled = false; btn.textContent = 'Sign Up'; }
        }
      });
    },

    'forget-password.html': function () {
      const form = $('form');
      if (!form) return;
      form.removeAttribute('action');
      const input = $('input', form);
      const btn = form.querySelector('button[type="submit"]');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = (input && input.value || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          alertBox(form, 'Please enter a valid email address.');
          return;
        }
        if (btn) { btn.disabled = true; btn.textContent = 'Sending code...'; }
        try {
          const r = await post('/auth/forgot-password', { email });
          sessionStorage.setItem('reset_email', email);
          sessionStorage.removeItem('reset_code');
          alertBox(form, r.message + (r.dev_code ? ' Code: ' + r.dev_code : ''), 'success');
          setTimeout(() => { location.href = routeHref('otp-confirm.html'); }, 2500);
        } catch (err) {
          alertBox(form, err.message);
          if (btn) { btn.disabled = false; btn.textContent = 'Reset Password'; }
        }
      });
    },
    'otp-confirm.html': function () {
      const form = $('form');
      if (!form) return;
      form.removeAttribute('action');
      const codeInputs = $$('.single-otp-input', form);
      const btn = form.querySelector('button[type="submit"]');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = codeInputs.map((i) => i.value).join('').trim();
        if (code.length !== 6) {
          alertBox(form, 'Please enter the full 6-digit code from your email.');
          return;
        }
        const email = sessionStorage.getItem('reset_email');
        if (!email) {
          alertBox(form, 'No email on file. Please request a new code first.');
          setTimeout(() => { location.href = routeHref('forget-password.html'); }, 1500);
          return;
        }
        if (btn) { btn.disabled = true; btn.textContent = 'Verifying...'; }
        try {
          // Check the code right away so a wrong code is caught here,
          // before the user types a new password.
          await post('/auth/verify-code', { email, code });
          sessionStorage.setItem('reset_code', code);
          location.href = routeHref('change-password.html');
        } catch (err) {
          alertBox(form, err.message);
          if (btn) { btn.disabled = false; btn.textContent = 'Verify & Proceed'; }
          codeInputs.forEach((i) => { i.value = ''; });
          if (codeInputs[0]) codeInputs[0].focus();
        }
      });

      // "Resend OTP" link (appears after the 60s countdown in otp-timer.js)
      const host = $('#resendOTP');
      if (host) {
        host.addEventListener('click', async (e) => {
          const link = e.target.closest('.resendOTP');
          if (!link) return;
          e.preventDefault();
          const email = sessionStorage.getItem('reset_email');
          if (!email) { alertBox(form, 'No email on file. Please start over.'); return; }
          try {
            const r = await post('/auth/forgot-password', { email });
            alertBox(form, r.message, 'success');
            if (window.__restartOtpTimer) window.__restartOtpTimer();
          } catch (err) { alertBox(form, err.message); }
        });
      }
    },

    'change-password.html': function () {
      const form = $('form');
      if (!form) return;
      form.removeAttribute('action');
      const fields = $$('input[type="password"]', form);
      const email = sessionStorage.getItem('reset_email');
      const code = sessionStorage.getItem('reset_code');
      const isReset = !!(email && code);
      if (isReset) {
        // Reset mode: the email OTP replaces the "Old Password" field.
        const oldField = fields[0] && fields[0].closest('.mb-3');
        if (oldField) oldField.style.display = 'none';
        const title = $('.page-heading h6');
        if (title) title.textContent = 'Reset Password';
      }
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isReset) {
          const newPwd = fields[1].value;
          const confirmPwd = fields[2] ? fields[2].value : newPwd;
          if (newPwd.length < 8) { alertBox(form, 'New password must be at least 8 characters.'); return; }
          if (newPwd !== confirmPwd) { alertBox(form, 'New passwords do not match.'); return; }
          try {
            const r = await post('/auth/reset-password', { email, code, password: newPwd });
            sessionStorage.removeItem('reset_email');
            sessionStorage.removeItem('reset_code');
            location.href = routeHref(r.redirect || 'forget-password-success.html');
          } catch (err) {
            alertBox(form, err.message);
            if (/invalid or expired|too many attempts/i.test(err.message)) {
              sessionStorage.removeItem('reset_email');
              sessionStorage.removeItem('reset_code');
            }
          }
        } else {
          if (!requireLogin()) return;
          const current = fields[0].value;
          const newPwd = fields[1] ? fields[1].value : current;
          const confirmPwd = fields[2] ? fields[2].value : newPwd;
          if (newPwd.length < 8) { alertBox(form, 'New password must be at least 8 characters.'); return; }
          if (newPwd !== confirmPwd) { alertBox(form, 'New passwords do not match.'); return; }
          try {
            await post('/auth/change-password', {
              current_password: current,
              new_password: newPwd,
            });
            alertBox(form, 'Password changed successfully.', 'success');
          } catch (err) { alertBox(form, err.message); }
        }
      });
    },

    'edit-profile.html': function () {
      const form = $('.user-data-card form');
      if (!form) return;
      const inputs = $$('input', form);
      const [username, fullName, phone, email, address] = inputs;
      if (currentUser) {
        username.value = currentUser.username || '';
        fullName.value = currentUser.full_name || '';
        phone.value = currentUser.phone || '';
        email.value = currentUser.email || '';
        address.value = currentUser.address || '';
      }
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!requireLogin()) return;
        try {
          await put('/profile', {
            username: username.value.trim(),
            phone: phone.value.trim(),
            email: email.value.trim(),
            address: address.value.trim(),
          });
          alertBox(form, 'Profile saved.', 'success');
        } catch (err) { alertBox(form, err.message); }
      });
    },

    'cart.html': async function () {
      const tbody = $('.cart-table tbody') || document.getElementById('cartTbody');
      if (!tbody) return;
      const totalWrap = $('.cart-amount-area'); // contains the "Rs. 38.84" demo number
      // Hide the demo total IMMEDIATELY so it never flashes before real data loads
      if (totalWrap) totalWrap.style.display = 'none';
      let data;
      try { data = await get('/cart'); } catch (err) {
        tbody.innerHTML = '<tr><td colspan="4" class="text-center py-4 text-danger">Could not load cart. Please refresh the page.</td></tr>';
        return;
      }

      function render({ items, ...pricing }) {
        if (!items.length) {
          tbody.innerHTML = '<tr><td colspan="4" class="text-center py-4">Your cart is empty. <a href="home.html">Shop now</a></td></tr>';
          // Hide the total bar so the stale demo number never shows on an empty cart
          if (totalWrap) totalWrap.style.display = 'none';
        } else {          if (totalWrap) totalWrap.style.display = '';
          tbody.innerHTML = items.map((i) => (
            '<tr>' +
              '<th scope="row"><a class="remove-product" href="#" data-remove="' + i.cart_id + '"><i class="ti ti-x"></i></a></th>' +
              '<td class="cart-image-cell"><img class="rounded" width="40" height="40" ' + pictureAttributes(i.image || '/img/product/1.webp', '40px') + ' alt="' + escapeHtml(i.name) + '" loading="eager" decoding="async"></td>' +
              '<td><a class="product-title" href="' + escapeHtml(i.url_path || routeHref(i.slug + '.html')) + '">' + escapeHtml(i.name) +
                '<span class="mt-1">' + money(i.price) + ' × ' + i.quantity + '</span></a></td>' +
              '<td><div class="quantity"><input class="qty-text" type="number" min="1" max="99" value="' + i.quantity +
                '" data-qty="' + i.cart_id + '"></div></td>' +
            '</tr>'
          )).join('');
        }
        showSavings(totalWrap, pricing);
        const totalEl = $('.cart-amount-area .cart-total');
        if (totalEl) totalEl.textContent = (pricing.merchandise_total ?? pricing.subtotal).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

        $$('[data-remove]', tbody).forEach((el) => el.addEventListener('click', async (e) => {
          e.preventDefault();
          await del('/cart/' + el.dataset.remove);
          refresh();
        }));
        $$('[data-qty]', tbody).forEach((el) => el.addEventListener('change', async () => {
          await put('/cart/' + el.dataset.qty, { quantity: Number(el.value) });
          refresh();
        }));
      }
      async function refresh() {
        data = await get('/cart');
        render(data);
        refreshCartBadge();
      }
      render(data);
    },

    'checkout.html': async function () {
      // Works for guests too — billing info is entered right on this page
      const checkoutTotal = $('.cart-amount-area');
      // Hide the demo "Rs. 39.84" IMMEDIATELY so it never flashes before real data loads
      if (checkoutTotal) checkoutTotal.style.display = 'none';
      const billingCard = $('.billing-information-card .user-data-card .card-body');
      const billing = currentUser ? {
        name: currentUser.full_name || currentUser.username || '',
        email: currentUser.email || '',
        phone: currentUser.phone || '',
        address: currentUser.address || '',
      } : { name: '', email: '', phone: '', address: '' };
      try {
        const saved = JSON.parse(sessionStorage.getItem('guest_billing') || 'null');
        if (saved) Object.assign(billing, {
          name: saved.full_name, email: saved.email, phone: saved.phone, address: saved.address,
        });
      } catch (_) {}

      // Replace the static billing card with an editable form
      if (billingCard) {
        billingCard.innerHTML =
          '<div class="mb-3"><div class="title mb-2"><i class="ti ti-user"></i><span>Full Name</span></div>' +
            '<input class="form-control" id="billName" type="text" placeholder="Your full name" value="' + escapeHtml(billing.name) + '"></div>' +
          '<div class="mb-3"><div class="title mb-2"><i class="ti ti-mail"></i><span>Email Address</span></div>' +
            '<input class="form-control" id="billEmail" type="email" placeholder="you@example.com" value="' + escapeHtml(billing.email) + '"></div>' +
          '<div class="mb-3"><div class="title mb-2"><i class="ti ti-phone"></i><span>Phone Number</span></div>' +
            '<input class="form-control" id="billPhone" type="text" placeholder="07X XXX XXXX" value="' + escapeHtml(billing.phone) + '"></div>' +
          '<div class="mb-3"><div class="title mb-2"><i class="ti ti-location"></i><span>Shipping Address</span></div>' +
            '<input class="form-control" id="billAddress" type="text" placeholder="Street, City" value="' + escapeHtml(billing.address) + '"></div>' +
          '<div class="api-alert alert alert-danger py-2 px-3 mb-2" id="billError" style="display:none;font-size:13px"></div>';
      }

      function billingValid() {
        const err = $('#billError');
        const name = $('#billName') && $('#billName').value.trim();
        const email = $('#billEmail') && $('#billEmail').value.trim();
        const phone = $('#billPhone') && $('#billPhone').value.trim();
        const address = $('#billAddress') && $('#billAddress').value.trim();
        let msg = '';
        if (!name) msg = 'Please enter your full name.';
        else if (!phone) msg = 'Please enter your phone number.';
        else if (!address) msg = 'Please enter your shipping address.';
        else if (!email) msg = 'Please enter your email address.';
        if (msg && err) { err.textContent = msg; err.style.display = 'block'; return null; }
        if (err) err.style.display = 'none';
        return { full_name: name, email, phone, address };
      }

      const shippingList = $('.shipping-method-choose-card ul');
      if (shippingList) shippingList.style.display = 'none';
      let deliveryOptions = [];
      let checkoutReady = false;
      let pricing;
      let coupon = null;
      let quoteChanged;
      try {
        quoteChanged = sessionStorage.getItem('checkout_changed');
        sessionStorage.removeItem('checkout_changed');
        let [data, settings] = await Promise.all([get('/cart'), get('/checkout-settings')]);
        if (data.offer_id !== settings.offer_id) {
          [data, settings] = await Promise.all([get('/cart'), get('/checkout-settings')]);
        }
        if (data.offer_id !== settings.offer_id) throw new Error('Checkout changed while loading.');
        pricing = data;
        deliveryOptions = settings.delivery_options;
        const radioIds = { standard: 'standardShipping', express: 'expressShipping', pickup: 'storePickup' };
        if (shippingList) {
          shippingList.innerHTML = deliveryOptions.map((option, index) => {
            const id = radioIds[option.method];
            return '<li><input id="' + id + '" type="radio" name="selector" value="' + option.method + '"' + (index === 0 ? ' checked' : '') + '>' +
              '<label for="' + id + '">' + escapeHtml(option.label) + '<span>' +
              (option.fee === 0 ? 'FREE' : money(option.fee)) + '</span></label><div class="check"></div></li>';
          }).join('');
          shippingList.style.display = '';
        }
        checkoutReady = settings.store_open && deliveryOptions.length > 0;
        if (checkoutReady && data.items.length)
          trackEcommerce('begin_checkout', ga4CartPayload(data.items, data.subtotal));
        if (!checkoutReady) {
          const err = $('#billError');
          if (err) {
            err.textContent = settings.store_open ? 'No delivery methods are currently available. Please contact us.' : 'The store is currently closed. Please try again later.';
            err.style.display = 'block';
          }
        }
        if (checkoutReady && data.items.length) {
          if (quoteChanged) {
            const notice = document.createElement('p');
            notice.className = 'px-3 pt-2 mb-0 small';
            notice.setAttribute('role', 'status');
            notice.textContent = quoteChanged;
            checkoutTotal?.before(notice);
          }
          const couponField = document.createElement('details');
          couponField.className = 'px-3 pt-2';
          couponField.innerHTML = '<summary class="small">Have a coupon?</summary><label class="small d-block">Coupon code <input class="form-control" type="text" maxlength="32"></label><button class="btn btn-sm btn-outline-primary my-1" type="button">Apply coupon</button><p class="small mb-0" role="status"></p>';
          checkoutTotal?.append(couponField);
          const input = couponField.querySelector('input');
          const apply = couponField.querySelector('button');
          const status = couponField.querySelector('p');
          input.addEventListener('input', () => { coupon = null; status.textContent = ''; updateTotal(); });
          apply.addEventListener('click', async () => {
            const code = input.value.trim();
            if (!code || apply.disabled) return;
            apply.disabled = true;
            input.disabled = true;
            try {
              const result = await post('/coupons/validate', { code });
              if (result.offer_id !== pricing.offer_id || result.subtotal !== pricing.subtotal) {
                sessionStorage.setItem('checkout_changed', 'Your checkout total changed. Please review it before placing your order.');
                location.reload();
                return;
              }
              coupon = result;
              status.textContent = 'Coupon applied.';
            } catch (error) {
              coupon = null;
              status.textContent = error.message;
            } finally {
              apply.disabled = false;
              input.disabled = false;
              updateTotal();
            }
          });
        }
        if (!data.items.length) {
          const btn = $('.cart-amount-area .btn');
          if (btn) { btn.textContent = 'Cart is Empty'; btn.classList.add('disabled'); }
        }
      } catch (_) {
        const err = $('#billError');
        if (err) { err.textContent = 'Could not load checkout. Please refresh and try again.'; err.style.display = 'block'; }
      }

      // Include the selected delivery fee in the reviewed total.
      function selectedShipping() {
        const checked = $('input[name="selector"]:checked');
        return deliveryOptions.find(option => checked && option.method === checked.value) || deliveryOptions[0];
      }
      function totalCents(selected) {
        const merchandise = coupon?.total ?? pricing.merchandise_total ?? pricing.subtotal;
        return Math.round(merchandise * 100) + Math.round(selected.fee * 100);
      }
      function updateTotal() {
        const totalEl = $('.cart-amount-area .cart-total');
        const selected = selectedShipping();
        if (!pricing || !selected) return;
        if (totalEl) totalEl.textContent = (totalCents(selected) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        showSavings(checkoutTotal, pricing, coupon?.discount_amount);
        if (checkoutTotal && pricing.items.length && checkoutReady) checkoutTotal.style.display = '';
      }
      $$('input[name="selector"]').forEach((r) => r.addEventListener('change', updateTotal));
      updateTotal();

      // "Continue to Payment" → validate billing first, then go to payment-method page
      $$('a[href="checkout-payment.html"]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          if (!checkoutReady || !selectedShipping()) { alert('Checkout is currently unavailable. Please refresh or contact us.'); return; }
          if (!pricing?.items.length) { alert('Your cart is empty.'); return; }
          const b = billingValid();
          if (!b) return; // missing name / phone / address → block
          sessionStorage.setItem('guest_billing', JSON.stringify(b));
          const selected = selectedShipping();
          sessionStorage.setItem('shipping_method', selected.method);
          sessionStorage.setItem('checkout_quote', JSON.stringify({
            offer_id: pricing.offer_id ?? null,
            total_cents: totalCents(selected),
            coupon_code: coupon?.code,
          }));
          location.href = routeHref('checkout-payment.html');
        });
      });
    },

    'checkout-payment.html': async function () {
      const status = document.getElementById('paymentMethodsStatus');
      async function loadMethods() {
        if(status) status.textContent='Loading available payment methods…';
        try {
          const settings = await get('/checkout-settings');
          $$('.single-payment-method').forEach(option => {
            const link=option.querySelector('a');
            const method=link?.classList.contains('cash')?'cash':link?.classList.contains('bank')?'bank':'unsupported';
            const visible=settings.payment_methods.includes(method);
            const column=option.closest('.col-6');
            if(column) { column.hidden=!visible;column.style.display=visible?'':'none'; }
            option.hidden=!visible;option.style.display=visible?'':'none';
          });
          if(status) status.textContent=settings.payment_methods.length?'':'No payment methods are available. Please contact the store.';
        } catch (_) {
          if(status) { status.replaceChildren(document.createTextNode('Could not load payment methods. '));const retry=document.createElement('button');retry.type='button';retry.className='btn btn-primary btn-sm';retry.textContent='Retry';retry.onclick=loadMethods;status.append(retry); }
        }
      }
      await loadMethods();
    },

    // --- Final payment pages: place the real order on button click ---
    'checkout-cash.html': placeOrderPage('cash'),
    'checkout-bank.html': placeOrderPage('bank'),

    // --- Success page: the order's branded PDF invoice downloads itself ---
    'payment-success.html': function () {
      const info = sessionStorage.getItem('last_order');
      if (!info) return;
      try {
        const order = JSON.parse(info) || {};
        const orderId = Number(order.order_id);
        if (!Number.isSafeInteger(orderId) || orderId < 1) return;

        const invoiceUrl = order.invoice_url || ('/api/orders/' + orderId + '/invoice');
        const download = $('#invoiceDownload');
        if (!download) return;
        download.href = invoiceUrl;
        // Keeps the saved file name identical to the one the server suggests.
        download.setAttribute('download', order.invoice_file || ('PixelHouse-Invoice-' + orderId + '.pdf'));

        const preview = $('#invoicePreview');
        if (preview) preview.href = invoiceUrl + '?view=1';

        const text = (sel, value) => { const el = $(sel); if (el) el.textContent = value; };
        const receipt = $('#invoiceReceipt');        if (receipt) receipt.classList.remove('d-none');
        text('#invoiceNumber', order.invoice_number || ('Order #' + orderId));
        text('#invoiceOrderNo', '#' + orderId);
        text('#invoiceTotal', money(order.total));
        /* cod-success-copy:start */
        // COD orders are unpaid at checkout: the heading must say the order
        // was placed, and the total must read "pay on delivery" — never
        // "Payment successful" / "paid with cash" for an unpaid order.
        // Bank orders keep the paid wording. GA4 purchase tracking is
        // untouched: it fires from the order API success, not from this text.
        const isCashOnDelivery = String(order.payment_method || '').toLowerCase() === 'cash';
        const successHeading = document.getElementById('paymentSuccessHeading');
        if (successHeading) successHeading.textContent = isCashOnDelivery ? 'Order placed successfully' : 'Payment successful';
        text('#invoicePaymentMethod', order.payment_method ? (isCashOnDelivery ? '· pay on delivery' : '· paid with ' + String(order.payment_method).replace('-', ' ')) : '');
        /* cod-success-copy:end */

        const downloadedKey = 'invoice_downloaded_' + orderId;
        if (sessionStorage.getItem(downloadedKey)) {
          text('#invoiceNote', 'Invoice already downloaded for this order — use the button above to save another copy.');
        } else {
          setTimeout(() => {
            sessionStorage.setItem(downloadedKey, '1');
            download.click();
          }, 400);
        }
      } catch (_) {}
    },

    'my-order.html': async function () {
      const wrap = $('.my-order-area, .order-wrapper, .page-content-wrapper .container');
      if (!wrap) return;
      if (!currentUser) return;
      try {
        const { orders } = await get('/orders');
        if (!orders.length) return; // keep template demo content
        wrap.innerHTML = orders.map((o) => (
          '<div class="card mb-3"><div class="card-body">' +
            '<div class="d-flex justify-content-between"><h6>Order #' + o.id + '</h6>' +
            '<span class="badge badge-' + (o.status === 'pending' ? 'warning' : 'success') + '">' + escapeHtml(o.status) + '</span></div>' +
            '<p class="mb-1 text-muted" style="font-size:12px">' + escapeHtml(o.created_at) + ' · ' + escapeHtml(o.payment_method) + '</p>' +
            o.items.map((i) => '<div class="d-flex justify-content-between" style="font-size:13px"><span>' + escapeHtml(i.name) + ' × ' + Number(i.quantity) + '</span><span>' + money(i.price * i.quantity) + '</span></div>').join('') +
            '<hr><div class="d-flex justify-content-between"><strong>Total</strong><strong>' + money(o.total) + '</strong></div>' +
            '<div class="text-right mt-2"><a class="btn btn-sm btn-outline-primary" href="/api/orders/' + o.id + '/invoice" download title="Download the PDF invoice for order #' + o.id + '"><i class="ti ti-file-download"></i> Invoice (PDF)</a></div>' +
          '</div></div>'
        )).join('');
      } catch (_) {}
    },

    'notifications.html': async function () {
      const wrap = $('.notification-area, .page-content-wrapper .container');
      if (!wrap || !currentUser) return;
      try {
        const { notifications } = await get('/notifications');
        if (!notifications.length) return;
        wrap.innerHTML = notifications.map((n) => (
          '<div class="card mb-2"><div class="card-body py-2">' +
            '<h6 class="mb-1">' + escapeHtml(n.title) + '</h6>' +
            '<p class="mb-1" style="font-size:13px">' + escapeHtml(n.body) + '</p>' +
            '<small class="text-muted">' + escapeHtml(n.created_at) + '</small>' +
          '</div></div>'
        )).join('');
        await post('/notifications/read');
      } catch (_) {}
    },

    'contact.html': function () {
      const form = $('form');
      if (!form) return;
      form.removeAttribute('action');
      // Prefill from ?subject= & ?message= (used by Camera Trade enquiries)
      const params = new URLSearchParams(location.search);
      const prefillInputs = $$('input', form);
      const prefillMessage = $('textarea', form);
      if (params.get('subject') && prefillInputs[2]) prefillInputs[2].value = params.get('subject');
      if (params.get('message') && prefillMessage) prefillMessage.value = params.get('message');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const inputs = $$('input', form);
        const textarea = $('textarea', form);
        try {
          await post('/contact', {
            name: inputs[0] ? inputs[0].value : '',
            email: inputs[1] ? inputs[1].value : (currentUser ? currentUser.email : ''),
            subject: inputs[2] ? inputs[2].value : '',
            message: textarea ? textarea.value : '',
          });
          alertBox(form, 'Message sent! We will get back to you soon.', 'success');
          form.reset();
        } catch (err) { alertBox(form, err.message); }
      });
    },

    'profile.html': function () {
      const username = currentUser ? currentUser.username : 'Guest';
      const set = (id, val) => { const el = document.getElementById(id); if (el && val) el.textContent = val; };
      set('profileUsername', username);
      set('profileDisplayName', username);
      if (!currentUser) return;
      set('profileFullName', (currentUser.full_name || '').toUpperCase() || username.toUpperCase());
      set('profilePhone', currentUser.phone || '—');
      // Fill email row by position among the profile data rows
      const rows = $$('.profile-wrapper-area .single-profile-data .data-content, .user-data-card .single-profile-data .data-content');
      rows.forEach((el) => {
        if (el.previousElementSibling && /Email/i.test(el.previousElementSibling.textContent)) {
          el.textContent = currentUser.email || '—';
        }
        if (el.previousElementSibling && /Shipping/i.test(el.previousElementSibling.textContent)) {
          el.textContent = currentUser.address || '—';
        }
      });
      const headerName = $('.user-info-card .user-info h5');
      if (headerName) headerName.textContent = username;
      // Sidenav profile name
      const sideName = $('.sidenav-profile .user-name');
      if (sideName) sideName.textContent = username;
    },

    'featured-products.html': async function () { await renderProductGrid({ featured: '1' }); },
    'flash-sale.html': async function () { await renderProductGrid({ flash_sale: '1' }); },

    'shop-list.html': async function () { await renderProductGrid({}); },
    'shop-grid.html': async function () { await renderProductGrid({}); },
    'sub-catagory.html': async function () { await renderProductGrid({}); },
    'products.html': async function () { await wireAllProductsPage(); },
  };

  async function renderProductGrid(query) {
    const grid = $('.flash-sale-wrapper .row, .featured-products-wrapper .row, .top-products-area .row, .page-content-wrapper .row.g-2, .page-content-wrapper > .container > .row.g-2');
    const grid2 = grid || $('.page-content-wrapper .py-3 .container .row.g-2');
    if (!grid2) return;
    try {
      const qs = new URLSearchParams(query).toString();
      const { products } = await get('/products?' + qs);
      if (!Array.isArray(products)) return;
      const filter = wireCameraFilters(render);
      function render() {
        const matches = filter(products);
        grid2.innerHTML = matches.length ? matches.map(productCardHTML).join('')
          : '<div class="col-12"><p role="status">No products match these filters. Try clearing filters.</p></div>';
        bindProductButtons(grid2);
      }
      render();
    } catch (_) {}
  }

  async function wireAllProductsPage() {
    const grid = $('#allProductsGrid');    const categoryWrap = $('#allProductsCategories');
    const searchForm = $('#allProductsSearch');
    const searchInput = $('#allProductsSearchInput');
    const campingNavigation = $('#campingCategoryNavigation');
    const campingBanner = $('#campingCategoryBanner');
    const categoryHeading = $('#allProductsCategoryHeading');
    const pageHeading = $('.page-heading h6');
    const pagination = $('#allProductsPagination');
    const count = $('#allProductsCount');
    const empty = $('#allProductsEmpty');
    if (!grid || !categoryWrap || !searchForm || !searchInput || !pagination || !count || !empty) return;

    const perPage = 12;
    let products = [];
    let category = new URLSearchParams(location.search).get('category') || '';
    let search = new URLSearchParams(location.search).get('q') || '';
    let currentPage = Math.max(1, Number(new URLSearchParams(location.search).get('page')) || 1);
    searchInput.value = search;

    function updateUrl() {
      const params = new URLSearchParams();
      if (category) params.set('category', category);
      if (search) params.set('q', search);
      if (currentPage > 1) params.set('page', currentPage);
      history.replaceState(null, '', '/products' + (params.size ? '?' + params.toString() : ''));
    }

    function filteredProducts() {
      const words = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
      return products.filter((product) =>
        (!category || product.category === category) &&
        words.every((word) => (product.name + ' ' + (product.description || '')).toLowerCase().includes(word))
      );
    }

    function renderCategories() {
      const camping = category === 'Camping Accessories';
      if (campingNavigation) campingNavigation.hidden = !camping;
      if (campingBanner) campingBanner.hidden = !camping;
      searchForm.hidden = camping;
      categoryWrap.hidden = camping;
      categoryWrap.classList.toggle('d-flex', !camping);
      if (categoryHeading) categoryHeading.textContent = camping ? 'Products' : 'Product Categories';
      if (pageHeading) pageHeading.textContent = camping ? 'Camping Accessories' : 'All Products';
      const categories = [...new Set(products.map((product) => product.category).filter(Boolean))].sort();
      categoryWrap.innerHTML = [
        '<button class="btn btn-sm ' + (!category ? 'btn-primary' : 'btn-outline-primary') + '" type="button" data-category="">All</button>',
        ...categories.map((name) => '<button class="btn btn-sm ' + (category === name ? 'btn-primary' : 'btn-outline-primary') + '" type="button" data-category="' + escapeHtml(name) + '">' + escapeHtml(name) + '</button>'),
      ].join('');
    }

    function renderPagination(pageCount) {
      if (pageCount < 2) { pagination.innerHTML = ''; return; }
      const buttons = [];
      buttons.push('<li class="page-item ' + (currentPage === 1 ? 'disabled' : '') + '"><button class="page-link" type="button" data-page="' + (currentPage - 1) + '" aria-label="Previous page"><i class="ti ti-chevron-left"></i></button></li>');
      for (let number = 1; number <= pageCount; number += 1) {
        buttons.push('<li class="page-item ' + (number === currentPage ? 'active' : '') + '"><button class="page-link" type="button" data-page="' + number + '" aria-label="Page ' + number + '" aria-current="' + (number === currentPage ? 'page' : 'false') + '">' + number + '</button></li>');
      }
      buttons.push('<li class="page-item ' + (currentPage === pageCount ? 'disabled' : '') + '"><button class="page-link" type="button" data-page="' + (currentPage + 1) + '" aria-label="Next page"><i class="ti ti-chevron-right"></i></button></li>');
      pagination.innerHTML = buttons.join('');
    }

    function render() {
      const matches = filteredProducts();
      const pageCount = Math.max(1, Math.ceil(matches.length / perPage));
      currentPage = Math.min(currentPage, pageCount);
      const start = (currentPage - 1) * perPage;
      const visibleProducts = matches.slice(start, start + perPage);
      count.textContent = matches.length + ' product' + (matches.length === 1 ? '' : 's');
      grid.innerHTML = visibleProducts.map(productCardHTML).join('');
      empty.classList.toggle('d-none', matches.length > 0);
      renderCategories();
      renderPagination(pageCount);
      bindProductButtons(grid);
      updateUrl();
    }

    categoryWrap.addEventListener('click', (event) => {
      const button = event.target.closest('[data-category]');
      if (!button) return;
      category = button.dataset.category;
      currentPage = 1;
      render();
    });
    searchForm.addEventListener('submit', (event) => {
      event.preventDefault();
      search = searchInput.value.trim();
      currentPage = 1;
      render();
    });
    pagination.addEventListener('click', (event) => {
      const button = event.target.closest('[data-page]');
      if (!button || button.closest('.disabled')) return;
      currentPage = Number(button.dataset.page);
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    try {
      const data = await get('/products');
      products = data.products || [];
      render();
    } catch (_) {
      empty.textContent = 'Products are unavailable right now. Please try again.';
      empty.classList.remove('d-none');
    }
  }

  /* ---------- product detail pages: wire "Add to Cart" ---------- */
  async function wireProductDetail() {
    const queryProduct = globalThis.PixelHouseRoutes?.data?.productSlug || document.body?.dataset?.productSlug || new URLSearchParams(location.search).get('product');
    const slug = queryProduct || page.replace('.html', '');
    const isDynamicProduct = page === 'single-product.html' && Boolean(queryProduct);
    // Only run on actual product detail pages (not home, index, cart, etc.)
    if (!slug || page === 'index.html' || page === 'home.html') return;

    let liveProduct = null;
    try {
      const result = await get('/products/' + encodeURIComponent(slug));
      liveProduct = result.product;
      if (liveProduct) trackEcommerce('view_item', ga4SingleItemPayload(liveProduct));
      if (liveProduct) {
        const price = $('.p-title-price .sale-price');
        if (price) price.innerHTML = money(liveProduct.price);
      }
      if (isDynamicProduct && liveProduct) {
        const salePanel = $('.flash-sale-panel');
        if (salePanel && !Number(liveProduct.flash_sale)) salePanel.hidden = true;
        const title = $('.p-title-price h5');
        const price = $('.p-title-price .sale-price');
        const description = $('.p-specification .container p');
        const slides = $('.product-slides');
        if (title) title.textContent = liveProduct.name;
        if (price) price.innerHTML = money(liveProduct.price);
        if (description) description.textContent = liveProduct.description || 'Contact PixelHouse for more product details.';
        if (slides) {
          const carousel = window.jQuery ? window.jQuery(slides) : null;
          if (carousel && carousel.data('owl.carousel')) carousel.owlCarousel('destroy');
          const gallery = Array.from(new Set([
            liveProduct.zoom_image || liveProduct.image,
            ...(Array.isArray(liveProduct.images) ? liveProduct.images : []).filter(image => !liveProduct.zoom_image || image !== liveProduct.image),
          ].filter((image) => typeof image === 'string' && image.trim())));
          slides.innerHTML = gallery.map((image) =>
            '<div class="single-product-slide dynamic-product-slide"><img class="dynamic-product-image" ' +
            pictureAttributes(image, '(min-width: 1200px) 1120px, 100vw') + ' alt="' + escapeHtml(liveProduct.name) + '" draggable="false"></div>'
          ).join('');
          if (carousel && typeof carousel.owlCarousel === 'function') {
            carousel.owlCarousel({
              items: 1,
              margin: 0,
              loop: false,
              autoplay: false,
              smartSpeed: 250,
              slideBy: 1,
              dots: gallery.length > 1,
              nav: gallery.length > 1,
              navText: ['<i class="ti ti-chevron-left"></i>', '<i class="ti ti-chevron-right"></i>'],
              mouseDrag: true,
              touchDrag: true,
            });
          }
          const firstImage = $('.dynamic-product-image', slides);
          if (!firstImage || firstImage.complete) document.documentElement.classList.remove('dynamic-product-loading');
          else {
            const showProduct = () => document.documentElement.classList.remove('dynamic-product-loading');
            firstImage.addEventListener('load', showProduct, { once: true });
            firstImage.addEventListener('error', showProduct, { once: true });
          }
        }        if (isDynamicProduct && !slides) document.documentElement.classList.remove('dynamic-product-loading');
        const videoPanel = $('.product-description > .bg-img');
        if (videoPanel) videoPanel.style.display = 'none';
        if (!document.body.hasAttribute('data-product-seo-title')) document.title = liveProduct.name + ' | Pixel House Sri Lanka';
      }
    } catch (error) {
      if (isDynamicProduct) {
        const pageContent = $('.page-content-wrapper');
        const notFound = /not found/i.test(error.message || '');
        if (pageContent) pageContent.innerHTML = '<div class="container py-5"><div class="catalog-empty-state"><h5>' +
          (notFound ? 'Product unavailable' : 'Product could not be loaded') +
          '</h5><p>' + (notFound ? 'This product may have been removed or is not currently available.' : 'Please check your connection and try again.') +
          '</p><a class="btn btn-primary" href="/products">Browse products</a></div></div>';
        document.documentElement.classList.remove('dynamic-product-loading');
        return;
      }
    }

    // The main "Add to Cart" button on product detail pages is inside <form class="cart-form">
    const cartForm = $('.cart-form');
    if (cartForm) {
      // Fetch product to show stock status and disable add if out of stock
      try {
        const prod = liveProduct || (await get('/products/' + encodeURIComponent(slug))).product;
        const salesVolume = $('.sales-volume');
        if (salesVolume) updateStockProgress(salesVolume, prod);
        const orderWhatsApp = $('.btn-whatsapp');
        if (orderWhatsApp) orderWhatsApp.href = 'https://wa.me/94777466675?text=' + encodeURIComponent('I would like to order ' + prod.name + ' (' + money(prod.price) + '). ' + location.origin + productUrlFor(prod));
        if (prod.stock != null && prod.stock <= 0) {
          // Show "Out of Stock" and disable the button
          const btn = cartForm.querySelector('button[type="submit"]');
          if (btn) { btn.textContent = 'Out of Stock'; btn.classList.add('disabled'); btn.style.opacity = '.5'; btn.style.pointerEvents = 'none'; }
          const stockInfo = document.createElement('p');
          stockInfo.style.cssText = 'color:#ef4444;font-size:13px;font-weight:600;margin-bottom:8px';
          stockInfo.innerHTML = '<i class="ti ti-alert-circle"></i> Out of Stock — Available soon';
          cartForm.querySelector('.order-plus-minus').insertAdjacentElement('afterend', stockInfo);
          const whatsApp = $('.btn-whatsapp');
          if (whatsApp) {
            whatsApp.innerHTML = '<i class="ti ti-brand-whatsapp"></i> Ask when back in stock';
            whatsApp.setAttribute('aria-label', 'Ask PixelHouse when this product is back in stock');
          }
        }
      } catch (_) {}

      cartForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const qtyInput = $('.cart-quantity-input', cartForm);
        const quantity = qtyInput ? Math.max(1, parseInt(qtyInput.value) || 1) : 1;
        try {
          const { product } = await get('/products/' + encodeURIComponent(slug));
          const result = await post('/cart', { product_id: product.id, quantity });
          queueEcommerceForNextPage('add_to_cart', ga4SingleItemPayload(result.product || product, quantity));
          location.href = routeHref('cart.html');
        } catch (err) { alert(err.message); }
      });
      return;
    }

    // Fallback: older templates that use an <a> tag for add-to-cart.
    // IMPORTANT: only match buttons INSIDE a product detail wrapper, not footer nav links.
    const buyBtn = $('.product-description .add-to-cart-btn, .product-description .btn-danger.btn-lg, .product-detail-wrapper .add-to-cart-btn');
    if (!buyBtn) return;
    buyBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      try {
        const { product } = await get('/products/' + slug);
        const result = await post('/cart', { product_id: product.id });
        queueEcommerceForNextPage('add_to_cart', ga4SingleItemPayload(result.product || product));
        location.href = routeHref('cart.html');
      } catch (err) { alert(err.message); }
    });
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }

  function pictureAttributes(source, sizes) {
    return globalThis.PixelHouseProductImages?.attributes?.(source, sizes) || 'src="' + escapeHtml(source) + '"';
  }

  const monthlyAnchor = '2026-11-08T00:00:00Z';
  function homeProductCard(product, variant) {
    if (variant === 'featured_gear') {
      const stock = Math.max(0, Number(product.stock) || 0);
      const percent = Math.min(100, stock);
      return '<div class="card flash-sale-card"><div class="card-body"><a href="' + escapeHtml(productUrlFor(product)) + '">' +
        '<img ' + pictureAttributes(product.image || 'img/product/1.webp') + ' alt="' + escapeHtml(product.name) + '" loading="lazy" decoding="async">' +
        '<span class="product-title">' + escapeHtml(product.name) + '</span><p class="sale-price">' + money(product.price) + '</p>' +
        '<div class="progress"><div class="progress-bar bg-warning" role="progressbar" style="width:' + percent + '%" aria-valuenow="' + percent +
        '" aria-valuemin="0" aria-valuemax="100" aria-label="Product availability" aria-valuetext="' + (stock > 0 ? 'In stock' : 'Out of stock') + '"></div></div></a></div></div>';
    }
    if (variant === 'weekly_best_sellers' || variant === 'featured_products') {
      const featured = variant === 'featured_products';
      const url = productUrlFor(product);
      const image = '<div class="product-thumbnail-side"><a class="product-thumbnail d-block" href="' + url + '"><img ' + pictureAttributes(product.image || 'img/product/1.webp', featured ? undefined : '80px') + ' alt="' + escapeHtml(product.name) + '" loading="lazy" decoding="async"></a></div>';
      const description = '<div class="product-description"><a class="product-title d-block" href="' + url + '">' + escapeHtml(product.name) + '</a><p class="sale-price">' + money(product.price) + '</p></div>';
      return '<div class="' + (featured ? 'col-4' : 'col-12') + '"><div class="card ' + (featured ? 'featured-product-card' : 'horizontal-product-card') + '"><div class="' + (featured ? 'card-body' : 'd-flex align-items-center') + '">' + (featured ? '<span class="badge badge-warning custom-badge"><i class="ti ti-star-filled"></i></span>' : '') + image + description + '</div></div></div>';
    }
    let markup = productCardHTML(product).replace(' catalog-product-card', '');
    const badge = String(product.badge || '').toLowerCase();
    markup = markup.replace('badge rounded-pill badge-warning', 'badge rounded-pill ' + (badge === 'new' ? 'badge-success' : /^-\d+%$/.test(badge) ? 'badge-danger' : 'badge-warning'));
    if (Number(product.flash_sale) === 1) {
      const countdown = '<ul class="offer-countdown-timer d-flex align-items-center shadow-sm" data-monthly-countdown="' + monthlyAnchor + '" title="Monthly refresh — renews automatically">' +
        '<li><span class="days">0</span>d</li><li><span class="hours">0</span>h</li><li><span class="minutes">0</span>m</li><li><span class="seconds">0</span>s</li></ul>';
      markup = markup.replace('</a>', countdown + '</a>');
    }
    return markup;
  }

  let homeSectionsLoading = false;
  const homeSectionSignatures = new Map();
  async function wireHomepageSections() {
    if (!isHomepage || homeSectionsLoading) return;
    homeSectionsLoading = true;
    try {
      const { sections, configured_sections: configured = [] } = await get('/homepage-sections');
      Object.entries(sections || {}).forEach(([key, products]) => {
        const target = $('[data-home-products="' + key + '"]');
        if (!target || !Array.isArray(products) || (!products.length && !configured.includes(key))) return;
        const signature = JSON.stringify(products.map(p => [p.id, p.slug, p.name, p.price, p.old_price, p.image, p.stock, p.rating, p.rating_count, p.badge, p.flash_sale]));
        if (homeSectionSignatures.get(key) === signature) return;
        const markup = products.length ? products.map(product => homeProductCard(product, key)).join('')
          : '<div class="col-12"><p class="text-muted py-3 mb-0" role="status">No products available in this section right now.</p></div>';
        const carousel = key === 'featured_gear' && window.jQuery && window.jQuery(target).data('owl.carousel');
        if (carousel) {
          const current = carousel.relative(carousel.current()) || 0;
          window.jQuery(target).trigger('replace.owl.carousel', [markup]).trigger('refresh.owl.carousel').trigger('to.owl.carousel', [Math.min(current, Math.max(0, products.length - 1)), 0]);
        } else target.innerHTML = markup;
        bindProductButtons(target);
        homeSectionSignatures.set(key, signature);
      });
      if (window.PixelHouseMonthlyCycle) window.PixelHouseMonthlyCycle.start(document);
    } catch (_) { /* Retain the last successful display during an outage. */ }
    finally { homeSectionsLoading = false; }
  }

  function startHomepageSectionSync() {
    if (!isHomepage) return;
    const refresh = () => { if (document.visibilityState !== 'hidden') wireHomepageSections(); };
    refresh();
    setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
  }

  function reviewDetails(review) {
    const name = String(review.username || review.author || '').trim() || 'Customer';
    const words = name.match(/[\p{L}\p{N}]+/gu) || ['Customer'];
    const initials = (words.length > 1
      ? Array.from(words[0])[0] + Array.from(words[words.length - 1])[0]
      : Array.from(words[0]).slice(0, 2).join('')).toUpperCase();
    const rating = Math.max(1, Math.min(5, Math.round(Number(review.rating) || 5)));
    let timestamp = String(review.created_at || '').trim().replace(' ', 'T')
      .replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00');
    if (/^\d{4}-\d{2}-\d{2}$/.test(timestamp)) timestamp += 'T00:00:00Z';
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(timestamp)) timestamp += 'Z';
    const date = new Date(timestamp);
    const validDate = !Number.isNaN(date.getTime());
    return {
      name, initials, rating,
      comment: String(review.comment || review.text || '').trim() || 'Rated this product.',
      date: validDate ? new Intl.DateTimeFormat('en-GB', {
        day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Colombo',
      }).format(date) : '',
      dateTime: validDate ? date.toISOString() : '',
    };
  }

  function reviewAuthorHTML(details) {
    return '<strong class="review-author">' + escapeHtml(details.name) + '</strong>' +
      (details.date ? '<time class="review-date" datetime="' + details.dateTime + '">' + escapeHtml(details.date) + '</time>' : '');
  }

  function productReviewHTML(review) {
    const details = reviewDetails(review);
    return '<li class="single-user-review d-flex"><div class="user-thumbnail"><span class="review-avatar" aria-hidden="true">' +
      escapeHtml(details.initials) + '</span></div><div class="rating-comment"><div class="review-author-row">' +
      reviewAuthorHTML(details) + '</div><div class="rating" role="img" aria-label="' + details.rating + ' out of 5 stars">' +
      '<i class="ti ti-star-filled" aria-hidden="true"></i>'.repeat(details.rating) +
      '</div><p class="comment review-comment mb-0">' + escapeHtml(details.comment) + '</p></div></li>';
  }

  function footerReviewHTML(review) {
    const details = reviewDetails(review);
    const product = review.product_slug
      ? '<a class="review-product" href="' + escapeHtml(review.product_url_path || routeHref('single-product.html?product=' + encodeURIComponent(review.product_slug))) + '">' + escapeHtml(review.product_name) + '</a>'
      : '<span class="review-product">' + escapeHtml(review.product_name || '') + '</span>';
    return '<article class="site-footer-review"><div class="review-identity"><span class="review-avatar" aria-hidden="true">' +
      escapeHtml(details.initials) + '</span><div class="review-author-row">' + reviewAuthorHTML(details) +
      '</div></div><div class="site-footer-stars" role="img" aria-label="' + details.rating + ' out of 5 stars">' +
      '★'.repeat(details.rating) + '☆'.repeat(5 - details.rating) + '</div><p class="review-comment">' +
      escapeHtml(details.comment) + '</p>' + product + '</article>';
  }

  function ensureStoreFooter() {
    if (page === 'admin' || page === 'admin.html' || $('.site-footer') || !$('#footerNav')) return;
    const footer = document.createElement('footer');
    footer.className = 'site-footer' + ((page === 'home.html' || page === 'index.html') ? ' site-footer-home' : '');
    footer.innerHTML = '<div class="container"><div class="site-footer-benefits" aria-label="Store services">' +
      '<div><i class="ti ti-truck-delivery" aria-hidden="true"></i><span>Quick delivery</span></div>' +
      '<div><i class="ti ti-headset" aria-hidden="true"></i><span>24/7 support</span></div>' +
      '<div><img class="site-footer-benefit-image" src="img/core-img/genuine-product.png" alt="" width="24" height="24" loading="lazy" decoding="async"><span>Genuine products</span></div></div>' +
      '<section class="site-footer-reviews" aria-labelledby="footerReviewsTitle"><h2 id="footerReviewsTitle">Customer reviews</h2>' + ((page === 'home.html' || page === 'index.html') ? '<div class="site-footer-manual-reviews" aria-label="Customer reviews">' +
      '<article class="site-footer-manual-review-card" aria-live="polite">' +
        '<div class="review-identity"><span class="review-avatar" data-review-avatar aria-hidden="true"></span><div class="site-footer-manual-review-author review-author-row"><strong data-manual-review-author></strong><time class="review-date" data-review-date></time></div></div>' +
        '<div class="site-footer-stars" data-review-stars role="img" aria-label="5 out of 5 stars">★★★★★</div>' +
        '<p class="review-comment" data-manual-review-text></p>' +
        '<span class="review-source" data-review-source></span><a class="review-product" data-review-product hidden></a>' +
      '</article>' +
      '<div class="site-footer-manual-review-controls" aria-label="Review navigation">' +
        '<button type="button" data-manual-review-prev aria-label="Previous review">‹</button>' +
        '<span data-manual-review-position aria-live="polite">1 / 3</span>' +
        '<button type="button" data-manual-review-next aria-label="Next review">›</button>' +
      '</div></div><div class="site-footer-desktop-reviews"><div class="site-footer-desktop-review-list"></div><button class="btn btn-sm btn-outline-light review-load-more" type="button" data-desktop-review-more hidden>Show more reviews</button></div>' : '<div class="site-footer-review-list" data-customer-reviews><p class="site-footer-muted">Loading customer reviews…</p></div><button class="btn btn-sm btn-outline-light review-load-more" type="button" data-review-more hidden>Show more reviews</button>') + '</section>' +
      '<div class="site-footer-main"><section class="site-footer-about"><img class="site-footer-logo" ' + pictureAttributes('img/core-img/pixelhouse-footer-logo.jpg', '150px') + ' alt="PixelHouse — GoPro cameras, accessories and camera rental" width="150" height="62" loading="lazy" decoding="async"><p>PixelHouse Sri Lanka brings together GoPro, DJI, and Insta360 cameras, accessories, rentals, and camera trade for creators and adventurers. Find genuine gear, explore reliable everyday essentials, and get friendly guidance from a local team that understands every shot and journey.</p><div class="site-footer-social" aria-label="Social media">' +
      '<a href="http://facebook.com/pixelhouse.lk" target="_blank" rel="noopener noreferrer" aria-label="Facebook"><i class="ti ti-brand-facebook"></i></a>' +
      '<a href="https://www.instagram.com/pixelhouse.lk" target="_blank" rel="noopener noreferrer" aria-label="Instagram"><i class="ti ti-brand-instagram"></i></a>' +
      '<a href="https://wa.me/94777466675" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp"><i class="ti ti-brand-whatsapp"></i></a>' +
      '<a href="https://www.tiktok.com/@pixelhouse.store?_r=1&_t=ZS-99zFSeQAKj2" target="_blank" rel="noopener noreferrer" aria-label="TikTok"><i class="ti ti-brand-tiktok"></i></a></div></section>' +
      '<nav class="site-footer-links" aria-label="Customer policies"><h2>Customer care</h2><a href="/promotions">Promotions</a><a href="privacy-policy.html">Privacy policy</a><a href="terms.html">Terms and conditions</a><a href="return-policy.html">Exchange and return policy</a><a href="shipping-policy.html">Shipping policy</a></nav>' +
      '<section class="site-footer-contact"><h2>Contact</h2><a href="tel:+94777466675" aria-label="Call 0777 4666 75"><i class="ti ti-phone" aria-hidden="true"></i><span>0777 4666 75</span></a><a href="mailto:contact@pixelhouse.lk" aria-label="Email contact@pixelhouse.lk"><i class="ti ti-mail" aria-hidden="true"></i><span>contact@pixelhouse.lk</span></a></section></div>' +
      '<div class="site-footer-copyright">© ' + new Date().getFullYear() + ' PixelHouse. All rights reserved.</div></div>';
    $('#footerNav').before(footer);
    if (page === 'home.html' || page === 'index.html') {
      let reviews = [
        { author: 'Ruma Ruma', text: 'Bought my first camera from them. Excellent camera, thanks a lot.' },
        { author: 'Wimaladasa', text: 'Best online store. I bought a headstrap mount from them. Superb quality.' },
        { author: 'Sahan', text: 'I bought a chest strap mount from them. Top product. Thank you, brother. 100% recommended.' },
      ];
      const card = $('.site-footer-manual-review-card', footer);
      const quote = $('[data-manual-review-text]', footer);
      const author = $('[data-manual-review-author]', footer);
      const position = $('[data-manual-review-position]', footer);
      const avatar = $('[data-review-avatar]', footer);
      const date = $('[data-review-date]', footer);
      const stars = $('[data-review-stars]', footer);
      const source = $('[data-review-source]', footer);
      const product = $('[data-review-product]', footer);
      const previous = $('[data-manual-review-prev]', footer);
      const next = $('[data-manual-review-next]', footer);
      const desktopList = $('.site-footer-desktop-review-list', footer);
      const desktopMore = $('[data-desktop-review-more]', footer);
      let desktopFailed = false;
      let activeReview = 0;
      let pagination = { page: 0, pages: 0, total: reviews.length };
      let busy = false;
      let customerReviews = false;
      const updateControls = () => {
        previous.disabled = busy || activeReview === 0;
        next.disabled = busy || activeReview >= pagination.total - 1;
        if (desktopMore) { desktopMore.disabled = busy; desktopMore.hidden = !customerReviews || pagination.page >= pagination.pages; desktopMore.textContent = busy ? 'Loading reviews…' : desktopFailed ? 'Retry loading reviews' : 'Show more reviews'; }
      };
      const showReview = (direction) => {
        const review = reviews[activeReview];
        const details = reviewDetails(review);
        quote.textContent = '“' + details.comment + '”';
        author.textContent = details.name;
        avatar.textContent = details.initials;
        date.textContent = details.date;
        if (details.dateTime) date.setAttribute('datetime', details.dateTime);
        else date.removeAttribute('datetime');
        date.hidden = !details.date;
        stars.textContent = '★'.repeat(details.rating) + '☆'.repeat(5 - details.rating);
        stars.setAttribute('aria-label', details.rating + ' out of 5 stars');
        source.textContent = customerReviews ? 'Customer review' : 'Facebook review';
        product.hidden = !review.product_slug;
        if (review.product_slug) {
          product.textContent = review.product_name;
          product.href = review.product_url_path || routeHref('single-product.html?product=' + encodeURIComponent(review.product_slug));
        }
        position.textContent = (activeReview + 1) + ' / ' + pagination.total;
        card.classList.remove('review-enter-left', 'review-enter-right');
        void card.offsetWidth;
        card.classList.add(direction < 0 ? 'review-enter-left' : 'review-enter-right');
        if (desktopList) desktopList.innerHTML = reviews.map(review => footerReviewHTML(review).replace('</article>', '<span class="review-source">' + (customerReviews ? 'Customer review' : 'Facebook review') + '</span></article>')).join('');
        updateControls();
      };
      const loadReviews = async (pageNumber, reset, advance = true) => {
        if (busy) return;
        desktopFailed = false;
        busy = true;
        updateControls();
        try {
          const data = await get('/reviews/recent?page=' + pageNumber);
          if (Array.isArray(data.reviews) && data.reviews.length) {
            reviews = reset ? data.reviews : reviews.concat(data.reviews);
            pagination = data.pagination || { page: pageNumber, pages: 1, total: reviews.length };
            customerReviews = true;
            activeReview = reset ? 0 : advance ? activeReview + 1 : activeReview;
            showReview(1);
          }
        } catch (_) {
          if (!reset) { position.textContent = 'Could not load more. Try again.'; desktopFailed = true; }
        } finally {
          busy = false;
          updateControls();
        }
      };
      previous.addEventListener('click', () => {
        if (busy || activeReview === 0) return;
        activeReview -= 1;
        showReview(-1);
      });
      next.addEventListener('click', () => {
        if (busy) return;
        if (activeReview < reviews.length - 1) {
          activeReview += 1;
          showReview(1);
        } else if (customerReviews && pagination.page < pagination.pages) {
          loadReviews(pagination.page + 1, false);
        }
      });
      if (desktopMore) desktopMore.addEventListener('click', () => {
        if (!busy && pagination.page < pagination.pages) loadReviews(pagination.page + 1, false, false);
      });
      showReview(1);
      loadReviews(1, true);
      document.addEventListener('pixelhouse:review-published', () => loadReviews(1, true));
      document.addEventListener('pixelhouse:reviews-refreshed', () => loadReviews(1, true));
      return;
    }
    const list = $('[data-customer-reviews]', footer);
    const more = $('[data-review-more]', footer);
    let currentPage = 0;
    let loading = false;
    const loadReviews = async (reset) => {
      if (loading) return;
      loading = true;
      more.disabled = true;
      let failed = false;
      try {
        const data = await get('/reviews/recent?page=' + (reset ? 1 : currentPage + 1));
        const reviews = Array.isArray(data.reviews) ? data.reviews : [];
        const markup = reviews.map(footerReviewHTML).join('');
        if (reset) list.innerHTML = markup || '<p class="site-footer-muted">No customer reviews have been published yet.</p>';
        else list.insertAdjacentHTML('beforeend', markup);
        const pagination = data.pagination || { page: 1, pages: 1 };
        currentPage = pagination.page;
        more.hidden = pagination.page >= pagination.pages;
      } catch (_) {
        failed = true;
        if (reset) list.innerHTML = '<p class="site-footer-muted">Customer reviews are temporarily unavailable.</p>';
        more.hidden = false;
      } finally {
        loading = false;
        more.disabled = false;
        more.textContent = failed ? 'Try again' : 'Show more reviews';
      }
    };
    more.addEventListener('click', () => loadReviews(currentPage === 0));
    document.addEventListener('pixelhouse:review-published', () => loadReviews(true));
    loadReviews(true);
  }

  async function wireProductReviews() {
    const slug = globalThis.PixelHouseRoutes?.data?.productSlug || document.body?.dataset?.productSlug || new URLSearchParams(location.search).get('product') || page.replace('.html', '');
    const form = $('.ratings-submit-form form');
    const list = $('.rating-review-content ul');
    if (!slug || !list) return;

    const renderReviews = async () => {
      const { product, reviews } = await get('/products/' + slug);
      list.innerHTML = reviews.map(productReviewHTML).join('');
      const reviewSection = $('.rating-and-review-wrapper');
      if (reviewSection) reviewSection.hidden = reviews.length === 0;

      const summary = $('#productRatingSummary') || $('.product-ratings');
      if (summary) {
        const count = reviews.length;
        summary.hidden = count === 0;
        if (count) {
          const average = Number(product.rating || (reviews.reduce((sum, review) => sum + Number(review.rating), 0) / count));
          summary.innerHTML = '<div class="container d-flex align-items-center justify-content-between rtl-flex-d-row-r">' +
            '<div class="ratings">' + '<i class="ti ti-star-filled"></i>'.repeat(Math.round(average)) +
            '<span class="ps-1">' + count + ' customer review' + (count === 1 ? '' : 's') + '</span></div>' +
            '<div class="total-result-of-ratings"><span>' + average.toFixed(1) + '</span><span>Customer rating</span></div></div>';
        } else {
          summary.innerHTML = '';
        }
      }
    };

    try { await renderReviews(); } catch (_) {
      list.innerHTML = '<li class="single-user-review">Customer reviews are temporarily unavailable. Please refresh to try again.</li>';
    }
    if (!form) return;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!requireLogin()) return;
      const selectedRating = $('input[name="star"]:checked', form);
      const rating = selectedRating ? Number(selectedRating.id.replace('star', '')) : 0;
      const comment = $('textarea[name="comment"]', form).value.trim();
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        alertBox(form, 'Please select a rating.', 'danger');
        return;
      }
      try {
        await post('/products/' + slug + '/reviews', { rating, comment });
        form.reset();
        await renderReviews();
        document.dispatchEvent(new CustomEvent('pixelhouse:review-published'));
        try { localStorage.setItem('pixelhouse:reviews-updated', String(Date.now())); } catch (_) {}
        alertBox(form, 'Your review is now live.', 'success');
      } catch (error) { alertBox(form, error.message, 'danger'); }
    });
  }

  /* ---------- live product search with suggestions ---------- */
  function initSearch() {
    const forms = $$('.search-form form');
    if (!forms.length) return;

    // Suggestion box styles (injected once)
    const style = document.createElement('style');
    style.textContent = `
      .search-suggestions{position:fixed;background:#fff;border-radius:12px;
        box-shadow:0 10px 30px rgba(0,0,0,.28);z-index:2000;max-height:320px;overflow-y:auto;display:none}
      .search-suggestions a{display:flex;align-items:center;gap:10px;padding:10px 14px;color:#1f0755;text-decoration:none;border-bottom:1px solid #f0eefc}
      .search-suggestions a:last-child{border-bottom:none}
      .search-suggestions a:hover,.search-suggestions a.active{background:#f4f3ff}
      .search-suggestions img{width:38px;height:38px;object-fit:contain;border-radius:6px;background:#faf9ff}
      .search-suggestions .ss-name{flex:1;font-size:13px;font-weight:600}
      .search-suggestions .ss-price{font-size:12px;color:#625AFA;font-weight:700;white-space:nowrap}
      .search-suggestions .ss-empty{padding:12px 14px;font-size:13px;color:#888}
      .search-form form{position:relative}
    `;
    document.head.appendChild(style);

    let products = null; // lazy-loaded once
    async function loadProducts() {
      if (products) return products;
      try {
        const { products: list } = await get('/products');
        products = list;
      } catch (_) { products = []; }
      return products;
    }

    forms.forEach((form) => {
      const input = $('input[type="search"]', form);
      if (!input) return;
      form.setAttribute('autocomplete', 'off');

      // Attach the dropdown to <body> with position:fixed so NOTHING can cover it
      // (sliders and category cards create their own stacking layers — a dropdown
      // inside the search bar would be capped by the search bar's z-index)
      const box = document.createElement('div');
      box.className = 'search-suggestions';
      document.body.appendChild(box);

      function placeBox() {
        const r = input.getBoundingClientRect();
        box.style.top = (r.bottom + 4) + 'px';
        box.style.left = r.left + 'px';
        box.style.width = r.width + 'px';
      }
      window.addEventListener('scroll', placeBox, { passive: true });
      window.addEventListener('resize', placeBox);

      function hide() { box.style.display = 'none'; }
      function show(matches) {
        if (!matches.length) {
          box.innerHTML = '<div class="ss-empty">No products found. Try "stick", "case", "kit"...</div>';
        } else {
          box.innerHTML = matches.map((p) =>
            `<a href="${escapeHtml(productUrlFor(p))}" data-slug="${escapeHtml(p.slug)}">` +
              `<img ${pictureAttributes(p.image, '48px')} alt="${escapeHtml(p.name)}">` +
              `<span class="ss-name">${escapeHtml(p.name)}</span>` +
              `<span class="ss-price">${money(p.price)}</span>` +
            '</a>'
          ).join('');
        }
        placeBox();
        box.style.display = 'block';
      }

      input.addEventListener('input', async () => {
        const q = input.value.trim().toLowerCase();
        if (q.length < 2) { hide(); return; }
        const list = await loadProducts();
        const words = q.split(/\s+/).filter(Boolean);
        const matches = list.filter((p) =>
          words.every((w) => p.name.toLowerCase().includes(w))
        ).slice(0, 6);
        show(matches);
      });

      // Submit (Enter or search icon) → go to the best matching product page
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const q = input.value.trim().toLowerCase();
        if (!q) return;
        const list = await loadProducts();
        const words = q.split(/\s+/).filter(Boolean);
        const match = list.find((p) => words.every((w) => p.name.toLowerCase().includes(w)))
                   || list.find((p) => words.some((w) => p.name.toLowerCase().includes(w)));
        if (match) location.href = routeHref(productUrlFor(match));
        else { input.value = ''; input.placeholder = 'No product found — try again'; }
      });

      input.addEventListener('blur', () => setTimeout(hide, 200));
      input.addEventListener('focus', () => { if (box.innerHTML) { placeBox(); box.style.display = 'block'; } });
    });
  }

  async function wirePromotions() {
    const grid = document.getElementById('promotionsGrid');
    const shopping = isHomepage || !!grid || !!globalThis.PixelHouseRoutes?.data?.productSlug || ['products.html','catagory.html','gpproducts2.html','actioncamera.html','osmocat.html','360accesories.html','rental-services.html'].includes(page);
    if (!shopping) return;
    let dialog = null;
    async function refresh() {
      if (document.hidden) return;
      try {
        const data = await get('/promotions');
        const promotions = data.promotions || [];
        if (grid) {
          grid.innerHTML = promotions.length ? promotions.map(p => productCardHTML({ ...p, id: p.product_id })).join('') : '<p class="col-12">No promotions are available right now. <a href="/products">Browse products</a>.</p>';
          bindProductButtons(grid);
        }
        const christmas = data.christmas_offer;
        const productOffer = promotions.find(p => Number(p.show_popup) && p.url_path);
        const promotionId = christmas?.id || String(productOffer?.id || '');
        if (dialog?.dataset.promotionId !== promotionId && dialog) {
          dialog.close();
          dialog.remove();
          dialog = null;
        }
        if (!promotionId || dialog || typeof HTMLDialogElement === 'undefined') return;
        const key = christmas ? 'pixelhouse-promotion-' + christmas.id : 'pixelhouse-promotion-session';
        try { if (sessionStorage.getItem(key) === 'shown') return; } catch (_) { if (globalThis.pixelhousePromotionShown === key) return; }
        dialog = document.createElement('dialog');
        dialog.className = 'pixelhouse-promotion';
        dialog.dataset.promotionId = promotionId;
        dialog.setAttribute('aria-labelledby', 'promotionPopupTitle');
        if (christmas) {
          dialog.innerHTML = '<button type="button" class="promotion-close" aria-label="Close promotion">×</button><p class="promotion-eyebrow">PixelHouse Christmas offer</p><img src="/img/bg-img/christmas-offer-2026.webp" alt="" width="160" height="160"><h2 id="promotionPopupTitle">5% off + free delivery</h2><p>On every available product. Standard and express delivery are free where available.</p><p class="small">Through December 26, Sri Lanka time.</p><a class="btn btn-primary w-100" href="/products">Shop now</a>';
        } else {
          const included = String(productOffer.description || '').split('Included items:')[1]?.split('\n\n')[0].split('\n').map(x => x.replace(/^[•\s]+/, '').trim()).filter(Boolean) || [];
          dialog.innerHTML = '<button type="button" class="promotion-close" aria-label="Close promotion">×</button><p class="promotion-eyebrow">Current promotion</p><a href="' + escapeHtml(productOffer.url_path) + '"><img ' + pictureAttributes(productOffer.image, '140px') + ' alt="' + escapeHtml(productOffer.name) + '" width="140" height="140"></a><h2 id="promotionPopupTitle">' + escapeHtml(productOffer.name) + '</h2><p class="promotion-price">' + money(productOffer.price) + '</p>' + (included.length ? '<p class="promotion-included">Included items</p><ul>' + included.map(x => '<li>' + escapeHtml(x) + '</li>').join('') + '</ul>' : '') + '<a class="btn btn-primary w-100" href="' + escapeHtml(productOffer.url_path) + '">View offer</a><a class="promotion-all" href="/promotions">See all promotions</a>';
        }
        document.body.append(dialog);
        if (!grid) { const check = setInterval(() => { if (dialog.open) refresh(); }, 30000);dialog.addEventListener('close', () => clearInterval(check), { once: true }); }
        dialog.querySelector('.promotion-close').addEventListener('click', () => dialog.close());
        dialog.addEventListener('click', e => { if (e.target === dialog) { const b = dialog.getBoundingClientRect();if(e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dialog.close(); } });
        const pendingDialog = dialog;
        if (christmas) {
          const expiry = setTimeout(() => pendingDialog.close(), Math.max(0, Date.parse(christmas.ends_at) - Date.now()));
          pendingDialog.addEventListener('close', () => clearTimeout(expiry), { once: true });
        }
        setTimeout(() => {
          if (dialog !== pendingDialog || !pendingDialog.isConnected) return;
          if (document.hidden || (christmas && Date.now() >= Date.parse(christmas.ends_at))) {
            pendingDialog.remove();
            dialog = null;
            return;
          }
          pendingDialog.showModal();
          globalThis.pixelhousePromotionShown = key;
          try { sessionStorage.setItem(key, 'shown'); } catch (_) {}
        }, 800);
      } catch (_) { if (grid && !grid.querySelector('.product-card')) grid.innerHTML = '<p class="col-12">Promotions could not be loaded. Please refresh or <a href="/products">browse products</a>.</p>'; }
    }
    await refresh();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    if (grid) setInterval(refresh, 30000);
  }

  /* ---------- boot ---------- */
  document.addEventListener('DOMContentLoaded', async () => {
    // Force-remove the preloader immediately — don't wait for window.onload
    // which only fires after ALL images/fonts load (can take a long time)
    var pl = document.getElementById('preloader');
    if (pl) pl.style.display = 'none';

    ensureStoreFooter();
    wirePromotions().catch(() => {});
    flushPendingEcommerce();
    initWhatsAppClickTracking();
    startHomepageRatingSync();

    // Start catalog and product requests immediately instead of waiting for
    // the session check, so newly added products can render sooner.
    wireCategoryCatalog().catch(() => {});
    wireProductDetail().catch(() => {});    startHomepageSectionSync();
    await loadSession();
    if (wiring[page]) await wiring[page]();
    hideRemovedCatalogCards();
    wireProductReviews();
    updateFlashSaleStockBars();
    bindProductButtons(document);
    initSearch();
  });
})();
