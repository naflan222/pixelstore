const test = require('node:test');
const assert = require('node:assert/strict');
const { freshSqlitePath, withServer } = require('./helpers');

test('COD records are shared by admins and imports preserve existing shipments', async t => {
  const env = { SQLITE_DB_PATH: freshSqlitePath(), NODE_ENV: 'test', MOBILE_PUSH_ENABLED: 'false', SEED_DEMO_DATA: 'true' };
  await withServer(t, env, async ({ db, base, makeSession }) => {
    const path = '/api/admin/cod-shipments';
    const { createSession } = require('../server/auth');
    async function session(role) {
      const { id } = await db.insert('INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)',
        'cod-' + role, role + '@example.test', 'unused', role);
      return 'pixels_session=' + await createSession(id);
    }
    const owner = makeSession();
    owner.jar.pixels_session = (await session('owner')).slice('pixels_session='.length);
    const admin = await session('admin');
    const customer = await session('customer');
    const android = (endpoint, cookie) => fetch(base + endpoint, {
      headers: { Cookie: cookie, 'X-PixelHouse-Android': '1' }
    });

    assert.equal((await makeSession().get(path)).status, 401);
    assert.equal((await android(path, customer)).status, 403);
    assert.equal((await android('/api/admin/stats', admin)).status, 403);

    const shipment = {
      receiver: 'Test receiver', tracking: 'PK-100', contact: '0770000012',
      product: 'Camera mount', sent: '2026-12-03', amount: '1250.50', status: 'Pending'
    };
    const created = await owner.post(path, shipment);
    assert.equal(created.status, 201);
    const listed = await android(path + '?search=mount', admin);
    assert.equal(listed.status, 200);
    assert.deepEqual((await listed.json()).shipments, [{ id: created.data.id, ...shipment }]);
    assert.equal((await owner.post(path, { ...shipment, tracking: 'pk-100' })).status, 409);
    assert.equal((await owner.put(path + '/' + created.data.id, { ...shipment, status: 'Delivered' })).status, 200);
    assert.equal((await owner.post(path, { ...shipment, tracking: 'bad-date', sent: '2026-02-30' })).status, 400);
    assert.deepEqual((await owner.post(path + '/import', { shipments: [
      shipment, { ...shipment, tracking: 'PK-101', product: undefined, amount: undefined }
    ] })).data, { imported: 1, skipped: 1 });
    const delivered = await owner.get(path + '?status=Delivered');
    assert.deepEqual(delivered.data.shipments.map(record => record.tracking), ['PK-100']);
  });
});
