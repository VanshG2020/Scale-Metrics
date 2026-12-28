theme();
const titles = {
  all: 'Overview',
  enquiry: 'Enquiries',
  quotation: 'Quotations',
  order: 'Orders',
  service: 'Services',
  portfolio: 'Portfolio',
  review: 'Reviews',
};
const icons = [
  'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  'M3 4H21V17H9L4 21V17H3Z M7 9H17 M7 12H13',
  'M6 2H16L20 6V22H6Z M10 10H16 M10 14H16 M10 18H14',
  'M3 7L12 3L21 7V18L12 22L3 18Z M3 7L12 11L21 7 M12 11V22',
  'M12 2L22 8L12 14L2 8Z M2 13L12 19L22 13',
  'M2 6H22V21H2Z M8 6V3H16V6 M2 11L12 14L22 11',
  'M12 2L15 9L22 10L17 15L18 22L12 18L6 22L7 15L2 10L9 9Z',
];
const states = {
  enquiry: ['New', 'In progress', 'Completed'],
  quotation: ['New', 'In progress', 'Offered', 'Accepted', 'Completed'],
  order: ['New', 'In progress', 'Completed'],
  service: ['Draft', 'Published'],
  portfolio: ['Draft', 'Published'],
  review: ['Draft', 'Published'],
};
let rows = [],
  kind = 'all',
  page = 0;
const notice = $('notice'),
  drawer = $('drawer'),
  editor = $('editor'),
  statusFilter = $('statusFilter');
const label = (k) => k[0].toUpperCase() + k.slice(1);
const records = (k) => rows.filter((r) => k === 'all' || r.kind === k);
function signIn(message = '') {
  $('login').hidden = false;
  $('panel').hidden = true;
  $('loginNotice').textContent = message;
  if (drawer.open) drawer.close();
}
function problem(error) {
  if (error.status === 401) {
    signIn('Please sign in again.');
    return;
  }
  if (drawer.open) $('warning').textContent = error.message;
  else {
    notice.textContent = error.message;
    notice.scrollIntoView({ block: 'nearest' });
  }
}
async function load(message = '') {
  rows = await api('/api/admin');
  render();
  notice.textContent = message;
}
async function signedIn(user) {
  await load();
  $('welcome').textContent = user.email;
  $('login').hidden = true;
  $('panel').hidden = false;
}
async function start() {
  try {
    const config = await api('/api/config');
    if (!config.adminConfigured) return signIn('Administrator sign-in is not configured.');
    const googleId = window.google?.accounts?.id;
    if (googleId) {
      googleId.initialize({
        client_id: config.googleClientId,
        callback: async (r) => {
          try {
            await signedIn(await api('/api/auth/google', 'POST', { credential: r.credential }));
          } catch (error) {
            signIn(error.message);
          }
        },
      });
      googleId.renderButton($('googleButton'), {
        theme: 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'rectangular',
      });
    }
    try {
      await signedIn(await api('/api/auth/me'));
    } catch (err) {
      if (err.status !== 401) throw err;
      signIn(googleId ? '' : 'Google sign-in could not load. Refresh the page.');
    }
  } catch (err) {
    signIn(err.message);
  }
}
$('logout').onclick = async () => {
  try {
    await api('/api/logout', 'POST', {});
    location.replace('/admin.html');
  } catch (err) {
    problem(err);
  }
};
function matchesStatus(row, s) {
  return s === 'Open'
    ? ['New', 'In progress', 'Offered'].includes(row.status)
    : !s || row.status === s;
}
function change(next, status = '') {
  kind = next;
  page = 0;
  $('search').value = '';
  notice.textContent = '';
  statusFilter.replaceChildren(new Option('All statuses', ''));
  if (kind === 'quotation') statusFilter.add(new Option('Open quotes', 'Open'));
  for (const s of states[kind] || new Set(Object.values(states).flat()))
    statusFilter.add(new Option(s, s));
  statusFilter.value = status;
  render();
}
function render() {
  $('pageTitle').textContent = titles[kind];
  $('tableTitle').textContent = kind === 'all' ? 'Recent activity' : titles[kind] + ' records';
  $('overview').hidden = kind !== 'all';
  $('side').replaceChildren();
  for (const [index, k] of Object.keys(titles).entries()) {
    const b = button(
      titles[k],
      () => {
        change(k);
        window.scrollTo(0, 0);
      },
      kind === k ? 'active' : '',
    );
    if (kind === k) b.setAttribute('aria-current', 'page');
    // Static line icons only. Record values are rendered as text.
    b.insertAdjacentHTML(
      'afterbegin',
      '<svg aria-hidden="true" width="18" height="18" stroke="currentColor" fill="none" viewBox="0 0 24 24" stroke-width="1.6" stroke-linejoin="round"><path d="' +
        icons[index] +
        '"/></svg>',
    );
    if (k !== 'all') b.append(el('span', records(k).length));
    $('side').append(b);
  }
  if (kind === 'all') charts();
  renderTable();
  $('side').querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function charts() {
  $('stats').replaceChildren();
  for (const [name, k, s] of [
    ['New enquiries', 'enquiry', 'New'],
    ['Open quotes', 'quotation', 'Open'],
    ['Completed orders', 'order', 'Completed'],
    ['Pending reviews', 'review', 'Draft'],
  ]) {
    const filtered = records(k).filter((r) => matchesStatus(r, s));
    const b = button(name, () => change(k, s), '');
    b.append(el('b', filtered.length));
    $('stats').append(b);
  }
  const leads = rows.filter((r) => ['enquiry', 'quotation'].includes(r.kind));
  const now = new Date(),
    months = Array.from(
      { length: 6 },
      (_, i) => new Date(now.getFullYear(), now.getMonth() - 5 + i, 1),
    );
  const counts = months.map((m) =>
    ['enquiry', 'quotation'].map(
      (k) =>
        leads.filter((r) => {
          const d = new Date(r.createdAt);
          return (
            r.kind === k && d.getMonth() === m.getMonth() && d.getFullYear() === m.getFullYear()
          );
        }).length,
    ),
  );
  const max = Math.max(1, ...counts.flat());
  $('monthly').replaceChildren();
  months.forEach((m, i) => {
    const col = el('div', undefined, 'month'),
      text = m.toLocaleString('en-GB', { month: 'short' });
    const detail =
      text +
      ' ' +
      m.getFullYear() +
      ', ' +
      counts[i][0] +
      ' enquiries, ' +
      counts[i][1] +
      ' quotations';
    col.setAttribute('aria-label', detail);
    col.title = detail;
    for (const n of counts[i]) {
      const bar = el('span');
      bar.style.height = Math.max(2, (n * 113) / max) + 'px';
      bar.append(el('small', n));
      col.append(bar);
    }
    col.append(el('label', text));
    $('monthly').append(col);
  });
  const totals = new Map();
  for (const r of leads) if (r.service) totals.set(r.service, (totals.get(r.service) || 0) + 1);
  const top = [...totals].sort((a, b) => b[1] - a[1]).slice(0, 5);
  $('popular').replaceChildren();
  for (const [name, n] of top) {
    const line = el('div', name, 'rank'),
      bar = el('div', undefined, 'bar'),
      fill = el('i');
    line.append(el('b', n));
    fill.style.width = (100 * n) / top[0][1] + '%';
    bar.append(fill);
    $('popular').append(line, bar);
  }
  if (!top.length) $('popular').textContent = 'Service selections will appear here.';
}
function badge(status) {
  return el(
    'span',
    status,
    'badge ' +
      (['Completed', 'Published', 'Accepted'].includes(status)
        ? 'ok'
        : ['Draft', 'Offered'].includes(status)
          ? 'wait'
          : ''),
  );
}
async function run(task) {
  try {
    await task();
  } catch (err) {
    problem(err);
  }
}
function actions(row) {
  const box = el('div', undefined, 'actions'),
    url = '/api/admin/' + row._id;
  const act = (text, fn, cls = '') => box.append(button(text, () => run(fn), cls));
  const offered = row.kind === 'quotation' && row.status === 'Offered';
  const linked = row.kind === 'quotation' && row.orderId;
  act(offered || linked ? 'View' : 'Edit', () => openEditor(row));
  if (row.kind === 'quotation' && ['New', 'In progress'].includes(row.status))
    act('Prepare offer', () => openEditor(row, true));
  if (offered)
    act('Withdraw', async () => {
      if (confirm('Withdraw this offer before revising it?')) {
        await api(url + '/withdraw', 'POST', { revision: row.updatedAt });
        await load('Offer withdrawn.');
      }
    });
  if (row.kind === 'order' || (row.kind === 'quotation' && row.status !== 'Completed')) {
    act('Client link', async () => {
      const { key } = await api(url + '/link', 'POST', {});
      const a = el('a', 'Open client page ↗', 'text-link');
      a.href = privateLink(key);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      const copy = button('Copy private link', () => copyLink(key, copy));
      openModal(
        'Private client link',
        'Only share with the customer. Anyone with the link can act on this request.',
      );
      $('context').append(el('br'), a, el('br'), copy);
    });
  }
  if (linked) act('View order', () => openEditor(rows.find((r) => r._id === row.orderId)));
  if (['review', 'portfolio', 'service'].includes(row.kind)) {
    const publish = row.status !== 'Published';
    act(publish ? 'Publish' : 'Hide', async () => {
      if (publish && !confirm('Publish this item on the public website?')) return;
      await api(url, 'PUT', {
        ...row,
        revision: row.updatedAt,
        status: publish ? 'Published' : 'Draft',
      });
      await load(publish ? 'Published to the website.' : 'Moved to drafts.');
    });
  }
  if (!offered && !linked && !row.quoteId && !row.reviewId)
    act(
      'Delete',
      async () => {
        if (confirm('Delete ' + row.name + ' permanently?')) {
          await api(url, 'DELETE', { revision: row.updatedAt });
          await load('Record deleted.');
        }
      },
      'delete',
    );
  return box;
}
function renderTable() {
  const q = $('search').value.trim().toLowerCase();
  const visible = records(kind).filter(
    (r) =>
      matchesStatus(r, statusFilter.value) &&
      [r.name, r.email, r.kind, r.company, r.service, r.message, r.status, r._id]
        .join(' ')
        .toLowerCase()
        .includes(q),
  );
  const target = $('records'),
    head = el('div', undefined, 'line heading');
  for (const s of ['Name / module', 'Details', 'Status', 'Actions']) head.append(el('div', s));
  target.replaceChildren(head);
  const size = 8;
  page = Math.min(page, Math.max(0, Math.ceil(visible.length / size) - 1));
  const start = page * size;
  for (const row of visible.slice(start, start + size)) {
    const line = el('div', undefined, 'line'),
      who = el('div'),
      detail = el('div'),
      status = el('div');
    who.append(
      el('b', row.name),
      el(
        'p',
        label(row.kind) +
          ' · ' +
          new Date(row.createdAt).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          }),
      ),
    );
    const summary = [
      row.service,
      row.amount ? rupees(row.amount) : row.budget ? 'Budget ' + rupees(row.budget) : '',
      row.rating ? '★ ' + row.rating + '/5' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (summary) detail.append(el('strong', summary));
    detail.append(el('p', row.message));
    status.append(badge(row.status));
    line.append(who, detail, status, actions(row));
    target.append(line);
  }
  if (!visible.length) target.append(el('p', 'No matching records.', 'no-data'));
  $('count').textContent =
    (visible.length ? start + 1 : 0) +
    '–' +
    Math.min(start + size, visible.length) +
    ' of ' +
    visible.length;
  $('prev').disabled = !page;
  $('next').disabled = start + size >= visible.length;
}
$('reload').onclick = () => run(() => load('Data refreshed.'));
$('prev').onclick = () => {
  page--;
  renderTable();
};
$('next').onclick = () => {
  page++;
  renderTable();
};
$('search').oninput = statusFilter.onchange = () => {
  page = 0;
  renderTable();
};
$('new').onclick = () => openEditor(null);
$('close').onclick = () => drawer.close();
function openModal(title, context = '') {
  $('dialogTitle').textContent = title;
  $('context').textContent = context;
  $('inputs').replaceChildren();
  $('warning').textContent = '';
  editor.hidden = true;
  if (!drawer.open) drawer.showModal();
  drawer.scrollTop = 0;
}
function openEditor(row, offer = false) {
  const k = row?.kind || (kind === 'all' ? 'enquiry' : kind);
  const fixedQuote = k === 'quotation' && ['Offered', 'Accepted'].includes(row?.status);
  const lockedReview = k === 'review' && row?.orderId;
  const linked = k === 'order' && row?.quoteId;
  const info = row
    ? [
        row.company,
        row.email,
        row.service,
        row.timeline,
        row.budget ? 'Budget ' + rupees(row.budget) : '',
        row.amount ? 'Price ' + rupees(row.amount) : '',
        row.message,
        row.proposal,
      ]
        .filter(Boolean)
        .join('\n')
    : '';
  openModal(offer ? 'Prepare quotation' : (row ? 'Manage ' : 'Add ') + k, info);
  if (fixedQuote) return;
  editor.hidden = false;
  const submit = editor.querySelector('button[type=submit]');
  submit.textContent = offer ? 'Make offer available' : 'Save record';
  submit.disabled = false;
  const input = (name, title, type = 'text', required = true, cap = 200, options = []) => {
    const label = el('label', title),
      i = el(type === 'textarea' || type === 'select' ? type : 'input');
    i.name = name;
    i.required = required;
    if (type === 'select') {
      for (const o of options) i.add(new Option(o, o));
      if (row?.[name] !== undefined) i.value = row[name];
    } else {
      if (type === 'textarea') i.rows = 4;
      else i.type = type;
      if (type === 'number') {
        i.min = 1;
        i.max = cap;
        i.step = 1;
      } else i.maxLength = cap;
      i.value = row?.[name] ?? '';
    }
    label.append(i);
    $('inputs').append(label);
    return i;
  };
  if (!row && kind === 'all') {
    const selector = input('kind', 'Module', 'select', true, 0, Object.keys(states));
    selector.onchange = () => {
      change(selector.value);
      openEditor(null);
    };
  }
  if (offer) {
    input('amount', 'Quoted amount (₹)', 'number', true, 100000000);
    input('proposal', 'Scope and deliverables', 'textarea', true, 1500).minLength = 5;
  } else {
    const allowed =
      k === 'quotation'
        ? row?.status === 'Completed'
          ? ['Completed']
          : ['New', 'In progress']
        : states[k];
    input('status', 'Status', 'select', true, 0, allowed);
    if (!linked && !lockedReview) {
      input('name', k === 'portfolio' || k === 'service' ? 'Title' : 'Name');
      if (['enquiry', 'quotation', 'order'].includes(k)) {
        const must = k !== 'enquiry';
        input('email', 'Contact email', 'email', k === 'quotation', 254);
        input('company', 'Company or project', 'text', must, 120);
        const choices = [
          ...new Set([...records('service').map((s) => s.name), row?.service].filter(Boolean)),
        ];
        input('service', 'Service', 'select', must, 0, ['', ...choices]);
        if (must) {
          input('timeline', 'Timeline', 'text', true, 80);
          input(
            k === 'order' ? 'amount' : 'budget',
            k === 'order' ? 'Order value (₹)' : 'Budget (₹)',
            'number',
            true,
            100000000,
          );
        }
      }
      input(
        'message',
        k === 'review' ? 'Review' : 'Description or requirements',
        'textarea',
        true,
        4000,
      );
      if (k === 'portfolio') {
        input('image', 'Project photo', 'select', true, 0, ['textiles', 'cycle', 'print']);
        input('objective', 'Objective', 'textarea', true, 350);
        input('result', 'Illustrative result', 'textarea', true, 350);
      }
      if (k === 'review') input('rating', 'Star rating (1–5)', 'number', true, 5);
    }
    if (k === 'order') input('note', 'Progress note visible to the client', 'textarea', false, 500);
  }
  editor.onsubmit = async (e) => {
    e.preventDefault();
    if (!valid(editor) || submit.disabled) return;
    const payload = {
      ...Object.fromEntries(new FormData(editor)),
      kind: k,
      revision: row?.updatedAt,
    };
    if (lockedReview)
      Object.assign(payload, { name: row.name, rating: row.rating, message: row.message });
    submit.disabled = true;
    try {
      await api(
        '/api/admin' + (row ? '/' + row._id : '') + (offer ? '/offer' : ''),
        offer || !row ? 'POST' : 'PUT',
        payload,
      );
      drawer.close();
      await load(offer ? 'Offer available on the private client link.' : 'Saved successfully.');
    } catch (err) {
      problem(err);
    } finally {
      submit.disabled = false;
    }
  };
}
change('all');
start();
