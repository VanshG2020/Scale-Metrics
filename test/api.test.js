const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const mongoose = require('mongoose');
const { OAuth2Client } = require('google-auth-library');

// Never read deployment credentials or connect to a real database in this suite.
Object.assign(process.env, {
  MONGO_URI: 'mongodb://127.0.0.1:27017/scale_metrics',
  GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com',
  ADMIN_EMAILS: 'admin@example.org',
  SESSION_SECRET: 'local-only-test-session-secret-for-api-tests'
});
let server;
let connectAttempts = 0;
const originalConnect = mongoose.connect;
mongoose.connect = async () => {
  connectAttempts++;
  throw Object.assign(new Error('authentication failed'), { name: 'MongoServerError', code: 18 });
};
before(async () => {
  server = require('../index').listen(0, '127.0.0.1');
  await once(server, 'listening');
});
after(() => {
  server?.close();
  mongoose.connect = originalConnect;
});
function request(path, body) {
  const url = 'http://127.0.0.1:' + server.address().port + path;
  return fetch(url, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  } : {});
}

test('public assets, configuration and validation work without MongoDB', async () => {
  for (const path of ['/', '/app.js', '/admin.html', '/api/config']) {
    assert.equal((await request(path)).status, 200);
  }
  assert.equal((await request('/api/contact', { email: 'invalid' })).status, 400);
  assert.equal((await request('/api/admin')).status, 401);
  assert.equal((await request('/api/auth/me')).status, 401);
  assert.equal(connectAttempts, 0);
});

test('Google sign-in checks audience, verified email and the exact allowlist', async t => {
  t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async ({ idToken, audience }) => {
    assert.equal(audience, process.env.GOOGLE_CLIENT_ID);
    if (idToken === 'invalid') throw new Error('Rejected');
    return { getPayload: () => ({
      email: idToken === 'other' ? 'other@example.org' : 'admin@example.org',
      email_verified: idToken !== 'unverified'
    }) };
  });
  for (const [credential, status] of [['invalid', 401], ['unverified', 403], ['other', 403]]) {
    const res = await request('/api/auth/google', { credential });
    assert.equal(res.status, status);
    assert.equal(res.headers.get('set-cookie'), null);
  }
  assert.equal(connectAttempts, 0);
});

test('a rejected connection can be retried and never acknowledges a lost message', async () => {
  const input = { name: 'Test', email: 'test@example.org', message: 'Contact test' };
  const res = await request('/api/contact', input);
  assert.equal(res.status, 503);
  assert.equal((await res.json()).ok, undefined);
  assert.equal((await request('/api/catalog')).status, 503);
  const health = await request('/api/health');
  assert.equal(health.status, 503);
  assert.deepEqual(await health.json(), { database: false, code: 'DB_AUTH_FAILED' });
  assert.equal(connectAttempts, 3);
  assert.equal((await request('/')).status, 200);
});
