const mongoose = require('mongoose');
const { randomBytes } = require('node:crypto');
const kinds = ['enquiry', 'quotation', 'order', 'service', 'portfolio', 'review'];
const states = {
  enquiry: ['New', 'In progress', 'Completed'],
  quotation: ['New', 'In progress', 'Offered', 'Accepted', 'Completed'],
  order: ['New', 'In progress', 'Completed'],
  service: ['Draft', 'Published'],
  portfolio: ['Draft', 'Published'],
  review: ['Draft', 'Published'],
};
const short = (maxlength) => ({ type: String, trim: true, maxlength });
const ref = { type: mongoose.Schema.Types.ObjectId, ref: 'Record' };
const schema = new mongoose.Schema(
  {
    kind: { type: String, enum: kinds, required: true },
    name: { ...short(200), required: true },
    email: short(254),
    message: short(4000),
    status: { type: String, enum: [...new Set(Object.values(states).flat())], default: 'New' },
    company: short(120),
    service: short(200),
    budget: { type: Number, min: 1, max: 100000000 },
    timeline: short(80),
    amount: { type: Number, min: 1, max: 100000000 },
    proposal: short(1500),
    note: short(500),
    objective: short(350),
    result: short(350),
    image: { type: String, enum: ['textiles', 'cycle', 'print'] },
    rating: { type: Number, min: 1, max: 5 },
    quoteId: ref,
    orderId: ref,
    reviewId: ref,
    acceptedAt: Date,
    completedAt: Date,
    accessKey: { type: String, select: false, unique: true, sparse: true },
  },
  { timestamps: true, bufferCommands: false, optimisticConcurrency: true },
);
const Record = mongoose.models.Record || mongoose.model('Record', schema);
const newKey = () => randomBytes(32).toString('hex');
function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status, publicMessage: message });
}
function field(v, label, max, min = 1) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min || s.length > max)
    fail(label + ' must be ' + min + '–' + max + ' characters.');
  return s;
}
function number(v, label, max = 100000000) {
  if (!['number', 'string'].includes(typeof v) || !/^\d+$/.test(String(v)) || +v < 1 || +v > max)
    fail(label + ' must be a whole number from 1 to ' + max.toLocaleString('en-IN') + '.');
  return +v;
}
function email(v, optional = false) {
  const s = field(v, 'Email', 254, optional ? 0 : 1);
  if (s && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
    fail('Enter an email address such as name@example.com.');
  return s.toLowerCase();
}
function contact(b = {}) {
  const kind = b.kind ?? 'enquiry';
  if (!['quotation', 'enquiry'].includes(kind)) fail('Select enquiry or quotation.');
  const quote = kind === 'quotation';
  const d = {
    kind,
    name: field(b.name, 'Name', 200, 2),
    email: email(b.email),
    message: field(b.message, 'Message', 4000, 5),
    service: field(b.service, 'Service', 200, quote ? 1 : 0),
  };
  if (quote)
    Object.assign(d, {
      company: field(b.company, 'Company', 120),
      budget: number(b.budget, 'Budget'),
      timeline: field(b.timeline, 'Timeline', 80),
      accessKey: newKey(),
    });
  return d;
}

// Supply missing fields for the original fictional batch without rewriting any saved edits.
const projects = [
  [
    'textiles',
    'Help shoppers find cotton covers by size and weave.',
    '24% more visits from product searches in eight weeks.',
  ],
  [
    'cycle',
    'Bring local cyclists to the workshop with short repair lessons.',
    'Six reels generated 84 simulated service enquiries.',
  ],
  [
    'print',
    'Fill weekend printmaking workshops with two ad concepts.',
    '21 of 24 seats booked in the sample campaign.',
  ],
];
const services = [
  'Search Engine Optimization',
  'Social Media Marketing',
  'Paid Advertising',
  'Email Marketing',
  'Lead Generation',
  'Graphic Design',
  'Marketing Analytics',
  'Content Marketing',
];
function enrich(row) {
  const item = row.toObject ? row.toObject() : { ...row };
  const id = String(item._id);
  if (!id.startsWith('6b32a273dda7f6c420a1')) return item;
  const i = parseInt(id.slice(-4), 16);
  if (i >= 4 && i <= 23) {
    const j = i < 12 ? i - 4 : i < 18 ? i - 12 : i - 18;
    item.service ??= services[j];
    item.company ??= item.name.split(' · ')[i < 12 ? 1 : 0];
    if (i >= 12) {
      item.budget ??= [24000, 18000, 15000, 12000, 28000, 16500][j];
      item.timeline ??= ['4 weeks', '4 weeks', '3 weeks', '1 month', '5 weeks', '2 weeks'][j];
      if (i >= 18) item.amount ??= item.budget;
    }
  }
  if (i >= 24 && i <= 26) {
    const [image, objective, result] = projects[i - 24];
    item.image ??= image;
    item.objective ??= objective;
    item.result ??= result;
  }
  if (i >= 27 && i <= 29) item.rating ??= [5, 4, 5][i - 27];
  return item;
}
function adminData(b = {}, old) {
  const kind = old?.kind || b.kind;
  if (!kinds.includes(kind)) fail('Choose a valid module.');
  const status = b.status ?? old?.status ?? states[kind][0];
  if (!states[kind].includes(status)) fail('Choose a valid status for this module.');
  if (kind === 'quotation' && ['Offered', 'Accepted'].includes(old?.status))
    fail('Withdraw the offer before editing. Accepted quotes are final.', 409);
  if (kind === 'quotation' && ['Offered', 'Accepted'].includes(status))
    fail('Use the offer and acceptance actions.', 409);
  if (kind === 'quotation' && status === 'Completed' && old?.status !== 'Completed')
    fail('A quotation must be accepted before it becomes an order.');
  if (old?.quoteId) {
    if (old.status === 'Completed' && status !== 'Completed')
      fail('A fulfilled order cannot be reopened.', 409);
    return {
      status,
      note: field(b.note, 'Progress note', 500, 0),
      completedAt: status === 'Completed' ? old.completedAt || new Date() : undefined,
    };
  }
  const d = {
    status,
    kind,
    name: field(b.name, 'Name or title', 200),
    message: field(b.message, 'Details', 4000),
  };
  if (['quotation', 'order', 'enquiry'].includes(kind)) {
    d.email = email(b.email, kind !== 'quotation');
    d.service = field(b.service, 'Service', 200, kind === 'enquiry' ? 0 : 1);
    d.company = field(b.company, 'Company', 120, kind === 'enquiry' ? 0 : 1);
  }
  if (kind === 'quotation' || kind === 'order') {
    d.timeline = field(b.timeline, 'Timeline', 80);
    if (kind === 'quotation') {
      d.budget = number(b.budget, 'Budget');
      if (!old?.accessKey && status !== 'Completed') d.accessKey = newKey();
    } else {
      d.amount = number(b.amount, 'Order amount');
      d.note = field(b.note, 'Progress note', 500, 0);
      if (old?.reviewId && status !== 'Completed') fail('This order already has a review.', 409);
      d.completedAt = status === 'Completed' ? old?.completedAt || new Date() : undefined;
    }
  }
  if (kind === 'portfolio') {
    d.objective = field(b.objective, 'Objective', 350);
    d.result = field(b.result, 'Illustrative result', 350);
    if (!['textiles', 'cycle', 'print'].includes(b.image)) fail('Select a project image.');
    d.image = b.image;
  }
  if (kind === 'review') d.rating = number(b.rating, 'Rating', 5);
  return d;
}
module.exports = { Record, newKey, contact, enrich, field, number, adminData, fail };
