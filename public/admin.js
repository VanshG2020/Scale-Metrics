const $=id=>document.getElementById(id);let editId=null,rows=[];const kinds=['enquiry','quotation','order','service','portfolio','review'];
async function api(url,method='GET',body){const r=await fetch(url,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const data=await r.json().catch(()=>({}));if (!r.ok) {
  const error = Error(data.error || 'Request failed (HTTP ' + r.status + ')');
  error.status = r.status;
  if (r.status === 401 && url.startsWith('/api/admin')) showLogin('Your session expired. Sign in again.');
  throw error;
}return data}
function showLogin(message=''){$('login').hidden=false;$('panel').hidden=true;$('loginNotice').textContent=message}
function showPanel(user){$('login').hidden=true;$('panel').hidden=false;$('welcome').textContent='Signed in as '+user.email}
window.handleGoogleCredential=async response=>{try{const user=await api('/api/auth/google','POST',{credential:response.credential});showPanel(user);await load()}catch(e){showLogin(e.message)}};
function renderStats(){$('stats').replaceChildren();for(const k of kinds){const d=document.createElement('div');d.className='card';const label=document.createElement('div');label.className='text-sm capitalize';label.textContent=k;const value=document.createElement('div');value.className='text-2xl font-bold';value.textContent=rows.filter(r=>r.kind===k).length;d.append(label,value);$('stats').append(d)}}
function render(){const body=$('records');body.replaceChildren();const q=$('search').value.toLowerCase(),kind=$('filter').value,status=$('statusFilter').value;const visible=rows.filter(r=>(!kind||r.kind===kind)&&(!status||r.status===status)&&[r.name,r.email,r.message,r.kind].join(' ').toLowerCase().includes(q));$('empty').hidden=visible.length>0;for(const r of visible){const tr=document.createElement('tr');tr.className='border-t';for(const value of [r.kind,r.name,r.message||r.email||'—',r.status]){const td=document.createElement('td');td.className='p-2 align-top';td.textContent=value;tr.append(td)}const actions=document.createElement('td');actions.className='p-2 whitespace-nowrap';const edit=document.createElement('button');edit.textContent='Edit';edit.className='underline mr-3';edit.onclick=()=>fill(r);const del=document.createElement('button');del.textContent='Delete';del.className='underline';del.onclick=async()=>{if(!confirm('Delete this record permanently?'))return;try{await api('/api/admin/'+r._id,'DELETE');$('notice').textContent='Deleted';await load()}catch(e){$('notice').textContent=e.message}};actions.append(edit,del);tr.append(actions);body.append(tr)}}
function fill(r){editId=r._id;const f=$('editor');f.elements.kind.disabled=true;for(const k of ['kind','status','name','email','message'])f.elements[k].value=r[k]||'';f.scrollIntoView({behavior:'smooth',block:'center'});$('notice').textContent='Editing '+r.name}
function reset(){editId=null;$('editor').elements.kind.disabled=false;$('editor').reset();$('notice').textContent=''}
async function load(){rows=await api('/api/admin');renderStats();render()}
$('editor').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,payload=Object.fromEntries(new FormData(f));try{await api('/api/admin'+(editId?'/'+editId:''),editId?'PUT':'POST',payload);reset();$('notice').textContent='Saved successfully';await load()}catch(err){$('notice').textContent=err.message}};
$('cancel').onclick=reset;$('filter').onchange=render;$('statusFilter').onchange=render;$('search').oninput=render;
$('logout').onclick=async()=>{try{await api('/api/logout','POST');location.reload()}catch(e){$('notice').textContent=e.message}};
async function start() {
  try {
    const config = await api('/api/config');
    if (!config.adminConfigured || !config.googleClientId) {
      return showLogin('Administrator sign-in is not configured for this deployment yet.');
    }
    const id = window.google?.accounts?.id;
    if (id) {
      id.initialize({ client_id: config.googleClientId, callback: window.handleGoogleCredential });
      id.renderButton($('googleButton'), { theme: 'outline', size: 'large', text: 'signin_with', shape: 'rectangular' });
    }
    try {
      const user = await api('/api/auth/me');
      await load();
      showPanel(user);
    } catch (error) {
      if (error.status !== 401) throw error;
      showLogin(id ? '' : 'Google sign-in could not load. Please reload the page.');
    }
  } catch (error) {
    showLogin(error.message);
  }
}
start();
