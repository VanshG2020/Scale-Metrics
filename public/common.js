const $ = (id) => document.getElementById(id);
function el(tag, txt, cls) {
  const node = document.createElement(tag);
  if (txt !== undefined) node.textContent = txt;
  if (cls) node.className = cls;
  return node;
}
function button(label, fn, cls = 'soft') {
  const b = el('button', label, cls);
  b.type = 'button';
  b.onclick = fn;
  return b;
}
const rupees = (n) => '₹' + Number(n).toLocaleString('en-IN');
async function api(url, method = 'GET', body) {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json)
    throw Object.assign(
      new Error(json?.error || 'Unable to complete this request. Please retry.'),
      { status: res.status },
    );
  return json;
}
function valid(form) {
  for (const input of form.elements) {
    if (!input.willValidate) continue;
    input.setCustomValidity('');
    const v = input.value.trim();
    if (input.required && !v) input.setCustomValidity('Please complete this field.');
    else if (v && input.minLength > 0 && v.length < input.minLength)
      input.setCustomValidity('Enter at least ' + input.minLength + ' characters.');
    else if (input.type === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
      input.setCustomValidity('Enter a complete email address.');
    input.oninput = () => input.setCustomValidity('');
  }
  return form.reportValidity();
}
function theme() {
  const root = document.documentElement;
  const set = (t) => {
    root.dataset.theme = t;
    $('theme')?.setAttribute('aria-pressed', String(t === 'dark'));
  };
  try {
    set(localStorage.getItem('scale-theme') === 'dark' ? 'dark' : 'light');
  } catch {
    set('light');
  }
  $('theme')?.addEventListener('click', () => {
    set(root.dataset.theme === 'dark' ? 'light' : 'dark');
    try {
      localStorage.setItem('scale-theme', root.dataset.theme);
    } catch {}
  });
}
function privateLink(key) {
  return location.origin + '/track.html#' + key;
}
async function copyLink(key, target) {
  try {
    await navigator.clipboard.writeText(privateLink(key));
    target.textContent = 'Link copied';
  } catch {
    window.prompt('Copy this private link and keep it safe.', privateLink(key));
  }
}
