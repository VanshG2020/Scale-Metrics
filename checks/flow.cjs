// Run only against a local test replica set. This test never reads production credentials.
const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const m = require('mongoose');
const { OAuth2Client } = require('google-auth-library');
const { randomBytes } = require('node:crypto');
const local =
  'mongodb://127.0.0.1:27229/sm_test_' + randomBytes(6).toString('hex') + '?replicaSet=demo';
Object.assign(process.env, {
  MONGO_URI: local,
  GOOGLE_CLIENT_ID: 'demo.local',
  ADMIN_EMAILS: 'admin@example.com',
  SESSION_SECRET: randomBytes(32).toString('hex'),
  NODE_ENV: 'test',
});
let server, base, cookie, key, ref, order, review;
const app = require('../index');
async function request(path, status, body, admin = false, method = body ? 'POST' : 'GET') {
  const res = await fetch(base + path, {
    headers: { 'Content-Type': 'application/json', cookie: admin ? cookie : '' },
    method,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  assert.equal(
    res.status,
    status,
    path + ' expected ' + status + ' received ' + res.status + ' ' + (data.error || ''),
  );
  if (path === '/api/auth/google' && res.status === 200)
    cookie = res.headers.get('set-cookie').split(';')[0];
  return data;
}
const list = () => request('/api/admin', 200, null, true);
const quote = {
  name: 'Riya Dev',
  company: 'Copper Finch',
  service: 'Content Marketing',
  timeline: '6 weeks',
  budget: 30000,
  message: 'Launch a spring catalogue.',
  email: 'riya@example.org',
  kind: 'quotation',
};
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  server.close();
  if (m.connection.readyState === 1 && m.connection.name === local.split('/').at(-1).split('?')[0])
    await m.connection.dropDatabase();
  await m.disconnect();
});
test('public read, protected dashboard and controlled Google sign-in', async (t) => {
  assert.equal((await request('/api/catalog', 200)).length, 4);
  await request('/api/admin', 401);
  t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => ({
    getPayload: () => ({ email: 'admin@example.com', email_verified: true }),
  }));
  await request('/api/auth/google', 200, { credential: 'local-fixture' });
  await request('/api/auth/me', 200, null, true);
});
test('invalid quotes and unpublished services rejected', async () => {
  for (const change of [
    { company: '' },
    { budget: 0 },
    { budget: 3.5 },
    { timeline: ' ' },
    { service: 'Unlisted' },
    { email: 'invalid' },
    { message: ' ' },
  ])
    await request('/api/contact', 400, { ...quote, ...change });
});
test('enquiry and quote persist with structured fields', async () => {
  await request('/api/contact', 201, { ...quote, kind: 'enquiry' });
  ({ key } = await request('/api/contact', 201, quote));
  assert.equal(key.length, 64);
  const rows = await list();
  ref = rows.find((r) => r.kind === 'quotation')._id;
  assert.equal(rows.filter((r) => r.kind === 'enquiry').length, 1);
  assert(!JSON.stringify(rows).includes(key));
  assert.equal((await request('/api/track', 200, { key })).budget, 30000);
  await request('/api/track', 404, { key: 'invalid' });
});
test('withdrawn or stale quote cannot be accepted', async () => {
  const path = '/api/admin/' + ref;
  const draft = { amount: 28000, proposal: 'Six product stories and three interviews.' };
  await request(path + '/offer', 400, { ...draft, amount: -1 }, true);
  await request(path + '/offer', 409, { ...draft, revision: 'stale' }, true);
  await request(path + '/offer', 200, draft, true);
  const prev = await request('/api/track', 200, { key });
  await request(path + '/withdraw', 200, {}, true);
  await request(path + '/offer', 200, { ...draft, amount: 27000 }, true);
  await request('/api/track/accept', 409, { key, revision: prev.revision });
});
test('concurrent acceptance creates one linked order with the agreed price', async () => {
  const offer = await request('/api/track', 200, { key });
  const responses = await Promise.all(
    [1, 2].map(() =>
      fetch(base + '/api/track/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, revision: offer.revision }),
      }),
    ),
  );
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
  const rows = await list();
  const orders = rows.filter((r) => r.kind === 'order');
  assert.equal(orders.length, 1);
  order = orders[0];
  assert.equal(order.amount, 27000);
  assert.equal(order.quoteId, ref);
  assert.equal(rows.find((r) => r._id === ref).orderId, order._id);
  await request('/api/admin/' + ref, 409, null, true, 'DELETE');
});
const feedback = { name: 'Riya', key, rating: 4, message: 'The project arrived on time.' };
test('reviews require completion and order progress is visible', async () => {
  await request('/api/track/review', 409, { ...feedback, key });
  for (const status of ['In progress', 'Completed']) {
    await request(
      '/api/admin/' + order._id,
      200,
      { status, note: 'Final copy supplied' },
      true,
      'PUT',
    );
    const r = await request('/api/track', 200, { key });
    assert.equal(r.status, status);
    assert.equal(r.note, 'Final copy supplied');
  }
  await request('/api/track/review', 400, { ...feedback, key, rating: 6 });
});
test('one review per order, private until approval, no private fields in public response', async () => {
  await request('/api/track/review', 201, { ...feedback, key });
  await request('/api/track/review', 409, { ...feedback, key });
  const catalog = () => request('/api/catalog', 200);
  assert(!(await catalog()).find((r) => r.kind === 'review'));
  review = (await list()).find((r) => r.kind === 'review');
  await request('/api/admin/' + review._id, 400, { ...review, message: 'changed' }, true, 'PUT');
  await request('/api/admin/' + review._id, 200, { ...review, status: 'Published' }, true, 'PUT');
  const row = (await catalog()).find((r) => r.kind === 'review');
  assert.equal(row.rating, 4);
  for (const field of ['accessKey', 'email', 'orderId', 'company']) assert(!(field in row));
  assert.equal((await request('/api/track', 200, { key })).review, 'Published');
});
test('CRUD round trip for each of the six modules and session logout', async () => {
  for (const kind of ['enquiry', 'order', 'quotation', 'service', 'portfolio', 'review']) {
    const sample = {
      ...quote,
      kind,
      objective: 'Deliver a catalogue',
      result: '30 visits',
      image: 'print',
      rating: 5,
      amount: 5000,
    };
    const r = await request('/api/admin', 201, sample, true);
    const path = '/api/admin/' + r._id;
    await request(path, 200, { ...sample, name: 'Updated title' }, true, 'PUT');
    assert.equal((await list()).find((x) => x._id === r._id).name, 'Updated title');
    await request(path, 200, null, true, 'DELETE');
    assert(!(await list()).find((x) => x._id === r._id));
  }
  await request('/api/logout', 200, {}, true);
  await request('/api/admin', 401, null, true);
});
