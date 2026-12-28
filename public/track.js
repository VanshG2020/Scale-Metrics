theme();
const key = location.hash.slice(1),
  notice = $('notice'),
  details = $('details');
const post = (path, data = {}) => api('/api/track' + path, 'POST', { key, ...data });
$('copy').onclick = () => copyLink(key, $('copy'));
$('refresh').onclick = () => show();
window.addEventListener('hashchange', () => location.reload());
let rating = 0;
for (let score = 1; score <= 5; score++) {
  const star = button(
    '☆',
    () => {
      rating = score;
      [...$('stars').children].forEach((node, i) => {
        node.textContent = i < score ? '★' : '☆';
        node.setAttribute('aria-pressed', String(i === score - 1));
      });
    },
    'star',
  );
  star.setAttribute('aria-label', score + ' stars');
  $('stars').append(star);
}
async function submit(b, path, data) {
  b.disabled = true;
  notice.textContent = 'Saving…';
  try {
    await post(path, data);
    await show();
  } catch (err) {
    notice.textContent = err.message;
    notice.scrollIntoView({ block: 'nearest' });
  } finally {
    b.disabled = false;
  }
}
async function show() {
  notice.textContent = 'Loading…';
  details.replaceChildren();
  $('feedback').hidden = true;
  $('progress').replaceChildren();
  if (!/^[a-f0-9]{64}$/.test(key)) {
    $('copy').hidden = true;
    notice.textContent = 'Open the full link provided with your quote.';
    return;
  }
  try {
    const r = await post('');
    const step = r.order
      ? r.status === 'Completed'
        ? 4
        : r.status === 'In progress'
          ? 3
          : 2
      : r.offered
        ? 1
        : 0;
    ['Requested', 'Offered', 'Accepted', 'In progress', 'Completed'].forEach((s, i) =>
      $('progress').append(el('span', s, i <= step ? 'done' : '')),
    );
    const title = el('h2', r.service || 'Project request');
    details.append(el('p', (r.order ? 'ORDER ' : 'REQUEST ') + r.reference, 'eyebrow'), title);
    const fields = [
      ['Company', r.company],
      ['Status', r.order && r.status === 'New' ? 'Accepted · awaiting start' : r.status],
      ['Timeline', r.timeline],
      ['Budget', r.budget && rupees(r.budget)],
      ['Quoted price', r.amount && rupees(r.amount)],
    ];
    for (const [label, value] of fields)
      if (value) {
        const p = el('div', undefined, 'pair');
        p.append(el('span', label), el('b', value));
        details.append(p);
      }
    if (r.proposal) details.append(el('h3', 'Scope of work'), el('p', r.proposal));
    if (r.note) details.append(el('h3', 'Latest update'), el('p', r.note));
    if (r.offered) {
      const accept = button(
        'Accept quote · ' + rupees(r.amount),
        () => {
          if (confirm('Accept this quotation and create an order? No payment is taken.'))
            submit(accept, '/accept', { revision: r.revision });
        },
        'button',
      );
      details.append(
        el('p', 'Accepting creates an order for this scope. No payment is taken.'),
        accept,
      );
    } else if (!r.order)
      details.append(el('p', 'Your request is with the team. Return here to see your offer.'));
    if (step === 4) {
      if (r.review)
        details.append(
          el(
            'p',
            r.review === 'Published'
              ? 'Your review has been published.'
              : 'Thanks! Your review is awaiting approval.',
          ),
        );
      else $('feedback').hidden = false;
    }
    notice.textContent = '';
  } catch (err) {
    notice.textContent = err.message;
  }
}
$('feedback').onsubmit = (e) => {
  e.preventDefault();
  if (!rating) {
    notice.textContent = 'Choose a star rating first.';
    $('stars').firstChild.focus();
    return;
  }
  if (valid(e.target))
    submit(e.submitter, '/review', { ...Object.fromEntries(new FormData(e.target)), rating });
};
show();
