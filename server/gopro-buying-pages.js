'use strict';

const products = {
  'single-product': {
    title: '50-in-1 GoPro Accessories Kit Sri Lanka | PixelHouse',
    description: 'Shop the 50-in-1 GoPro accessories kit at PixelHouse Sri Lanka. Compare the listed mounts, straps and grips and check current price and availability.',
  },
  wpdcase: {
    title: 'GoPro Waterproof Diving Housing Sri Lanka | PixelHouse',
    description: 'Shop a waterproof diving housing for GoPro at PixelHouse Sri Lanka. Check the current price and confirm the housing fits your exact HERO model.',
  },
  '3mstick': {
    title: '3 m (10 ft) Selfie Stick Sri Lanka | PixelHouse',
    description: 'Shop a 3 m (approximately 10 ft) extendable selfie stick at PixelHouse Sri Lanka. Check today’s price and confirm the mount for your GoPro or action camera.',
  },
};

function renderCatalogPriceAndStock(html, product, escapeHtml) {
  const price = Number(product.price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const stock = Math.max(0, Number(product.stock));
  const percent = Math.min(100, stock);
  return html
    .replace('<body', '<body data-product-seo-title')
    .replace(/(<div class="p-title-price">[\s\S]*?<p class="sale-price[^"]*">)[\s\S]*?<\/p>/i,
      (_, start) => start + 'Rs. ' + escapeHtml(price) + '</p>')
    .replace(/(<div class="sales-volume text-end">)\s*<p[^>]*>[\s\S]*?<\/p>(\s*<div class="progress"[^>]*>)\s*<div class="progress-bar[^>]*><\/div>/i,
      (_, start, progress) => start + '<p class="mb-1 font-weight-bold" hidden></p>' + progress +
        '<div class="progress-bar bg-warning" role="progressbar" style="width: ' + percent + '%;" ' +
        'aria-valuenow="' + percent + '" aria-valuemin="0" aria-valuemax="100" aria-label="Product availability" aria-valuetext="' +
        (stock > 0 ? 'In stock' : 'Out of stock') + '"></div>');
}

module.exports = { products, renderCatalogPriceAndStock };
