'use strict';

const fs = require('fs');
const { responsiveImage } = require('./image-loading');
const path = require('path');
const { FILE_PATHS, ROUTE_FILES } = require('./storefront-urls');
const { cleanHref } = require('../js/storefront-routes');
const { productPath } = require('./product-urls');
const goproBuyingPages = require('./gopro-buying-pages');

const SITE_URL = 'https://pixelhouse.lk';
// December 26, 2026 at 8:00 a.m. in Sri Lanka.
const CHRISTMAS_SNOW_END = '2026-12-26T02:30:00Z';
const CHRISTMAS_SNOW_CUTOFF = Date.parse(CHRISTMAS_SNOW_END);
const GA4_MEASUREMENT_ID = 'G-JJWCEW1DGE';
const DEFAULT_IMAGE = `${SITE_URL}/img/icons/icon-512x512.png`;

const PAGE_META = {
  'promotions.html': { title: 'Promotions & Camera Bundles | PixelHouse Sri Lanka', description: 'Explore current PixelHouse promotions and camera bundles. View included items, prices, availability and ordering options.', heading: 'Promotions' },
  'home.html': {
    title: 'Cameras in Sri Lanka | GoPro, DJI & Insta360 | PixelHouse',
    description: 'Shop GoPro, DJI Osmo and Insta360 cameras in Sri Lanka at PixelHouse. Browse action cameras, prices and compatible accessories with nationwide delivery.',
    heading: 'Cameras and GoPro Accessories in Sri Lanka',
  },
  'products.html': {
    title: 'Cameras & Accessories in Sri Lanka | PixelHouse',
    description: 'Shop cameras, GoPro accessories, selfie sticks, mounts, batteries and camping essentials at PixelHouse Sri Lanka. Browse current prices and stock online.',
    heading: 'Cameras, Accessories and Camping Gear in Sri Lanka',
  },
  'catagory.html': {
    title: 'GoPro Accessories Sri Lanka | PixelHouse',
    description: 'Find GoPro accessories in Sri Lanka: selfie sticks, camera mounts, waterproof cases and charging gear. Check prices and availability at PixelHouse.',
    heading: 'GoPro Accessories in Sri Lanka',
  },
  'gpproducts2.html': {
    title: 'GoPro Mounts, Chargers & Accessories Sri Lanka | PixelHouse',
    description: 'Find more GoPro accessories in Sri Lanka, including chargers, mounts, selfie sticks, protective glass and anti-fog inserts. Shop at PixelHouse.',
    heading: 'GoPro Accessories in Sri Lanka',
  },
  'actioncamera.html': {
    title: 'GoPro & Action Cameras in Sri Lanka | PixelHouse',
    description: 'Compare GoPro and other action cameras online at PixelHouse Sri Lanka. View current prices, product details and availability before ordering.',
    heading: 'GoPro and Action Cameras in Sri Lanka',
  },
  'insta360-camera.html': {
    title: 'Insta360 Cameras in Sri Lanka | Pixel House',
    description: 'Explore Insta360 cameras and compatible gear available from Pixel House Sri Lanka.',
    heading: 'Insta360 Cameras',
  },
  'dji-osmo-camera.html': {
    title: 'DJI Osmo Cameras in Sri Lanka | Pixel House',
    description: 'Browse DJI Osmo action cameras and compatible accessories available from Pixel House Sri Lanka.',
    heading: 'DJI Osmo Cameras',
  },
  '360accesories.html': {
    title: 'Insta360 Accessories in Sri Lanka | Pixel House',
    description: 'Shop protective cases, mounts and accessories for Insta360 cameras from Pixel House Sri Lanka.',
    heading: 'Insta360 Accessories',
  },
  'osmocat.html': {
    title: 'DJI Osmo Action Accessories Sri Lanka | PixelHouse',
    description: 'Shop DJI Osmo Action accessories in Sri Lanka at PixelHouse. Browse lens covers and storage bags, with model compatibility, current prices and availability.',
    heading: 'DJI Osmo Action Accessories in Sri Lanka',
  },
  'rental-services.html': {
    title: 'GoPro Camera Rental in Dikwella | Pixel House',
    description: 'Rent GoPro Hero 9, 10, 11, 12 or 13 cameras from Pixel House in Dikwella. Daily rentals include essential equipment.',
    heading: 'GoPro Camera Rental in Dikwella',
  },
  'camera-trade.html': {
    title: 'Camera Trade Services | Pixel House Sri Lanka',
    description: 'Contact Pixel House about camera and action-camera trade services in Sri Lanka.',
    heading: 'Camera Trade Services',
  },
  'about-us.html': {
    title: 'About Pixel House | Camera Store in Dikwella',
    description: 'Learn about Pixel House, a Dikwella camera store offering action cameras, accessories, rentals and customer support across Sri Lanka.',
    heading: 'About Pixel House',
  },
  'contact.html': {
    title: 'Contact Pixel House Dikwella | WhatsApp Support',
    description: 'Contact Pixel House in Dikwella for product compatibility, camera orders, rentals, returns and warranty support.',
    heading: 'Contact Pixel House',
  },
  'support.html': {
    title: 'Pixel House Customer Support | Orders & Rentals',
    description: 'Get help with Pixel House product orders, camera rentals, returns, damaged items and account questions.',
    heading: 'Pixel House Customer Support',
  },
  'privacy-policy.html': {
    title: 'Privacy Policy | Pixel House Sri Lanka',
    description: 'Read how Pixel House collects, uses and protects customer information when you use pixelhouse.lk.',
    heading: 'Pixel House Privacy Policy',
  },
  'terms.html': {
    title: 'Terms & Conditions | Pixel House Sri Lanka',
    description: 'Read the terms that apply when using pixelhouse.lk or purchasing products and services from Pixel House.',
    heading: 'Pixel House Terms and Conditions',
  },
  'return-policy.html': {
    title: 'Return & Refund Policy | Pixel House Sri Lanka',
    description: 'Read the Pixel House return, replacement, cancellation and refund policy for purchases made through pixelhouse.lk.',
    heading: 'Pixel House Return and Refund Policy',
  },
};

// Curated search snippets for the two priority product pages. Other products
// continue using catalog descriptions and names from the database.
const FEATURED_PRODUCT_META = {
  'hero13.html': {
    title: 'GoPro HERO13 Black Camera in Sri Lanka | Pixel House',
    description: 'Explore the GoPro HERO13 Black at Pixel House Sri Lanka. Check the camera price, package contents, available accessories and ordering options.',
  },
  '3mstick.html': {
    title: '3M Selfie Stick in Sri Lanka | Price & Details | Pixel House',
    description: 'Explore the 3M extendable selfie stick at Pixel House Sri Lanka. Check its features, current price, camera mounting requirements and buying options.',
  },
};

const PRODUCT_PAGES = [
  '12in1kit.html', '19kit.html', '27mstick.html', '3mstick.html',
  '3slotcharger.html', '3waystick.html', 'antifog.html', 'btrychrger13.html',
  'cover.html', 'domeport.html', 'fhstick.html', 'gbattery.html', 'goggles.html',
  'gptemp.html', 'helmetstrap.html', 'hero13.html', 'lensfilter.html',
  'osmobag.html', 'osmocap.html', 'wpdcase.html', 'x4case1.html',
];

const INDEXABLE_PAGES = [
  'promotions.html',
  'home.html', 'products.html',
  'catagory.html', 'gpproducts2.html', 'actioncamera.html', 'insta360-camera.html',
  'dji-osmo-camera.html', '360accesories.html', 'osmocat.html',
  // camera-trade.html is intentionally NOT indexable: the page is still "Under
  // Maintenance", so Google reports it as a soft 404 while it stays in the
  // sitemap. It stays live for visitors (noindex,nofollow) — re-add it here
  // when the real trade-in page is built.
  'rental-services.html', 'about-us.html', 'contact.html',
  'support.html', 'privacy-policy.html', 'terms.html', 'return-policy.html',
  ...PRODUCT_PAGES,
];

// Static templates supply a fallback when no live GoPro page count is injected.
// The other two accessory categories retain their existing bounds.
// /products is different: its snapshot renders the clamped page, so it keeps
// the canonical-clamp behaviour from PR #106 instead of redirecting.
const CATEGORY_MAX_PAGE = {
  '/gopro-accessories': 2,
  '/insta360-accessories': 1,
  '/osmo-accessories': 1,
};

const INDEXABLE_SET = new Set(INDEXABLE_PAGES);

const IMAGE_ALT = {
  'img/core-img/logo-small.png': 'Pixel House',
  'img/core-img/camera-trade.webp': 'Camera gear and accessories',
  'img/core-img/rental-services.webp': 'GoPro camera rental services',
  'img/core-img/woman-clothes.png': 'Action cameras',
  'img/core-img/grocery.png': 'Insta360 cameras',
  'img/core-img/shampoo.png': 'DJI Osmo cameras',
  'img/core-img/rowboat.webp': 'GoPro accessories',
  'img/core-img/tv-table.png': 'Insta360 accessories',
  'img/core-img/beach.webp': 'DJI Osmo accessories',
  'img/product/1.webp': '50 in 1 GoPro accessories kit',
  'img/product/2.webp': '3 metre action-camera selfie stick',
  'img/product/3.png': 'Action-camera dome port',
  'img/product/4(2).png': 'Three-slot action-camera battery charger',
  'img/product/5(2).png': 'Three-way action-camera selfie stick',
  'img/product/11.png': 'GoPro helmet chin strap mount',
  'img/product/5.png': '2.7 metre GoPro selfie stick',
  'img/product/6.png': 'Adjustable three-way GoPro selfie stick',
  'img/product/9.png': 'Floating handle for GoPro cameras',
  'img/product/8.png': 'Waterproof diving case for GoPro cameras',
  'img/product/4.png': 'Underwater lens filter for GoPro cameras',
  'img/product/18.png': '50 in 1 action-camera accessories kit',
  'img/product/7.png': 'Three metre carbon-fibre selfie stick',
  'img/product/12.png': 'Tempered-glass protector for GoPro cameras',
  'img/product/17.png': 'GoPro helmet chin mount',
  'img/product/14.png': '19 in 1 GoPro accessories kit',
  'img/product/15.png': 'Silicone protective case for action cameras',
  'img/product/16.png': '12 in 1 GoPro accessories kit',
  'img/product/21.png': 'Action-camera goggles with mount',
  'img/product/20.png': 'Telesin replacement battery for GoPro cameras',
  'img/product/19.png': 'Protective case for Insta360 X4',
  'img/product/3mstick.png': 'Three metre carbon-fibre action-camera selfie stick',
  'img/product/3slot.png': 'Three-slot GoPro battery charger',
  'img/product/domeport.png': 'Dome port for action cameras',
  'img/product/gptemp.png': 'GoPro tempered-glass protector kit',
  'img/product/hero13.png': 'GoPro Hero 13 Black action camera',
  'img/product/osmocap.png': 'DJI Osmo Action lens cover',
  'img/product/osmobag.png': 'DJI Osmo Action storage bag',
  'img/product/22.png': 'Battery charger for GoPro Hero 13',
  'img/product/23.png': 'GoPro anti-fog inserts',
  'img/product/rent-gopro9.webp': 'GoPro Hero 9 rental camera',
  'img/product/rent-gopro10.webp': 'GoPro Hero 10 rental camera',
  'img/product/rent-gopro11.webp': 'GoPro Hero 11 rental camera',
  'img/product/rent-gopro12.webp': 'GoPro Hero 12 rental camera',
};

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function textOnly(value) {
  return String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function absoluteUrl(value) {
  if (!value) return DEFAULT_IMAGE;
  if (/^data:image\/(?:jpeg|png|webp|gif);base64,/i.test(String(value))) return DEFAULT_IMAGE;
  if (/^https?:\/\//i.test(value)) return value;
  return `${SITE_URL}/${String(value).replace(/^\//, '')}`;
}

function extractProduct(html) {
  const blockMatch = html.match(/<div\s+class=["'][^"']*p-title-price[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  if (!blockMatch) return null;

  const nameMatch = blockMatch[1].match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
  const priceMatch = blockMatch[1].match(/class=["'][^"']*sale-price[^"']*["'][^>]*>\s*Rs\.?\s*([\d,]+)/i);
  if (!nameMatch || !priceMatch) return null;

  const imageMatch = html.match(/single-product-slide[^>]*background-image:\s*url\(["']?([^"')]+)["']?\)/i);
  return {
    name: textOnly(nameMatch[1]),
    price: priceMatch[1].replace(/,/g, ''),
    image: absoluteUrl(imageMatch && imageMatch[1]),
  };
}

function canonicalFor(filename, override = null) {
  if (override) return override;
  return filename === 'home.html' ? `${SITE_URL}/` : `${SITE_URL}${FILE_PATHS[filename] || '/' + filename}`;
}

function metaFor(filename, html) {
  if (PAGE_META[filename]) return { ...PAGE_META[filename] };

  const product = extractProduct(html);
  if (product) {
    return {
      title: FEATURED_PRODUCT_META[filename]?.title || `${product.name} in Sri Lanka | Pixel House`,
      description: FEATURED_PRODUCT_META[filename]?.description ||
        `Buy ${product.name} from Pixel House Sri Lanka. View the current price, product details and compatible camera accessories.`,
      heading: product.name,
      product,
    };
  }

  const existingTitle = textOnly((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1]);
  return {
    title: existingTitle && existingTitle !== 'PixelHouse' ? existingTitle : 'Pixel House Sri Lanka',
    description: 'Explore cameras, action cameras, accessories and rental services from Pixel House Sri Lanka.',
    heading: existingTitle || 'Pixel House Sri Lanka',
  };
}

function buildSchema(meta, canonical, filename, catalogProduct = null) {
  const graph = [
    {
      '@type': 'ElectronicsStore',
      '@id': `${SITE_URL}/#store`,
      name: 'Pixel House',
      url: `${SITE_URL}/`,
      logo: DEFAULT_IMAGE,
      image: DEFAULT_IMAGE,
      telephone: '+94 77 746 6675',
      priceRange: 'LKR',
      address: {
        '@type': 'PostalAddress',
        addressLocality: 'Dikwella',
        addressRegion: 'Southern Province',
        addressCountry: 'LK',
      },
      areaServed: {
        '@type': 'Country',
        name: 'Sri Lanka',
      },
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      url: `${SITE_URL}/`,
      name: 'Pixel House',
      publisher: { '@id': `${SITE_URL}/#store` },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${SITE_URL}/products?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
  ];

  if (meta.product) {
    const offer = {
      '@type': 'Offer',
      url: canonical,
      priceCurrency: 'LKR',
      price: meta.product.price,
      itemCondition: 'https://schema.org/NewCondition',
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'LK',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 7,
        returnMethod: 'https://schema.org/ReturnByMail',
        merchantReturnLink: SITE_URL + '/return-policy',
        customerRemorseReturnFees: 'https://schema.org/ReturnFeesCustomerResponsibility',
        itemDefectReturnFees: 'https://schema.org/FreeReturn',
      },
    };
    if (catalogProduct) {
      offer.availability = Number(catalogProduct.stock) > 0 && String(catalogProduct.status || 'active') === 'active'
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock';
    }

    const productSchema = {
      '@type': 'Product',
      '@id': `${canonical}#product`,
      name: meta.product.name,
      image: [meta.product.image],
      description: meta.description,
      url: canonical,
      sku: (catalogProduct && catalogProduct.sku) || (catalogProduct && catalogProduct.slug) || path.basename(filename, '.html').toUpperCase(),
      offers: offer,
    };
    if (catalogProduct && catalogProduct.brand) productSchema.brand = { '@type': 'Brand', name: String(catalogProduct.brand) };
    if (catalogProduct && catalogProduct.mpn) productSchema.mpn = String(catalogProduct.mpn);
    if (catalogProduct && catalogProduct.gtin) productSchema.gtin = String(catalogProduct.gtin);
    graph.push(productSchema);
  }

  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph })
    .replace(/</g, '\\u003c');
}

function improveImages(html, fallbackAlt = '') {
  let seen = 0;
  return html.replace(/<img\b([^>]*)>/gi, (tag, attrs) => {
    seen += 1;
    const srcMatch = attrs.match(/\bsrc=["']([^"']+)["']/i);
    const src = srcMatch && srcMatch[1];
    let updated = tag;
    // Deliver the right source before the preload scanner can fetch the original.
    const responsive = src && responsiveImage(src);
    if (responsive) {
      updated = updated.replace(/\bsrc=["'][^"']*["']/i, 'src="' + escapeHtml(responsive.src) + '"');
      updated = updated.replace(/\s(?:srcset|sizes)=["'][^"']*["']/gi, '');
      updated = updated.replace(/>$/, ' srcset="' + escapeHtml(responsive.srcset) + '" sizes="' + responsive.sizes + '">');
    }

    if (src && IMAGE_ALT[src] && /\balt=["']\s*["']/i.test(updated)) {
      updated = updated.replace(/\balt=["']\s*["']/i, `alt="${escapeHtml(IMAGE_ALT[src])}"`);
    } else if (
      fallbackAlt &&
      src &&
      /^img\/(?:product|bg-img)\//i.test(src) &&
      /\balt=["']\s*["']/i.test(updated)
    ) {
      updated = updated.replace(
        /\balt=["']\s*["']/i,
        `alt="${escapeHtml(fallbackAlt)} product image"`
      );
    }

    const isPriorityImage = seen <= 3 || (src && /logo-small|icon-\d+x\d+/.test(src));
    if (isPriorityImage && !/\bloading=/i.test(updated)) {
      updated = updated.replace(/>$/, ' loading="eager">');
    }
    if (!isPriorityImage && !/\bloading=/i.test(updated)) {
      updated = updated.replace(/>$/, ' loading="lazy">');
    }
    if (!/\bdecoding=/i.test(updated)) {
      updated = updated.replace(/>$/, ' decoding="async">');
    }
    return updated;
  });
}

function enhanceHtml(html, filename, catalogProduct = null, canonicalOverride = null) {
  const meta = metaFor(filename, html);
  if (meta.product && catalogProduct) {
    meta.product = {
      name: String(catalogProduct.name || meta.product.name),
      price: String(catalogProduct.price ?? meta.product.price),
      image: absoluteUrl(catalogProduct.image || meta.product.image),
    };
    const catalogDescription = textOnly(catalogProduct.description);
    // Keep curated snippets even when the API catalog supplies a short/generic
    // description. The catalog still controls price, image, name and stock.
    if (catalogDescription && !FEATURED_PRODUCT_META[filename]) {
      meta.description = catalogDescription.length >= 80
        ? catalogDescription
        : `${catalogDescription.replace(/[.!?]?$/, '.')} Buy ${meta.product.name} from Pixel House Sri Lanka with delivery, product support and current availability.`;
    }
    meta.heading = meta.product.name;
    if (!FEATURED_PRODUCT_META[filename]) {
      meta.title = `${meta.product.name} in Sri Lanka | Pixel House`;
    }
  }
  const buyingCopy = catalogProduct && Object.hasOwn(goproBuyingPages.products, catalogProduct.slug)
    ? goproBuyingPages.products[catalogProduct.slug] : null;
  if (meta.product && buyingCopy) Object.assign(meta, buyingCopy);
  const canonical = canonicalFor(filename, canonicalOverride);
  if (filename === 'products.html' || filename === 'gpproducts2.html') {
    const page = Number(new URL(canonical).searchParams.get('page'));
    if (Number.isSafeInteger(page) && page > 1) {
      meta.heading += ` – Page ${page}`;
      if (filename === 'products.html') {
        meta.title = `Cameras & Accessories Sri Lanka, Page ${page} | PixelHouse`;
        meta.description = `Browse page ${page} of the PixelHouse Sri Lanka catalog. Compare prices and availability for cameras, accessories and camping gear.`;
      } else if (page > 2) {
        meta.title = `GoPro Accessories Sri Lanka, Page ${page} | PixelHouse`;
        meta.description = `Browse page ${page} of GoPro accessories at PixelHouse Sri Lanka. Check product details, current prices and availability.`;
      }
    }
  }
  const isIndexable = INDEXABLE_SET.has(filename) || Boolean(canonicalOverride && catalogProduct);
  const image = meta.product ? meta.product.image : DEFAULT_IMAGE;
  const robots = isIndexable
    ? 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1'
    : 'noindex,nofollow';

  let output = require('./promotion-view').renderBundle(html, catalogProduct).replace(/js\/product-images\.js\?v=[^"']+/g, 'js/product-images.js?v=20261115.5')
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`)
    .replace(/<meta\b[^>]*\bname=["']description["'][^>]*>\s*/gi, '')
    .replace(/<link\b[^>]*\brel=["']canonical["'][^>]*>\s*/gi, '')
    .replace(/<meta\b[^>]*(?:property|name)=["'](?:og:[^"']+|twitter:[^"']+|robots)["'][^>]*>\s*/gi, '')
    .replace(/<script\b[^>]*data-seo-managed=["']true["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');

  const seoTags = [
    `    <meta name="description" content="${escapeHtml(meta.description)}">`,
    `    <meta name="robots" content="${robots}">`,
    `    <link rel="canonical" href="${canonical}">`,
    `    <meta property="og:type" content="${meta.product ? 'product' : 'website'}">`,
    `    <meta property="og:site_name" content="Pixel House">`,
    `    <meta property="og:title" content="${escapeHtml(meta.title)}">`,
    `    <meta property="og:description" content="${escapeHtml(meta.description)}">`,
    `    <meta property="og:url" content="${canonical}">`,
    `    <meta property="og:image" content="${image}">`,
    '    <meta name="twitter:card" content="summary_large_image">',
    `    <meta name="twitter:title" content="${escapeHtml(meta.title)}">`,
    `    <meta name="twitter:description" content="${escapeHtml(meta.description)}">`,
    `    <meta name="twitter:image" content="${image}">`,
    `    <script type="application/ld+json" data-seo-managed="true">${buildSchema(meta, canonical, filename, catalogProduct)}</script>`,
    `    <script async src="https://www.googletagmanager.com/gtag/js?id=${GA4_MEASUREMENT_ID}"></script>`,
    `    <script data-ga4-managed="true">window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', '${GA4_MEASUREMENT_ID}');</script>`,
  ].join('\n');

  if (meta.product && buyingCopy) output = goproBuyingPages.renderCatalogPriceAndStock(output, catalogProduct, escapeHtml);

  output = output.replace(/style\.css\?v=[^"']+/g, 'style.css?v=20261123.1');
  output = output.replace(/js\/api-client\.js\?v=[^"']+/g, 'js/api-client.js?v=20261209.1');
  if (!output.includes('/css/promotions.css?')) output = output.replace(/<\/head>/i, '    <link rel="stylesheet" href="/css/promotions.css?v=20261209.1">\n</head>');
  output = output.replace(/<\/head>/i, `${seoTags}\n  </head>`);

  // Old template pages contained invented review counts and comments. Product
  // pages now start in an honest empty state and the client fills this area
  // only with reviews returned by the database.
  if (meta.product) {
    output = output.replace(
      /<!-- Ratings-->[\s\S]*?<!-- Flash Sale Panel-->/i,
      `<!-- Ratings-->
          <div class="product-ratings" id="productRatingSummary" hidden></div>
        </div>
        <!-- Flash Sale Panel-->`
    );
    output = output.replace(
      /(<div class="rating-review-content">\s*<ul[^>]*>)[\s\S]*?(<\/ul>)/i,
      '$1$2'
    );
    output = output.replace(
      /<div class="sales-end">[\s\S]*?<\/div>\s*<!-- Sales Volume-->/i,
      '<div class="sales-end"><p class="mb-1 font-weight-bold"><i class="ti ti-package me-1"></i>Live availability</p></div><!-- Sales Volume-->'
    );
  }

  if (!/<h1\b/i.test(output)) {
    output = output.replace(
      /<body([^>]*)>/i,
      `<body$1>\n    <h1 class="visually-hidden">${escapeHtml(meta.heading)}</h1>`
    );
  }

  return improveImages(output, meta.product ? meta.product.name : '');
}

function staticProductFilenameForSlug(rootDir, slug) {
  const safeSlug = String(slug || '');
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(safeSlug)) return null;
  const filename = `${safeSlug}.html`;
  if (!PRODUCT_PAGES.includes(filename)) return null;

  const filePath = path.join(rootDir, filename);
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return null;
  return filename;
}

// Render a useful first catalog page in the HTML response. The browser-side
// catalog script still hydrates search, filters, pagination and cart controls.
// This ensures crawlers (and customers without JavaScript) see real products.
function catalogPageHref(page, category, search) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (search) params.set('q', search);
  if (page > 1) params.set('page', String(page));
  const suffix = params.toString();
  return 'products.html' + (suffix ? '?' + suffix : '');
}

function renderCatalogSnapshot(html, catalogProducts, query, rootDir) {
  if (!Array.isArray(catalogProducts)) return { html, page: null };
  const products = catalogProducts.filter((product) =>
    product && typeof product.slug === 'string' && product.slug && product.name);
  const category = typeof query.category === 'string' ? query.category : '';
  const search = typeof query.q === 'string' ? query.q.trim() : '';
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = products.filter((product) =>
    (!category || product.category === category) &&
    words.every((word) => (String(product.name) + ' ' + String(product.description || '')).toLowerCase().includes(word)));

  const perPage = 12;
  const pageCount = Math.max(1, Math.ceil(matches.length / perPage));
  const requested = Number(query.page);
  const page = Number.isSafeInteger(requested) && requested > 0
    ? Math.min(requested, pageCount) : 1;
  const visible = matches.slice((page - 1) * perPage, page * perPage);

  const cards = visible.map((product) => {
    const staticFilename = staticProductFilenameForSlug(rootDir, product.slug);
    const href = escapeHtml(staticFilename || ('single-product.html?product=' + encodeURIComponent(product.slug)));
    const name = escapeHtml(product.name);
    const image = String(product.image || '');
    // Never inline large database image data (or unsupported URL schemes).
    const safeImage = /^(?:\/?img\/|https?:\/\/)/i.test(image) && image.length < 1024
      ? image : 'img/icons/icon-512x512.png';
    const numericPrice = Number(product.price);
    const price = product.price != null && Number.isFinite(numericPrice)
      ? 'Rs. ' + numericPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : 'Contact for price';
    const outOfStock = product.stock != null && Number(product.stock) <= 0;
    const stockBadge = outOfStock
      ? '<span class="badge rounded-pill badge-danger" style="position:absolute;top:8px;left:8px;">Out of Stock</span>'
      : '';
    return '<div class="col-6 col-md-4">' +
      '<div class="card product-card catalog-product-card" style="position:relative"><div class="card-body">' +
        stockBadge +
        '<a class="product-thumbnail d-block" href="' + href + '"><img class="mb-2" src="' + escapeHtml(safeImage) +
          '" alt="' + name + '" loading="lazy" decoding="async"></a>' +
        '<a class="product-title" href="' + href + '">' + name + '</a>' +
        '<p class="sale-price">' + price + '</p>' +
      '</div></div></div>';
  }).join('');

  const categories = [...new Set(products.map((product) => product.category).filter(Boolean))].sort();
  const categoryLinks = ['<a class="btn btn-sm ' + (!category ? 'btn-primary' : 'btn-outline-primary') +
    '" href="' + escapeHtml(catalogPageHref(1, '', search)) + '">All</a>'];
  for (const name of categories) {
    categoryLinks.push('<a class="btn btn-sm ' + (category === name ? 'btn-primary' : 'btn-outline-primary') +
      '" href="' + escapeHtml(catalogPageHref(1, name, search)) + '">' + escapeHtml(name) + '</a>');
  }
  const pageLinks = [];
  if (pageCount > 1) {
    for (let number = 1; number <= pageCount; number += 1) {
      pageLinks.push('<li class="page-item ' + (number === page ? 'active' : '') + '">' +
        '<a class="page-link" href="' + escapeHtml(catalogPageHref(number, category, search)) +
        '" aria-label="Page ' + number + '"' + (number === page ? ' aria-current="page"' : '') +
        '>' + number + '</a></li>');
    }
  }

  let result = html
    .replace('<div class="row g-2" id="allProductsGrid"></div>',
      '<div class="row g-2" id="allProductsGrid">' + cards + '</div>')
    .replace('<span class="text-muted small" id="allProductsCount" aria-live="polite"></span>',
      '<span class="text-muted small" id="allProductsCount" aria-live="polite">' + matches.length +
        ' product' + (matches.length === 1 ? '' : 's') + '</span>')
    .replace('<div class="d-flex flex-wrap gap-2 mb-3" id="allProductsCategories" aria-label="Product categories"></div>',
      '<div class="d-flex flex-wrap gap-2 mb-3" id="allProductsCategories" aria-label="Product categories">' +
        categoryLinks.join('') + '</div>')
    .replace('<ul class="pagination pagination-sm mb-0" id="allProductsPagination"></ul>',
      '<ul class="pagination pagination-sm mb-0" id="allProductsPagination">' + pageLinks.join('') + '</ul>')
    .replace('<p class="text-center text-muted py-4 mb-0 d-none" id="allProductsEmpty">',
      '<p class="text-center text-muted py-4 mb-0' + (matches.length ? ' d-none' : '') +
        '" id="allProductsEmpty">');
  if (category === 'Camping Accessories') {
    result = result.replace('id="campingCategoryNavigation" hidden', 'id="campingCategoryNavigation"')
      .replace('id="campingCategoryBanner" hidden', 'id="campingCategoryBanner"')
      .replace('id="allProductsSearch"', 'id="allProductsSearch" hidden')
      .replace('class="d-flex flex-wrap gap-2 mb-3" id="allProductsCategories"', 'class="flex-wrap gap-2 mb-3" id="allProductsCategories" hidden')
      .replace('<h6 class="mb-0">All Products</h6>', '<h6 class="mb-0">Camping Accessories</h6>')
      .replace('id="allProductsCategoryHeading">Product Categories</h6>', 'id="allProductsCategoryHeading">Products</h6>');
  }
  return { html: result, page };
}

function routeHtml(html, filename, product, products, current) {
  const productPaths = {}, productSlugs = {};
  for (const row of products || []) if (productPath(row)) {
    productPaths[row.slug + '.html'] = productPath(row);
    productSlugs[productPath(row)] = row.slug;
  }
  const data = JSON.stringify({ page: filename, productSlug: product?.slug || '', productPaths, productSlugs }).replace(/</g, '\\u003c');
  const base = filename.startsWith('admin/') ? '/admin/' : '/';
  let result = html.replace(/<head>/i, '<head>\n    <base href="' + base + '">\n    <script type="application/json" id="storefront-route-data">' + data + '</script>\n    <script src="/js/storefront-routes.js?v=20261112.1"></script>');
  result = result.replace(/<body([^>]*)>/i, '<body$1 data-storefront-page="' + escapeHtml(filename) + '" data-product-slug="' + escapeHtml(product?.slug || '') + '">');
  return result.replace(/<(?:a|form)\b[^>]*>/gi, tag => tag.replace(/\b(href|action)="([^"]*)"/g, (attribute, name, value) => {
    const decoded = value.replace(/&amp;/g, '&');
    const clean = cleanHref(decoded, productPaths, SITE_URL, current);
    if (clean === decoded) return attribute;
    return (name === 'href' ? 'data-legacy-href="' + escapeHtml(decoded) + '" ' : '') + name + '="' + escapeHtml(clean) + '"';
  }));
}

function renderGoProCards(html, products) {
  const cards = products.map(product => {
    const url = productPath(product);
    if (!url) return '';
    const safeUrl = escapeHtml(url);
    const name = escapeHtml(product.name);
    const outOfStock = product.stock != null && product.stock <= 0;
    const badge = outOfStock
      ? '<span class="badge rounded-pill badge-danger" style="position:absolute;top:8px;left:8px;">Out of Stock</span>'
      : product.badge ? '<span class="badge rounded-pill badge-warning">' + escapeHtml(product.badge) + '</span>' : '';
    const count = Math.max(0, Math.floor(Number(product.rating_count) || 0));
    const average = Math.max(0, Math.min(5, Number(product.rating) || 0)).toFixed(1);
    const label = count + (count === 1 ? ' review' : ' reviews');
    const rating = count
      ? '<div class="product-rating" aria-label="' + average + ' out of 5 stars, ' + label + '">' +
        '<i class="ti ti-star-filled" aria-hidden="true"></i>' + average +
        ' <span class="ms-1" title="' + label + '">(' + count + ')</span></div>'
      : '<div class="product-rating" hidden></div>';
    const button = outOfStock
      ? '<button class="btn btn-secondary btn-sm product-cart-button" type="button" disabled>Out of Stock</button>'
      : '<button class="btn btn-success btn-sm product-cart-button" type="button" data-cart-id="' +
        escapeHtml(product.id) + '">Add to Cart</button>';
    const price = Number(product.price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return '<div class="col-6 col-md-4"><div class="card product-card catalog-product-card" style="position:relative">' +
      '<div class="card-body">' + badge +
      '<a class="product-thumbnail d-block" href="' + safeUrl + '"><img class="mb-2" src="' + escapeHtml(product.image) +
      '" alt="' + name + '" loading="lazy" decoding="async"></a>' +
      '<a class="product-title" href="' + safeUrl + '">' + name + '</a>' +
      '<p class="sale-price">Rs. ' + price + '</p>' + rating + button + '</div></div></div>';
  }).join('');
  return html.replace(/(data-catalog-category="GoPro Accessories"[\s\S]*?<div class="row g-2 rtl-flex-d-row-r">)[\s\S]*?(<nav aria-label="Page navigation">)/,
    (_, start, end) => start + (cards || '<div class="col-12"><div class="catalog-empty-state">No products match these filters. Try clearing filters or choosing another category.</div></div>') + end);
}

// Keep the existing pagination component in the HTML response. Its
// client-side version still handles filter-specific counts and navigation.
function renderGoProPagination(html, page, count, requestUrl) {
  const params = new URL(requestUrl, SITE_URL).searchParams;
  function link(target, label, content, disabled = false) {
    const active = target === page;
    if (disabled) {
      return '<li class="page-item disabled"><span class="page-link" aria-label="' +
        label + '" aria-disabled="true">' + content + '</span></li>';
    }
    if (target === 1) params.delete('page');
    else params.set('page', String(target));
    const href = '/gopro-accessories' + (params.size ? '?' + params : '');
    return '<li class="page-item' + (active ? ' active' : '') + '"><a class="page-link" href="' +
      escapeHtml(href) + '" aria-label="' + label + '"' + (active ? ' aria-current="page"' : '') +
      '>' + content + '</a></li>';
  }
  const arrow = direction => '<i class="ti ti-chevron-' + direction + '" aria-hidden="true"></i>';
  const links = count > 1 ? [
    link(page - 1, 'Previous page', arrow('left'), page === 1),
    ...Array.from({ length: count }, (_, index) => link(index + 1, 'Page ' + (index + 1), String(index + 1))),
    link(page + 1, 'Next page', arrow('right'), page === count),
  ].join('') : '';

  return html.replace(/(<nav aria-label="Page navigation">\s*<ul[^>]*>)[\s\S]*?(<\/ul>\s*<\/nav>)/i,
    (_, start, end) => start + links + end);
}

function createHtmlHandler({ rootDir, productLookup = null, productUrlLookup = null, productRoutes = null, catalogList = null, promotionList = null, goProPages = null, goProProducts = null }) {
  return async function serveSeoHtml(req, res, next) {
    try {
      // The GoPro grid can outgrow its two presentation templates. Use the
      // live catalog count so a valid Next link never redirects backwards.
      const isGoProCategory = req.path === '/gopro-accessories';
      const maxCategoryPage = isGoProCategory && goProPages
        ? await goProPages() : CATEGORY_MAX_PAGE[req.path];
      const requestedPage = Number(req.query.page);
      if (maxCategoryPage && Number.isSafeInteger(requestedPage) && requestedPage > maxCategoryPage) {
        const params = new URL(req.originalUrl || req.url, SITE_URL).searchParams;
        if (maxCategoryPage > 1) params.set('page', String(maxCategoryPage));
        else params.delete('page');
        const suffix = params.size ? '?' + params : '';
        return res.redirect(301, req.path + suffix);
      }
      // Old cached cart/search code can link imported products as /slug.html
      // even when no static template exists. Resolve those aliases as well.
      const legacySlug = req.path.match(/^\/([a-z0-9]+(?:-[a-z0-9]+)*)\.html$/)?.[1];
      if (legacySlug && legacySlug !== 'single-product' && !FILE_PATHS[legacySlug + '.html'] && productUrlLookup && productLookup) {
        // The database slug is short (domeport) but the public URL slug is
        // long (dome-port): a /<url_slug>.html alias must resolve too, or
        // 43 of 58 products 404 on that form. Try the slug first, then the
        // public URL slug.
        let legacyProduct = await productLookup(legacySlug);
        if (!legacyProduct) legacyProduct = await productUrlLookup(legacySlug);
        if (productPath(legacyProduct)) {
          const query = new URL(req.originalUrl || req.url, SITE_URL).search;
          return res.redirect(301, productPath(legacyProduct) + query);
        }
      }
      const readableSlug = req.path.startsWith('/product/') ? req.path.slice('/product/'.length) : '';
      let catalogProduct = readableSlug && productUrlLookup ? await productUrlLookup(readableSlug) : null;
      if (readableSlug && !catalogProduct) return res.status(404).type('html').send('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Product unavailable | PixelHouse</title><h1>Product unavailable</h1><a href="/products">Browse products</a></html>');
      const filename = readableSlug ? (staticProductFilenameForSlug(rootDir, catalogProduct.slug) || 'single-product.html')
        : req.path === '/' ? 'home.html'
        : isGoProCategory && Number.isSafeInteger(requestedPage) && requestedPage > 1 && requestedPage <= maxCategoryPage ? 'gpproducts2.html'
        : ROUTE_FILES[req.path] || path.basename(req.path);
      if (!/^(?:admin\/)?[A-Za-z0-9][A-Za-z0-9._-]*\.html$/.test(filename)) return next();
      const filePath = path.join(rootDir, filename);
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return next();
      const html = fs.readFileSync(filePath, 'utf8');
      const dynamicSlug = filename === 'single-product.html' ? String(req.query.product || req.query.slug || '') : '';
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
        if (filename === 'single-product.html') query.delete('slug');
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
      if (filename === 'promotions.html' && promotionList) pageHtml = require('./promotion-view').renderPromotionList(pageHtml, await promotionList());
      if (isGoProCategory && goProPages) {
        const activePage = Number.isSafeInteger(requestedPage) && requestedPage > 1 ? requestedPage : 1;
        const hasFilters = Object.keys(req.query).some(key => key.startsWith('camera_') && req.query[key]);
        if (goProProducts && !hasFilters) pageHtml = renderGoProCards(pageHtml, await goProProducts(activePage));
        pageHtml = renderGoProPagination(pageHtml, activePage, maxCategoryPage, req.originalUrl || req.url);
      }
      if (!filename.startsWith('admin/') && Date.now() < CHRISTMAS_SNOW_CUTOFF) {
        pageHtml = pageHtml.replace(/<\/head>/i,
          `    <script defer src="/js/christmas-snow.js?v=2" data-end="${CHRISTMAS_SNOW_END}"></script>\n</head>`);
      }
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

function createSitemapHandler({ rootDir, productList = null, goProPages = null }) {
  return async function serveSitemap(req, res) {
    const products = productList ? await productList() : null;
    const goProPageCount = goProPages ? await goProPages() : null;
    const urls = INDEXABLE_PAGES
      .filter((filename) => fs.existsSync(path.join(rootDir, filename)) && !(products && PRODUCT_PAGES.includes(filename))
        && !(goProPageCount !== null && filename === 'gpproducts2.html'))
      .map((filename) => {
        const stat = fs.statSync(path.join(rootDir, filename));
        const lastmod = stat.mtime.toISOString().slice(0, 10);
        return `  <url>\n    <loc>${xmlEscape(canonicalFor(filename))}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`;
      });

    for (let page = 2; goProPageCount !== null && page <= goProPageCount; page += 1) {
      urls.push('  <url><loc>' + xmlEscape(SITE_URL + '/gopro-accessories?page=' + page) + '</loc></url>');
    }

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
