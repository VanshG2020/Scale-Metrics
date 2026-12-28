// One batch of fictional records. No HTTP endpoint or admin credentials needed.
const mongoose = require('mongoose');
const rows = require('./demo-data');
require('../server');
const Record = mongoose.model('Record');

function records(now = Date.now()) {
  return rows.map(({ daysAgo, ...row }, i) => ({
    // A stable batch prefix and suffix protect against duplicate runs.
    _id: new mongoose.Types.ObjectId('6b32a273dda7f6c420a1' + i.toString(16).padStart(4, '0')),
    ...row, createdAt: new Date(now - daysAgo * 86400000)
  }));
}

async function importDemo() {
  const batch = records();
  const ids = { _id: { $in: batch.map(row => row._id) } };
  return mongoose.connection.transaction(async session => {
    // Leave any previously imported batch alone, including edits and deletions.
    if (await Record.exists(ids).session(session)) return 0;
    await Record.insertMany(batch, { session, ordered: true });
    const saved = await Record.find(ids).session(session).lean();
    const indexed = new Map(saved.map(row => [String(row._id), row]));
    for (const row of batch) {
      const stored = indexed.get(String(row._id));
      if (!stored || ['kind', 'name', 'message', 'email', 'status'].some(k => stored[k] !== row[k])) {
        throw new Error('Demo record could not be verified');
      }
    }
    return saved.length;
  }, { writeConcern: { w: 'majority' } });
}

async function main() {
  const deploy = process.argv.includes('--aat-deployment');
  if (deploy && (process.env.VERCEL_ENV !== 'production' ||
      process.env.VERCEL_PROJECT_PRODUCTION_URL !== 'scalemetricsaat.vercel.app')) return;
  const uri = process.env.MONGO_URI?.trim();
  if (!uri) throw new Error('Missing database configuration');
  const options = { serverSelectionTimeoutMS: 10000, maxPoolSize: 3 };
  if (!/^mongodb(?:\+srv)?:\/\/[^/?]+\/[^?]/i.test(uri)) options.dbName = 'scale_metrics';
  if (/\.mongodb\.net(?::\d+)?(?:[/?]|$)/i.test(uri) && !/[?&]authSource=/i.test(uri)) {
    options.authSource = 'admin';
  }
  await mongoose.connect(uri, options);
  if (deploy) {
    // Only run against the already populated AAT catalog.
    const names = ['Search Engine Optimization', 'Social Media Marketing', 'Content Marketing', 'Paid Advertising'];
    const existing = await Record.distinct('name', { kind: 'service', name: { $in: names } });
    if (existing.length !== names.length) throw new Error('Unexpected catalog');
  }
  const count = await importDemo();
  console.log('Demo records inserted and verified:', count);
}

if (require.main === module) {
  main().catch(error => {
    // Connection details and records must stay out of build logs.
    console.error('Demo import failed', error.name, error.code || '');
    process.exitCode = 1;
  }).finally(() => mongoose.disconnect());
}
module.exports = { records, importDemo };
