const test = require('node:test');
const assert = require('node:assert/strict');
const { freshSqlitePath, withServer } = require('./helpers');

test('owner can reset passwords, remove passwords and revoke team admin roles', async t => {
  const env = { SQLITE_DB_PATH: freshSqlitePath(), NODE_ENV: 'test', MOBILE_PUSH_ENABLED: 'false', SEED_DEMO_DATA: 'true' };
  await withServer(t, env, async ({ db, makeSession }) => {
    const { createSession } = require('../server/auth');
    const currentOwner = await db.get("SELECT id FROM users WHERE role = 'owner'");
    const owner = makeSession();
    owner.jar.pixels_session = await createSession(currentOwner.id);
    const account = { username: 'team-member', email: 'team@example.test', password: 'original-password', role: 'admin' };
    const created = await owner.post('/api/admin/admin-users', account);
    assert.equal(created.status, 201);
    const id = created.data.id;
    const accountPath = '/api/admin/admin-users/' + id;
    const passwordPath = accountPath + '/password';
    const admin = makeSession();
    const login = password => admin.post('/api/auth/login', { username: account.username, password });

    assert.equal((await login(account.password)).status, 200);
    assert.equal((await admin.put(passwordPath, { password: 'new-password' })).status, 403);
    assert.equal((await owner.put(passwordPath, { password: 'new-password' })).status, 200);
    assert.equal((await admin.get('/api/admin/cod-shipments')).status, 401);
    assert.equal((await login(account.password)).status, 401);
    assert.equal((await login('new-password')).status, 200);

    assert.equal((await owner.del('/api/admin/admin-users/' + currentOwner.id + '/password')).status, 400);
    assert.equal((await owner.del(passwordPath)).status, 200);
    assert.equal((await admin.get('/api/admin/cod-shipments')).status, 401);
    assert.equal((await login('new-password')).status, 401);

    assert.equal((await owner.put(passwordPath, { password: 'restored-password' })).status, 200);
    assert.equal((await owner.put(accountPath + '/enabled', { is_active: true })).status, 200);
    assert.equal((await login('restored-password')).status, 200);
    assert.equal((await owner.put('/api/admin/users/' + id + '/role', { role: 'customer' })).status, 200);
    assert.equal((await admin.get('/api/admin/cod-shipments')).status, 401);
    assert.equal((await login('restored-password')).status, 200);
    assert.equal((await admin.get('/api/admin/cod-shipments')).status, 403);
  });
});
