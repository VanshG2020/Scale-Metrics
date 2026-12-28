const $=id=>document.getElementById(id);
const root=document.documentElement;
const savedTheme=localStorage.getItem('scale-theme');
root.dataset.theme=savedTheme||'light';
$('theme').addEventListener('click',()=>{const next=root.dataset.theme==='dark'?'light':'dark';root.dataset.theme=next;localStorage.setItem('scale-theme',next)});
const menu=$('menuToggle'),nav=$('mainNav');
menu.addEventListener('click',()=>{const open=nav.classList.toggle('open');menu.setAttribute('aria-expanded',String(open))});
nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{nav.classList.remove('open');menu.setAttribute('aria-expanded','false')}));
$('faq').addEventListener('change',e=>{const answers={seo:'SEO helps improve how your business appears in relevant organic search results. We can start with keywords, content and technical basics.',social:'Social media marketing builds a consistent brand voice and gives your audience reasons to engage.',content:'Content marketing turns useful ideas into articles, posts and resources that help your audience make decisions.',ads:'Paid campaigns on Google and Meta can help you reach defined audiences. A good plan starts with the goal, audience and budget.',quote:'Choose “Request a quotation” in the form and describe the services you are considering.'};$('answer').textContent=answers[e.target.value]||'Choose an option and I’ll point you in the right direction.'});
$('contactForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type=submit]');
  const result = $('result');
  if (button.disabled) return;
  button.disabled = true;
  result.textContent = 'Sending your message…';
  try {
    const response = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form)))
    });
    const payload = await response.json().catch(() => ({}));
    if (response.status === 201 && payload.ok === true) {
      result.textContent = 'Your message has been received. Thank you for contacting Scale Metrics.';
      form.reset();
    } else if (response.status === 400) {
      result.textContent = payload.error || 'Check your details and try again.';
    } else if (response.status === 429) {
      result.textContent = 'Too many messages. Please wait a few minutes before trying again.';
    } else {
      result.textContent = 'We couldn’t confirm delivery. Your message is still here. Please try again later.';
    }
  } catch {
    result.textContent = 'We couldn’t confirm delivery. Check your connection and try again.';
  } finally {
    button.disabled = false;
  }
});
async function loadCatalog(){const status=$('catalogStatus');try{const response=await fetch('/api/catalog');if(!response.ok)throw new Error();const rows=await response.json();$('service').replaceChildren();for(const row of rows){const card=document.createElement('article');card.className=row.kind==='service'?'service-card':'work-card';const title=document.createElement('h3'),description=document.createElement('p');title.textContent=row.name;description.textContent=row.message||'';if(row.kind==='service'){const icon=document.createElement('span');icon.className='service-icon';icon.textContent=({'Search Engine Optimization':'⌕','Social Media Marketing':'◎','Content Marketing':'✳','Paid Advertising':'↗'})[row.name]||'✦';card.append(icon,title,description);const link=document.createElement('a');link.className='text-link';link.href='#contact';link.textContent='Ask about this service ↗';link.addEventListener('click',()=>{$('contactForm').elements.message.value='I would like to know more about '+row.name+'.'});card.append(link);$('service').append(card)}else if(row.kind==='portfolio'){const tag=document.createElement('span');tag.textContent='ADMIN-PUBLISHED';card.append(tag,title,description);$('portfolioCards').append(card)}else if(row.kind==='review'){card.className='review-note';const tag=document.createElement('span');tag.textContent='FEEDBACK';card.append(tag,title,description);$('review').replaceChildren(card)}}}catch{$('catalogStatus').textContent='Live updates are unavailable. Showing our standard services.'}}
loadCatalog();