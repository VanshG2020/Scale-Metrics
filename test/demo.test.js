const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { records } = require('../scripts/seed-demo');
const Record = mongoose.model('Record');

test('demo records use stable IDs, valid fields and fictional contact addresses', () => {
  const batch = records();
  const ids = batch.map(r => String(r._id));
  assert.equal(new Set(ids).size, 30);
  assert.deepEqual(ids, records().map(r => String(r._id)));
  for (const row of batch) {
    assert.ifError(new Record(row).validateSync());
    if (row.email) assert.ok(row.email.endsWith('@example.com'));
    if (row.status === 'Published') assert.ok(['service', 'portfolio', 'review'].includes(row.kind));
    if (row.kind === 'review') assert.match(row.name, /^Sample review/);
    if (row.kind === 'order') {
      assert.ok(batch.some(q => q.kind === 'quotation' && q.email === row.email && q.createdAt < row.createdAt));
      assert.ok(batch.some(e => e.kind === 'enquiry' && e.email === row.email && e.createdAt < row.createdAt));
    }
  }
});
