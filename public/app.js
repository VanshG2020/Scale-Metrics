theme();
const menu = $('menuToggle'),
  nav = $('mainNav'),
  form = $('contactForm'),
  F = form.elements;
menu.onclick = () => menu.setAttribute('aria-expanded', String(nav.classList.toggle('open')));
nav.onclick = () => {
  nav.classList.remove('open');
  menu.setAttribute('aria-expanded', 'false');
};
const icons = {
  'Search Engine Optimization': '⌕',
  'Social Media Marketing': '◎',
  'Content Marketing': '✳',
  'Paid Advertising': '↗',
  'Graphic Design': '◩',
  'Lead Generation': '⊕',
  'Email Marketing': '✉',
  'Marketing Analytics': '▥',
};
function updateKind() {
  const q = F.kind.value === 'quotation';
  $('quoteFields').hidden = !q;
  for (const input of $('quoteFields').querySelectorAll('input')) {
    input.disabled = !q;
    input.required = q;
  }
  F.service.required = q;
  F.service.options[0].text = q ? 'Choose a service' : 'Help me choose';
  form.querySelector('button').textContent = q ? 'Request quote ↗' : 'Send enquiry ↗';
}
F.kind.onchange = updateKind;
updateKind();
function choose(service, quote = false) {
  if (quote) F.kind.value = 'quotation';
  if (service && [...F.service.options].some((o) => o.value === service)) F.service.value = service;
  updateKind();
  form.scrollIntoView({ block: 'center' });
}
document.querySelectorAll('[data-quote]').forEach(
  (a) =>
    (a.onclick = (e) => {
      e.preventDefault();
      choose(null, true);
    }),
);
function catalog(rows) {
  const services = rows.filter((row) => row.kind === 'service');
  if (services.length) $('service').replaceChildren();
  for (const row of rows) {
    const title = el('h3', row.name),
      description = el('p', row.message);
    if (row.kind === 'service') {
      F.service.add(new Option(row.name, row.name));
      const card = el('article', undefined, 'service-card');
      card.append(
        el('span', icons[row.name] || '✦', 'service-icon'),
        title,
        description,
        button('Ask about this service ↗', () => choose(row.name), 'text-link'),
      );
      $('service').append(card);
    } else if (row.kind === 'portfolio') {
      const card = el('article', undefined, 'work-card');
      const visual = el('div', undefined, 'project-photo ' + (row.image || 'print'));
      visual.setAttribute('role', 'img');
      visual.setAttribute(
        'aria-label',
        {
          textiles: 'Handwoven patterned cushions',
          cycle: 'Blue bicycle in a repair shop',
          print: 'Block printed bird on paper',
        }[row.image] || 'Printmaking tools',
      );
      card.append(visual, title, description);
      for (const [key, label] of [
        ['objective', 'Objective'],
        ['result', 'Illustrative result'],
      ])
        if (row[key]) card.append(el('b', label), el('p', row[key]));
      $('portfolioCards').append(card);
    } else if (row.kind === 'review') {
      const card = el('article', undefined, 'testimonial');
      if (row.rating) {
        const stars = el('div', '★'.repeat(row.rating) + '☆'.repeat(5 - row.rating), 'stars');
        stars.setAttribute('aria-label', row.rating + ' of 5');
        card.append(stars);
      }
      card.append(description, title);
      $('review').append(card);
    }
  }
  if (!$('review').childElementCount) $('review').append(el('p', 'No published reviews yet.'));
  if (!$('portfolioCards').childElementCount)
    $('portfolioCards').append(el('p', 'More project examples coming soon.'));
  if (!services.length)
    $('catalogStatus').textContent = 'Showing standard services. Please send a general enquiry.';
}
api('/api/catalog')
  .then(catalog)
  .catch(() => {
    $('catalogStatus').textContent = 'Live service updates are unavailable. Try again later.';
    $('portfolioCards').textContent = 'Project examples are temporarily unavailable.';
    $('review').textContent = 'Reviews are temporarily unavailable.';
  });
form.onsubmit = async (e) => {
  e.preventDefault();
  const submit = form.querySelector('button');
  if (submit.disabled || !valid(form)) return;
  const result = $('result');
  submit.disabled = true;
  result.textContent = 'Sending…';
  const payload = Object.fromEntries(new FormData(form));
  try {
    const data = await api('/api/contact', 'POST', payload);
    if (!data.ok || (payload.kind === 'quotation' && !data.key))
      throw Error('Could not confirm. Please retry.');
    if (data.key) {
      const receipt = $('receipt'),
        open = el('a', 'View quotation ↗', 'button'),
        copy = button('Copy private link', () => copyLink(data.key, copy));
      open.href = privateLink(data.key);
      receipt.replaceChildren(
        el('h3', 'Your quotation request is in.'),
        el(
          'p',
          'Save this private link now. Anyone with it can view and accept your offer. No email is sent.',
        ),
        open,
        copy,
      );
      receipt.hidden = false;
      result.textContent = 'Request saved. Your private link is below.';
      receipt.scrollIntoView({ block: 'center' });
    } else result.textContent = 'Thanks! We received your enquiry.';
    form.reset();
    updateKind();
  } catch (err) {
    result.textContent = err.message + ' Your draft is still here.';
  } finally {
    submit.disabled = false;
  }
};
const topics = [
  [
    /seo|search visibility|organic|rank|traffic/i,
    'Search Engine Optimization',
    'Start with the pages people find in search. We can check keywords, titles and technical issues.',
  ],
  [
    /social|instagram|reel|smm|followers/i,
    'Social Media Marketing',
    'Try a posting calendar with short videos that answer questions from your audience.',
  ],
  [
    /content|blog|article|writing/i,
    'Content Marketing',
    'Turn common questions into articles and guides. Pick a topic your customers ask about often.',
  ],
  [
    /\b(ads?|ppc|paid|meta|google)\b/i,
    'Paid Advertising',
    'Use Google Ads to reach people actively searching, or Meta Ads for visual discovery. We can compare both.',
  ],
  [
    /design|logo|graphic|visual/i,
    'Graphic Design',
    'Create a consistent look across your brand materials, ads and social posts.',
  ],
  [
    /lead|sales|convert|conversion/i,
    'Lead Generation',
    'Connect a targeted landing page to a short enquiry form and measure qualified leads.',
  ],
  [
    /email|newsletter/i,
    'Email Marketing',
    'Plan an opt-in welcome series and track how many readers come back.',
  ],
  [
    /analytics|measure|report|dashboard/i,
    'Marketing Analytics',
    'Track visits, leads and orders by channel to see where your budget works best.',
  ],
];
const log = $('messages'),
  choices = $('choices');
function say(text, mine = false) {
  log.append(el('p', text, mine ? 'mine' : 'reply'));
  log.scrollTop = log.scrollHeight;
}
function options(suggestions) {
  choices.replaceChildren(...suggestions.map((s) => button(s, () => ask(s))));
}
function ask(question) {
  if (!question.trim()) return;
  say(question, true);
  const found = topics.find(([pattern]) => pattern.test(question));
  if (/order|track|review/i.test(question)) {
    say(
      'Use the private link saved with your quotation. Once your order is completed, the same page lets you leave a review.',
    );
  } else if (/quot|budget|price|pricing|cost/i.test(question)) {
    say('I’ve selected the quote form. Add your budget and timeline to get a tailored price.');
    choose(found?.[1], true);
  } else if (found) {
    say(found[1] + ' could fit. ' + found[2]);
    options(['Other options', 'Track an order']);
    choices.prepend(
      button('Quote for this service', () => {
        say('I’ve selected ' + found[1] + '. Finish the quotation form to request a price.');
        choose(found[1], true);
      }),
    );
    choices.append(button('Ask about this service', () => choose(found[1])));
    return;
  } else
    say(
      'Try a goal like “get more leads”, “rank on Google” or “measure my campaigns”. You can also ask for a quote.',
    );
  options(['Improve SEO', 'Social media', 'Paid ads', 'Get a quote', 'Track an order']);
}
say('What would you like to achieve? Pick a goal or type a question.');
options(['Improve SEO', 'Social media', 'Get more leads', 'Get a quote']);
$('ask').onsubmit = (e) => {
  e.preventDefault();
  const input = e.target.querySelector('input');
  ask(input.value);
  input.value = '';
};
