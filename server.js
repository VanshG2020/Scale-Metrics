require('dotenv').config();
const path = require('node:path');
const express = require('express');
const mongoose = require('mongoose');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const { rateLimit } = require('express-rate-limit');
const { OAuth2Client } = require('google-auth-library');

const app = express();
const production = process.env.NODE_ENV === 'production';
const mongoUri = process.env.MONGO_URI?.trim();
const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
const google = clientId && new OAuth2Client(clientId);
const secret = process.env.SESSION_SECRET;
const normalize = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const adminEmails = new Set((process.env.ADMIN_EMAILS || '').split(',').map(normalize).filter(Boolean));
const adminConfigured = Boolean(google && adminEmails.size && secret?.length >= 32);

if (production) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (['POST', 'PUT', 'DELETE'].includes(req.method) && req.get('sec-fetch-site') === 'cross-site') {
    return res.status(403).json({ error: 'Cross-site request rejected' });
  }
  next();
});
app.use(express.json({ limit: '32kb' }));

const kinds = ['enquiry', 'quotation', 'order', 'service', 'portfolio', 'review'];
const statuses = ['New', 'In progress', 'Completed', 'Published', 'Draft'];
const Record = mongoose.models.Record || mongoose.model('Record', new mongoose.Schema({
  kind: { type: String, enum: kinds, required: true },
  name: { type: String, required: true, maxlength: 200 },
  email: { type: String, maxlength: 254 },
  message: { type: String, maxlength: 4000 },
  status: { type: String, enum: statuses, default: 'New' }
}, { timestamps: true, bufferCommands: false }));
const clean = value => typeof value === 'string' ? value.trim() : '';
const data = body => ({ name: clean(body?.name), email: clean(body?.email), message: clean(body?.message) });
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Share a single connection attempt across concurrent requests in a warm function.
// Do not start a database connection while importing the Vercel entry point.
let connection;
async function connect() {
  if (!mongoUri) throw Object.assign(new Error(), { code: 'DB_CONFIG' });
  if (!connection) {
    const options = { serverSelectionTimeoutMS: 6000, connectTimeoutMS: 6000, maxPoolSize: 10 };
    // A URI copied from Atlas may omit the application database. Keep any explicit path.
    if (!/^mongodb(?:\+srv)?:\/\/[^/?]+\/[^?]/i.test(mongoUri)) options.dbName = 'scale_metrics';
    if (/\.mongodb\.net(?::\d+)?(?:[/?]|$)/i.test(mongoUri) && !/[?&]authSource=/i.test(mongoUri)) {
      options.authSource = 'admin';
    }
    connection = mongoose.connect(mongoUri, options).catch(error => {
      connection = undefined;
      throw error;
    });
  }
  await connection;
}

let seed;
async function ensureServices() {
  await connect();
  if (!seed) seed = (async () => {
    if (await Record.exists({ kind: 'service' })) return;
    await Record.insertMany([
      ['Search Engine Optimization', 'Improve organic visibility'],
      ['Social Media Marketing', 'Connect with your audience'],
      ['Content Marketing', 'Create meaningful content'],
      ['Paid Advertising', 'Google Ads and Meta Ads']
    ].map(([name, message]) => ({ kind: 'service', name, message, status: 'Published' })));
  })().catch(error => {
    seed = undefined;
    throw error;
  });
  await seed;
}

app.get('/api/config', (req, res) => res.json({ googleClientId: clientId || '', adminConfigured }));
app.get('/api/health', wrap(async (req, res) => {
  await connect();
  await Record.exists({});
  res.json({ database: true });
}));
app.get('/api/catalog', wrap(async (req, res) => {
  await ensureServices();
  const items = await Record.find({
    kind: { $in: ['service', 'portfolio', 'review'] }, status: 'Published'
  }).select('kind name message');
  res.json(items);
}));
app.post('/api/contact', rateLimit({ windowMs: 600000, limit: 15 }), wrap(async (req, res) => {
  const input = data(req.body);
  if (!input.name || !input.message || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) ||
      input.name.length > 200 || input.email.length > 254 || input.message.length > 4000) {
    return res.status(400).json({ error: 'Enter a valid name, email address and message.' });
  }
  await connect();
  const kind = req.body.kind === 'quotation' ? 'quotation' : 'enquiry';
  await Record.create({ ...input, kind });
  res.status(201).json({ ok: true });
}));

// Sessions belong only to sign-in and protected routes. Use the same authenticated
// client and database as Record, and await TTL setup so any index error is caught.
let sessions;
async function createSessions() {
  await connect();
  const db = mongoose.connection.db;
  await db.collection('sessions').createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
  const store = MongoStore.create({
    client: mongoose.connection.getClient(), dbName: db.databaseName, autoRemove: 'disabled'
  });
  return session({
    name: 'sm.sid', store, secret, resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'strict', secure: production, maxAge: 3600000 }
  });
}
const withSession = wrap(async (req, res, next) => {
  if (!sessions) sessions = createSessions().catch(error => {
    sessions = undefined;
    throw error;
  });
  const middleware = await sessions;
  middleware(req, res, next);
});
const loginRequired = res => res.status(401).json({ error: 'Login required' });
const requireAdmin = [
  (req, res, next) => {
    if (!adminConfigured || !/(?:^|;\s*)sm\.sid=/.test(req.headers.cookie || '')) return loginRequired(res);
    next();
  },
  withSession,
  (req, res, next) => adminEmails.has(req.session?.adminEmail) ? next() : loginRequired(res)
];

app.post('/api/auth/google', rateLimit({ windowMs: 900000, limit: 10 }), wrap(async (req, res, next) => {
  if (!adminConfigured) return res.status(503).json({ error: 'Administrator sign-in is not configured.' });
  const idToken = clean(req.body?.credential);
  if (!idToken) return res.status(400).json({ error: 'Google credential required.' });
  let payload;
  try {
    const ticket = await google.verifyIdToken({ idToken, audience: clientId });
    payload = ticket.getPayload();
  } catch {
    return res.status(401).json({ error: 'Google sign-in could not be verified. Please try again.' });
  }
  const email = normalize(payload?.email);
  if (payload?.email_verified !== true || !adminEmails.has(email)) {
    return res.status(403).json({ error: 'This Google account does not have administrator access.' });
  }
  res.locals.adminEmail = email;
  next();
}), withSession, (req, res, next) => {
  req.session.regenerate(error => {
    if (error) return next(error);
    req.session.adminEmail = res.locals.adminEmail;
    req.session.save(error => error ? next(error) : res.json({ email: req.session.adminEmail }));
  });
});
app.get('/api/auth/me', requireAdmin, (req, res) => res.json({ email: req.session.adminEmail }));
app.post('/api/logout', requireAdmin, (req, res, next) => {
  req.session.destroy(error => {
    if (error) return next(error);
    res.clearCookie('sm.sid', { httpOnly: true, sameSite: 'strict', secure: production });
    res.json({ ok: true });
  });
});

app.use('/api/admin', requireAdmin);
app.get('/api/admin', wrap(async (req, res) => {
  await ensureServices();
  res.json(await Record.find().sort({ createdAt: -1 }));
}));
app.post('/api/admin', wrap(async (req, res) => {
  res.status(201).json(await Record.create({
    ...data(req.body), kind: req.body?.kind, status: req.body?.status
  }));
}));
app.put('/api/admin/:id', wrap(async (req, res) => {
  const row = await Record.findByIdAndUpdate(req.params.id, {
    ...data(req.body), status: req.body?.status
  }, { new: true, runValidators: true });
  if (!row) return res.status(404).json({ error: 'Record not found' });
  res.json(row);
}));
app.delete('/api/admin/:id', wrap(async (req, res) => {
  const row = await Record.findByIdAndDelete(req.params.id);
  if (!row) return res.status(404).json({ error: 'Record not found' });
  res.json({ ok: true });
}));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({ error: 'Check the record fields and try again.' });
  }
  // Never log connection strings, token contents or submitted form values.
  const failedAuth = error.code === 18 || /bad auth|authentication failed/i.test(error.message);
  const databaseError = failedAuth || error.code === 'DB_CONFIG' ||
    /^(Mongo|Mongoose)/.test(error.name) || /^(ENOTFOUND|ETIMEOUT|ESERVFAIL|ECONNREFUSED)$/.test(error.code);
  if (databaseError) {
    const reason = failedAuth ? 'DB_AUTH_FAILED' : error.code === 13 ? 'DB_ACCESS_DENIED' :
      error.code === 'DB_CONFIG' || error.name === 'MongoParseError' ? 'DB_CONFIG' : 'DB_UNAVAILABLE';
    console.error('API_ERROR', reason, error.name);
    if (req.path === '/api/health') return res.status(503).json({ database: false, code: reason });
    return res.status(503).json({ error: 'Service temporarily unavailable. Please try again later.' });
  }
  console.error('API_ERROR', error.name);
  res.status(error.status || 500).json({ error: 'Request could not be completed.' });
});
if (require.main === module && !process.env.VERCEL) app.listen(process.env.PORT || 3000);
module.exports = app;
