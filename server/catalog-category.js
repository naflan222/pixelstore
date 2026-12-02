'use strict';

const CATEGORY_PRODUCTS_FROM = ' FROM products p LEFT JOIN categories c ON c.id = p.category_id';
const CATEGORY_PRODUCT_MATCH = ' AND (lower(c.name) = lower(?) OR lower(c.slug) = lower(?) OR lower(p.category) = lower(?))';
const GOPRO_CATEGORY = 'GoPro Accessories';
const CATEGORY_PAGE_SIZE = 12;

async function goproPageCount(db) {
  const count = await db.get(
    "SELECT COUNT(*) AS total" + CATEGORY_PRODUCTS_FROM + " WHERE p.status = 'active'" + CATEGORY_PRODUCT_MATCH,
    GOPRO_CATEGORY, GOPRO_CATEGORY, GOPRO_CATEGORY
  );
  return Math.max(1, Math.ceil(Number(count.total) / CATEGORY_PAGE_SIZE));
}

async function goproPageProducts(db, page) {
  return db.all(
    "SELECT p.id, p.url_slug, p.name, p.price, p.image, p.stock, p.badge, p.rating, p.rating_count" +
    CATEGORY_PRODUCTS_FROM + " WHERE p.status = 'active'" + CATEGORY_PRODUCT_MATCH +
    " ORDER BY p.id DESC LIMIT ? OFFSET ?",
    GOPRO_CATEGORY, GOPRO_CATEGORY, GOPRO_CATEGORY, CATEGORY_PAGE_SIZE, (page - 1) * CATEGORY_PAGE_SIZE
  );
}

module.exports = { CATEGORY_PRODUCTS_FROM, CATEGORY_PRODUCT_MATCH, CATEGORY_PAGE_SIZE, goproPageCount, goproPageProducts };
