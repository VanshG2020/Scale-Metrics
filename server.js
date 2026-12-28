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
const normalize = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const adminEmails = new Set(
  (process.env.ADMIN_EMAILS || '').split(',').map(normalize).filter(Boolean),
);
const adminConfigured = Boolean(google && adminEmails.size && secret?.length >= 32);

if (production) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (
    ['POST', 'PUT', 'DELETE'].includes(req.method) &&
    req.get('sec-fetch-site') === 'cross-site'
  ) {
    return res.status(403).json({ error: 'Cross-site request rejected' });
  }
  next();
});
app.use(express.json({ limit: '32kb' }));

const { Record, newKey, contact, enrich, field, number, adminData, fail } = require('./records');
const clean = (value) => (typeof value === 'string' ? value.trim() : '');
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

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
    connection = mongoose.connect(mongoUri, options).catch((error) => {
      connection = undefined;
      throw error;
    });
  }
  await connection;
}

let seed;
async function ensureServices() {
  await connect();
  if (!seed)
    seed = (async () => {
      if (await Record.exists({ kind: 'service' })) return;
      await Record.insertMany(
        [
          ['Search Engine Optimization', 'Improve organic visibility'],
          ['Social Media Marketing', 'Connect with your audience'],
          ['Content Marketing', 'Create meaningful content'],
          ['Paid Advertising', 'Google Ads and Meta Ads'],
        ].map(([name, message]) => ({ kind: 'service', name, message, status: 'Published' })),
      );
    })().catch((error) => {
      seed = undefined;
      throw error;
    });
  await seed;
}

app.get('/api/config', (req, res) => res.json({ googleClientId: clientId || '', adminConfigured }));
app.get(
  '/api/health',
  wrap(async (req, res) => {
    await connect();
    await Record.exists({});
    res.json({ database: true });
  }),
);
app.get(
  '/api/catalog',
  wrap(async (req, res) => {
    await ensureServices();
    const rows = await Record.find({
      kind: { $in: ['service', 'portfolio', 'review'] },
      status: 'Published',
    })
      .select('kind name message objective result image rating')
      .lean();
    res.json(rows.map(enrich));
  }),
);
const limit = (count) =>
  rateLimit({
    windowMs: 600000,
    limit: count,
    message: { error: 'Too many attempts. Please try again in ten minutes.' },
  });
app.post(
  '/api/contact',
  limit(20),
  wrap(async (req, res) => {
    const input = contact(req.body);
    await connect();
    if (
      input.service &&
      !(await Record.exists({ kind: 'service', status: 'Published', name: input.service }))
    )
      fail('Choose a currently available service.');
    const saved = await Record.create(input);
    res.status(201).json({ ok: true, key: saved.accessKey });
  }),
);

// The private link carries its key in a URL fragment. Accept the key only in a JSON body.
app.use(
  '/api/track',
  limit(90),
  wrap(async (req, res, next) => {
    const key = req.body?.key;
    if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key))
      fail('This tracking link is invalid.', 404);
    await connect();
    const source = await Record.findOne({ accessKey: key, kind: { $in: ['quotation', 'order'] } });
    if (!source) fail('This tracking link is no longer available.', 404);
    req.source = source;
    next();
  }),
);
app.post(
  '/api/track',
  wrap(async (req, res) => {
    const q = req.source;
    const order = q.kind === 'order' ? q : q.orderId ? await Record.findById(q.orderId) : null;
    const d = enrich(q);
    const review = order?.reviewId ? await Record.findById(order.reviewId).select('status') : null;
    res.json({
      service: d.service,
      company: d.company,
      timeline: d.timeline,
      budget: d.budget,
      status: order?.status || q.status,
      offered: q.status === 'Offered',
      revision: q.updatedAt,
      amount: order ? enrich(order).amount : q.status === 'Offered' ? q.amount : undefined,
      proposal: order ? order.message : q.status === 'Offered' ? q.proposal : undefined,
      order: Boolean(order),
      note: order?.note,
      review: review?.status,
      reference: String((order || q)._id)
        .slice(-8)
        .toUpperCase(),
    });
  }),
);
app.post(
  '/api/track/accept',
  wrap(async (req, res) => {
    const q = req.source;
    if (q.status !== 'Offered' || req.body.revision !== q.updatedAt.toISOString())
      fail('This offer has changed. Refresh before accepting.', 409);
    const orderId = new mongoose.Types.ObjectId();
    await mongoose.connection.transaction(async (session) => {
      const current = await Record.findOneAndUpdate(
        { _id: q._id, status: 'Offered', updatedAt: q.updatedAt, accessKey: req.body.key },
        { $set: { status: 'Accepted', acceptedAt: new Date(), orderId }, $inc: { __v: 1 } },
        { session, new: true },
      );
      if (!current)
        fail('Offer already accepted or changed. Refresh to see the latest status.', 409);
      await Record.create(
        [
          {
            _id: orderId,
            kind: 'order',
            status: 'New',
            quoteId: q._id,
            name: q.name,
            email: q.email,
            company: q.company,
            service: q.service,
            amount: q.amount,
            timeline: q.timeline,
            message: q.proposal,
          },
        ],
        { session },
      );
    });
    res.status(201).json({ ok: true });
  }),
);
app.post(
  '/api/track/review',
  wrap(async (req, res) => {
    const q = req.source;
    const orderId = q.kind === 'order' ? q._id : q.orderId;
    if (!orderId) fail('Reviews open after your order is completed.', 409);
    const name = field(req.body.name, 'Public name', 80, 2),
      message = field(req.body.message, 'Review', 1000, 5),
      rating = number(req.body.rating, 'Rating', 5);
    const reviewId = new mongoose.Types.ObjectId();
    await mongoose.connection.transaction(async (session) => {
      const current = await Record.findOneAndUpdate(
        { _id: orderId, kind: 'order', status: 'Completed', reviewId: null },
        { $set: { reviewId }, $inc: { __v: 1 } },
        { session },
      );
      if (!current) fail('Only completed orders without an existing review can be reviewed.', 409);
      await Record.create(
        [{ _id: reviewId, orderId, kind: 'review', name, message, rating, status: 'Draft' }],
        { session },
      );
    });
    res.status(201).json({ ok: true });
  }),
);
// Sessions belong only to sign-in and protected routes. Use the same authenticated
// client and database as Record, and await TTL setup so any index error is caught.
let sessions;
async function createSessions() {
  await connect();
  const db = mongoose.connection.db;
  await db.collection('sessions').createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
  const store = MongoStore.create({
    client: mongoose.connection.getClient(),
    dbName: db.databaseName,
    autoRemove: 'disabled',
  });
  return session({
    name: 'sm.sid',
    store,
    secret,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'strict', secure: production, maxAge: 3600000 },
  });
}
const withSession = wrap(async (req, res, next) => {
  if (!sessions)
    sessions = createSessions().catch((error) => {
      sessions = undefined;
      throw error;
    });
  const middleware = await sessions;
  middleware(req, res, next);
});
const loginRequired = (res) => res.status(401).json({ error: 'Login required' });
const requireAdmin = [
  (req, res, next) => {
    if (!adminConfigured || !/(?:^|;\s*)sm\.sid=/.test(req.headers.cookie || ''))
      return loginRequired(res);
    next();
  },
  withSession,
  (req, res, next) => (adminEmails.has(req.session?.adminEmail) ? next() : loginRequired(res)),
];

app.post(
  '/api/auth/google',
  rateLimit({ windowMs: 900000, limit: 10 }),
  wrap(async (req, res, next) => {
    if (!adminConfigured)
      return res.status(503).json({ error: 'Administrator sign-in is not configured.' });
    const idToken = clean(req.body?.credential);
    if (!idToken) return res.status(400).json({ error: 'Google credential required.' });
    let payload;
    try {
      const ticket = await google.verifyIdToken({ idToken, audience: clientId });
      payload = ticket.getPayload();
    } catch {
      return res
        .status(401)
        .json({ error: 'Google sign-in could not be verified. Please try again.' });
    }
    const email = normalize(payload?.email);
    if (payload?.email_verified !== true || !adminEmails.has(email)) {
      return res
        .status(403)
        .json({ error: 'This Google account does not have administrator access.' });
    }
    res.locals.adminEmail = email;
    next();
  }),
  withSession,
  (req, res, next) => {
    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.adminEmail = res.locals.adminEmail;
      req.session.save((error) =>
        error ? next(error) : res.json({ email: req.session.adminEmail }),
      );
    });
  },
);
app.get('/api/auth/me', requireAdmin, (req, res) => res.json({ email: req.session.adminEmail }));
app.post('/api/logout', requireAdmin, (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('sm.sid', { httpOnly: true, sameSite: 'strict', secure: production });
    res.json({ ok: true });
  });
});

app.use('/api/admin', requireAdmin);
app.get(
  '/api/admin',
  wrap(async (req, res) => {
    await ensureServices();
    res.json((await Record.find().sort({ createdAt: -1 }).lean()).map(enrich));
  }),
);
const publicRecord = (row) => {
  const copy = enrich(row);
  delete copy.accessKey;
  return copy;
};
app.post(
  '/api/admin',
  wrap(async (req, res) => {
    const input = adminData(req.body);
    if (input.kind === 'order') input.accessKey = newKey();
    res.status(201).json(publicRecord(await Record.create(input)));
  }),
);
app.use(
  '/api/admin/:id',
  wrap(async (req, res, next) => {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) fail('Invalid record ID.');
    req.row = await Record.findById(req.params.id).select('+accessKey');
    if (!req.row) fail('Record not found.', 404);
    if (req.body?.revision && req.body.revision !== req.row.updatedAt.toISOString())
      fail('Another user changed this record. Reload it before editing.', 409);
    next();
  }),
);
app.put(
  '/api/admin/:id',
  wrap(async (req, res) => {
    const row = req.row;
    const data = adminData(req.body, row);
    if (row.kind === 'review' && row.orderId) {
      // A moderator may change visibility, never rewrite customer feedback.
      if (data.rating !== row.rating || data.message !== row.message || data.name !== row.name)
        fail('Customer feedback can only be published or hidden.');
    }
    row.set(data);
    res.json(publicRecord(await row.save()));
  }),
);
app.post(
  '/api/admin/:id/offer',
  wrap(async (req, res) => {
    const row = req.row;
    if (row.kind !== 'quotation' || !['New', 'In progress'].includes(row.status))
      fail('Choose an open quotation.', 409);
    if (!row.service || !row.timeline || !row.company || !row.budget)
      fail('Complete the service, timeline, company and budget first.');
    row.proposal = field(req.body?.proposal, 'Scope of work', 1500, 5);
    row.amount = number(req.body?.amount, 'Quoted price');
    row.accessKey ||= newKey();
    row.status = 'Offered';
    await row.save();
    res.json({ ok: true });
  }),
);
app.post(
  '/api/admin/:id/withdraw',
  wrap(async (req, res) => {
    const row = req.row;
    if (row.kind !== 'quotation' || row.status !== 'Offered')
      fail('Only an open offer can be withdrawn.', 409);
    row.status = 'In progress';
    row.amount = undefined;
    row.proposal = undefined;
    await row.save();
    res.json({ ok: true });
  }),
);
app.post(
  '/api/admin/:id/link',
  wrap(async (req, res) => {
    const row = req.row;
    if (!['order', 'quotation'].includes(row.kind)) fail('Select a quotation or an order.');
    const source = row.quoteId ? await Record.findById(row.quoteId).select('+accessKey') : row;
    if (!source || (source.status === 'Completed' && source.kind === 'quotation'))
      fail('This archived quotation has no tracking link.', 409);
    if (!source.accessKey) {
      source.accessKey = newKey();
      await source.save();
    }
    res.json({ key: source.accessKey });
  }),
);
app.delete(
  '/api/admin/:id',
  wrap(async (req, res) => {
    const row = req.row;
    if (
      row.quoteId ||
      row.reviewId ||
      (row.orderId && row.kind !== 'review') ||
      row.status === 'Offered'
    )
      fail('Keep this linked record for order history. Withdraw offers before deleting them.', 409);
    await mongoose.connection.transaction(async (session) => {
      const result = await Record.deleteOne({ _id: row._id, __v: row.__v }, { session });
      if (!result.deletedCount) fail('Record changed. Refresh and try again.', 409);
      if (row.kind === 'review' && row.orderId)
        await Record.updateOne(
          { _id: row.orderId, reviewId: row._id },
          { $unset: { reviewId: 1 }, $inc: { __v: 1 } },
          { session },
        );
    });
    res.json({ ok: true });
  }),
);
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.publicMessage) return res.status(error.status).json({ error: error.publicMessage });
  if (error.name === 'VersionError' || error.code === 11000)
    return res.status(409).json({ error: 'This record changed. Refresh and try again.' });
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({ error: 'Check the record fields and try again.' });
  }
  // Never log connection strings, token contents or submitted form values.
  const failedAuth = error.code === 18 || /bad auth|authentication failed/i.test(error.message);
  const databaseError =
    failedAuth ||
    error.code === 'DB_CONFIG' ||
    /^(Mongo|Mongoose)/.test(error.name) ||
    /^(ENOTFOUND|ETIMEOUT|ESERVFAIL|ECONNREFUSED)$/.test(error.code);
  if (databaseError) {
    const reason = failedAuth
      ? 'DB_AUTH_FAILED'
      : error.code === 13
        ? 'DB_ACCESS_DENIED'
        : error.code === 'DB_CONFIG' || error.name === 'MongoParseError'
          ? 'DB_CONFIG'
          : 'DB_UNAVAILABLE';
    console.error('API_ERROR', reason, error.name);
    if (req.path === '/api/health') return res.status(503).json({ database: false, code: reason });
    return res
      .status(503)
      .json({ error: 'Service temporarily unavailable. Please try again later.' });
  }
  console.error('API_ERROR', error.name);
  res.status(error.status || 500).json({ error: 'Request could not be completed.' });
});
if (require.main === module && !process.env.VERCEL) app.listen(process.env.PORT || 3000);
module.exports = app;
