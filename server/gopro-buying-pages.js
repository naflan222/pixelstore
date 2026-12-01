'use strict';

const { productPath } = require('./product-urls');

const products = {
  'single-product': {
    heading: '50-in-1 GoPro Accessories Kit',
    title: '50-in-1 GoPro Accessories Kit Sri Lanka | PixelHouse',
    description: 'Shop the 50-in-1 GoPro accessories kit at PixelHouse Sri Lanka. Compare the listed mounts, straps and grips and check current price and availability.',
    summary: 'A starter kit for switching between handheld and mounted shots with a compatible action camera.',
    details: 'The listing shows a carry case, a selfie stick, a floating grip, mounting straps, a suction mount, a tripod adapter and anti-fog inserts. Use the kit for travel clips, hands-free viewpoints and different mounting positions.',
    question: 'Will this kit fit my GoPro?',
    answer: 'Check how your camera attaches. A camera with folding mounting fingers can connect to a compatible GoPro-style buckle or mount. If your camera requires a frame or a different connector, confirm the adapter with PixelHouse before ordering.',
  },
  wpdcase: {
    heading: 'Waterproof Diving Housing for GoPro',
    title: 'GoPro Waterproof Diving Housing Sri Lanka | PixelHouse',
    description: 'Shop a waterproof diving housing for GoPro at PixelHouse Sri Lanka. Check the current price and confirm the housing fits your exact HERO model.',
    summary: 'Choose the housing by your exact GoPro HERO model. Share the full model name with PixelHouse before ordering so we can confirm the supplied version.',
    details: 'The listing is for the diving housing. Compare the lens opening, button positions and latch with your camera. Ask for the package list and the supplier instructions for the supplied housing before planning a dive.',
    question: 'What should I confirm before taking it underwater?',
    answer: 'Check the supplier’s depth limit and seal-care instructions for the exact housing you receive. Confirm the latch and seal are intact and follow the supplier’s empty-case test instructions.',
  },
  '3mstick': {
    heading: '3 m (10 ft) Extendable Selfie Stick',
    title: '3 m (10 ft) Selfie Stick Sri Lanka | PixelHouse',
    description: 'Shop a 3 m (approximately 10 ft) extendable selfie stick at PixelHouse Sri Lanka. Check today’s price and confirm the mount for your GoPro or action camera.',
    summary: 'Extend the pole up to its listed 3 m reach (approximately 10 ft) for wider group shots and elevated travel footage.',
    details: 'Use a shorter extension for everyday handheld shots and extend it when you have room to frame a wider view.',
    question: 'Will it fit my camera, and how small does it pack?',
    answer: 'Send your camera model to PixelHouse to confirm the top connector, whether your setup needs an adapter, what comes in the box and the current batch’s folded length.',
  },
};

const categoryNotes = {
  'single-product': 'Compare mounts and grips for a starter setup.',
  wpdcase: 'Confirm the housing version for your exact HERO model.',
  '3mstick': 'Get extra reach for wide and elevated shots.',
};

function renderCategoryComparison(catalog, escapeHtml) {
  return Object.entries(products).map(([slug, copy]) => {
    const product = catalog.find(row => row.slug === slug);
    const href = productPath(product);
    if (!href) return '';
    return '<li class="list-group-item px-0">' +
      '<a class="fw-semibold" href="' + escapeHtml(href) + '">' + escapeHtml(copy.heading) + '</a>' +
      ' <span class="text-nowrap">' + escapeHtml(formatPrice(product.price)) + '</span>' +
      '<span class="d-block small">' + escapeHtml(categoryNotes[slug]) + '</span></li>';
  }).join('');
}

function formatPrice(price) {
  return 'Rs. ' + Number(price).toLocaleString('en-LK', { maximumFractionDigits: 2 });
}

function renderProductDetails(html, copy, product, escapeHtml) {
  const contact = '<a href="/contact">Contact PixelHouse</a>';
  return html
    .replace(/(<div class="p-title-price">\s*)<h5[^>]*>[\s\S]*?<\/h5>(\s*<p class="sale-price[^"]*">)[\s\S]*?<\/p>/i,
      (_, heading, price) => heading + '<h1 class="h5 mb-1" data-product-buying-title>' + escapeHtml(copy.heading) + '</h1>' +
        '<p class="small mb-2">' + escapeHtml(copy.summary) + '</p>' +
        price + escapeHtml(formatPrice(product.price)) + '</p>' +
        '<p class="small mb-0" data-product-buying-stock>' + (Number(product.stock) > 0 ? 'In stock' : 'Out of stock') + '</p>')
    .replace('<!-- Product Title & Meta Data-->',
      '<nav class="container small mb-2" aria-label="Breadcrumb"><ol class="breadcrumb mb-0">' +
      '<li class="breadcrumb-item"><a href="/">Home</a></li>' +
      '<li class="breadcrumb-item"><a href="/gopro-accessories">GoPro Accessories</a></li>' +
      '<li class="breadcrumb-item active" aria-current="page">' + escapeHtml(copy.heading) + '</li></ol></nav>')
    .replace(/(<div class="p-specification bg-white mb-3 py-3">\s*<div class="container">)[\s\S]*?(<\/div>\s*<\/div>\s*<!-- Product Video -->)/i,
      (_, start, end) => start + '<h2 class="h6">Product details</h2><p>' + escapeHtml(copy.details) +
        '</p><h2 class="h6">' + escapeHtml(copy.question) + '</h2><p>' + escapeHtml(copy.answer) +
        '</p><p class="small mb-0">' + contact +
        ' for compatibility help. See the <a href="/shipping-policy">shipping policy</a> and <a href="/return-policy">returns policy</a>.</p>' + end);
}

module.exports = { products, renderCategoryComparison, renderProductDetails };
