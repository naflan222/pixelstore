const express = require('express');
const db = require('./database');
const { requireAdmin } = require('./auth');

const router = express.Router();
router.use(requireAdmin);

const fields = ['receiver', 'tracking', 'contact', 'product', 'amount', 'sent', 'status'];
const limits = [150, 100, 50, 200, 16, 10, 10];
function readShipment(body) {
  const values = fields.map((field, index) => {
    const value = body?.[field];
    if (value == null && ['product', 'amount'].includes(field)) return '';
    const text = typeof value === 'string' || (field === 'amount' && typeof value === 'number')
      ? String(value).trim() : null;
    if (text === null || text.length > limits[index]) throw new Error('Invalid ' + field + '.');
    return text;
  });
  const [receiver, tracking, contact, , amount, sent, status] = values;
  if (!receiver || !tracking || !contact) throw new Error('Enter the receiver, tracking number and contact number.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sent) || !Number.isFinite(Date.parse(sent)) ||
      new Date(sent).toISOString().slice(0, 10) !== sent) throw new Error('Enter a valid sent date.');
  if (amount && !/^\d{1,12}(?:\.\d{1,2})?$/.test(amount)) throw new Error('Enter a non-negative COD amount with up to two decimal places.');
  if (!['Pending', 'Delivered', 'Returned'].includes(status)) throw new Error('Choose a delivery status.');
  return values;
}

router.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase().slice(0, 200) : '';
  const page = Math.max(1, Math.min(1000000, parseInt(req.query.page, 10) || 1));
  const limit = 25;
  const conditions = [];
  const params = [];
  if (['Pending', 'Delivered', 'Returned'].includes(req.query.status)) {
    conditions.push('status = ?');
    params.push(req.query.status);
  }
  if (search) {
    const pattern = '%' + search + '%';
    conditions.push("(LOWER(receiver) LIKE ? OR tracking_key LIKE ? OR LOWER(contact) LIKE ? OR LOWER(product) LIKE ?)");
    params.push(pattern, pattern, pattern, pattern);
  }
  const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
  const count = await db.get('SELECT COUNT(*) AS count FROM cod_shipments' + where, ...params);
  const shipments = await db.all('SELECT id, ' + fields.join(', ') + ' FROM cod_shipments' + where +
    ' ORDER BY id DESC LIMIT ? OFFSET ?', ...params, limit, (page - 1) * limit);
  res.json({ shipments, pages: Math.ceil(Number(count.count) / limit) });
});

function shipmentValues(req, res) {
  try { return readShipment(req.body); }
  catch (error) { res.status(400).json({ error: error.message }); }
}
function isDuplicate(error) {
  return error.code === '23505' || (error.errcode === 2067 && error.message.includes('cod_shipments.tracking_key'));
}

router.post('/', async (req, res) => {
  const values = shipmentValues(req, res);
  if (!values) return;
  try {
    const { id } = await db.insert('INSERT INTO cod_shipments (receiver, tracking, contact, product, amount, sent, status, tracking_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', ...values, values[1].toLowerCase());
    res.status(201).json({ id });
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    res.status(409).json({ error: 'This tracking number is already recorded.' });
  }
});

router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(404).json({ error: 'Shipment not found.' });
  const values = shipmentValues(req, res);
  if (!values) return;
  try {
    const result = await db.run('UPDATE cod_shipments SET receiver = ?, tracking = ?, contact = ?, product = ?, amount = ?, sent = ?, status = ?, tracking_key = ? WHERE id = ?', ...values, values[1].toLowerCase(), id);
    if (!result.changes) return res.status(404).json({ error: 'Shipment not found.' });
    res.json({ id });
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    res.status(409).json({ error: 'This tracking number is already recorded.' });
  }
});

router.post('/import', async (req, res) => {
  if (!Array.isArray(req.body?.shipments) || req.body.shipments.length > 1000) {
    return res.status(400).json({ error: 'Choose a tracker export with at most 1,000 shipments.' });
  }
  let shipments;
  try { shipments = req.body.shipments.map(readShipment); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  const imported = await db.transaction(async tx => {
    let count = 0;
    for (const values of shipments) {
      const trackingKey = values[1].toLowerCase();
      if (await tx.get('SELECT id FROM cod_shipments WHERE tracking_key = ?', trackingKey)) continue;
      const result = await tx.get('INSERT INTO cod_shipments (receiver, tracking, contact, product, amount, sent, status, tracking_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tracking_key) DO NOTHING RETURNING id', ...values, trackingKey);
      if (result) count++;
    }
    return count;
  });
  res.json({ imported, skipped: shipments.length - imported });
});

module.exports = router;
