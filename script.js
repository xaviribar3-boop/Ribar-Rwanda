const SERVICES = ['Screen replacement','Battery replacement','Charging port','Water damage','Software and virus removal','Keyboard repair','Data recovery'];
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => Number(n).toLocaleString('en-US') + ' RWF';
const phoneNum = p => String(p).replace(/\D/g, '').replace(/^0/, '250');
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/* ---------- Online database ---------- */
const sb = supabase.createClient('https://ggrldzoumonkovhvsjjk.supabase.co', 'sb_publishable_exXAkjHLwZa3jXpAr5LuDw_MFPfAHZ4');
const siteURL = location.origin + location.pathname;
const linkError = new URLSearchParams(location.hash.slice(1)).get('error_description');
let recovering = false;
sb.auth.onAuthStateChange(event => {
  if (event !== 'PASSWORD_RECOVERY') return;
  recovering = true;
  setTimeout(async () => { location.hash = 'tech'; await load(); route(); });
});
let db = {techs: [], bookings: [], messages: [], reviews: [], user: null};

async function load() {
  const {data: {session}} = await sb.auth.getSession();
  const user = session?.user || null;
  const get = async table => {
    const {data, error} = await sb.from(table).select('*');
    if (error) toast(error.message);
    return data || [];
  };
  const [techs, reviews, bookings, messages] = await Promise.all(
    [get('technicians'), get('reviews'), user ? get('bookings') : [], user ? get('messages') : []]);
  techs.forEach(t => {
    t.phone = phoneNum(t.phone);
    t.prices = Object.fromEntries(SERVICES.filter(x => t.prices[x]).map(x => [x, Number(t.prices[x])]));
    t.reviews = reviews.filter(r => r.tech === t.id);
  });
  bookings.forEach(b => b.time = b.time.slice(0, 5));
  const admin = user ? (await sb.rpc('is_admin')).data === true : false;
  const payments = admin ? await get('payments') : [];
  db = {techs, reviews, bookings, messages, user, admin, payments};
  setupAlerts();
}

/* Runs a database change and shows any problem */
async function run(query) {
  const {error} = await query;
  if (error) toast(error.message);
  return !error;
}
const needLogin = () => {
  if (db.user) return false;
  if ($('#dlg').open) $('#dlg').close();
  location.hash = 'tech'; toast('Sign in or create an account first.');
  return true;
};

const picked = new Set();
const tech = id => db.techs.find(t => t.id === id);
const rating = t => t.reviews.length ? t.reviews.reduce((a, r) => a + r.stars, 0) / t.reviews.length : 0;
const stars = t => t.reviews.length ? `<span class="stars">★ ${rating(t).toFixed(1)} (${t.reviews.length})</span>` : '<span class="muted">No reviews yet</span>';
const badge = t => t.verified ? '<span class="badge ok">Verified</span>' : '<span class="badge">Not yet verified</span>';
const price = t => { const s = $('#service').value; return s ? t.prices[s] : Math.min(...Object.values(t.prices)); };
const head = t => `<div class="who">${t.photo ? `<img class="avatar" src="${esc(t.photo)}" alt="Photo of ${esc(t.name)}">` : `<div class="avatar">${esc(t.name.slice(0, 2).toUpperCase())}</div>`}<div><h3>${esc(t.name)}</h3>${stars(t)} ${badge(t)}</div></div>`;

function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.className = 'on';
  clearTimeout(el.timer); el.timer = setTimeout(() => el.className = '', 3000);
}
function open(html) { $('#dlgBody').innerHTML = html; if (!$('#dlg').open) $('#dlg').showModal(); }

/* ---------- Search and compare ---------- */
function renderList() {
  const q = $('#q').value.toLowerCase().trim(), d = $('#device').value, s = $('#service').value, sort = $('#sort').value;
  const list = db.techs.filter(t => !t.hidden &&
    (!d || t.devices.includes(d)) && (!s || t.prices[s]) &&
    [t.name, t.area, t.about, ...Object.keys(t.prices)].join(' ').toLowerCase().includes(q))
    .sort((a, b) => sort === 'price' ? price(a) - price(b) : sort === 'exp' ? b.years - a.years : rating(b) - rating(a));
  $('#count').textContent = `${list.length} technician${list.length === 1 ? '' : 's'} found`;
  $('#list').innerHTML = list.map(t => `<article class="card">${head(t)}
    <div class="muted">${esc(t.area)}, ${t.years} years, ${t.devices.join(' and ')}</div>
    <div>${esc(t.about)}</div>
    <div><span class="muted">${s ? esc(s) : 'From'}</span> <span class="price">${money(price(t))}</span></div>
    <div class="row"><button data-a="book" data-id="${t.id}">Book repair</button>
    <button class="alt" data-a="view" data-id="${t.id}">Profile and reviews</button>
    <label class="row"><input type="checkbox" style="width:auto" data-compare="${t.id}" ${picked.has(t.id) ? 'checked' : ''}> Compare</label></div></article>`).join('')
    || '<p>No technician matches. Try another word or choose “All devices”.</p>';
  $('#compareBar').hidden = !picked.size;
  $('#compareBar').innerHTML = `${picked.size} selected <button data-a="compare">Compare prices</button><button class="alt" data-a="clear">Clear</button>`;
}

function compare() {
  const ts = [...picked].map(tech).filter(Boolean);
  if (ts.length < 2) return toast('Choose at least 2 technicians to compare.');
  const row = (label, fn) => `<tr><th>${label}</th>${ts.map(t => `<td>${fn(t)}</td>`).join('')}</tr>`;
  const prices = SERVICES.map(s => {
    const low = Math.min(...ts.map(t => t.prices[s] || Infinity));
    return `<tr><th>${s}</th>${ts.map(t => `<td class="${t.prices[s] === low ? 'best' : ''}">${t.prices[s] ? money(t.prices[s]) : 'Not offered'}</td>`).join('')}</tr>`;
  }).join('');
  open(`<h2>Compare technicians</h2><div class="scroll"><table>${row('', t => `<b>${esc(t.name)}</b>`)}${row('Rating', stars)}${row('Area', t => esc(t.area))}${row('Years', t => t.years)}${prices}${row('', t => `<button data-a="book" data-id="${t.id}">Book</button>`)}</table></div>`);
}

/* ---------- Profile, contact, booking ---------- */
function view(id) {
  const t = tech(id);
  open(`${head(t)}<p>${esc(t.about)}</p>
  <div class="row"><a class="btn" href="tel:+${t.phone}">Call</a><a class="btn alt" target="_blank" rel="noopener" href="https://wa.me/${t.phone}">WhatsApp</a><button data-a="book" data-id="${t.id}">Book repair</button></div>
  <h3>Prices</h3><table>${Object.entries(t.prices).map(([s, p]) => `<tr><td>${s}</td><td>${money(p)}</td></tr>`).join('')}</table>
  <h3>Send a message</h3><form id="msgForm" data-id="${t.id}">
    <div class="two"><input name="name" placeholder="Your name" required><input name="phone" type="tel" placeholder="Your phone" required></div>
    <textarea name="text" placeholder="What is wrong with your device?" required></textarea><button>Send message</button></form>
  <h3>Customer reviews</h3>${t.reviews.map(r => `<div class="item"><b>${esc(r.name)}</b> <span class="stars">${'★'.repeat(r.stars)}</span><p>${esc(r.text)}</p></div>`).join('') || '<p>No reviews yet.</p>'}`);
}

function book(id) {
  if (needLogin()) return;
  const t = tech(id), s = $('#service').value;
  open(`<h2>Book ${esc(t.name)}</h2><form id="bookForm" data-id="${t.id}">
    <div class="two"><label>Your name<input name="name" required></label><label>Phone<input name="phone" type="tel" required></label></div>
    <div class="two"><label>Device<select name="device">${t.devices.map(d => `<option>${d}</option>`).join('')}</select></label>
    <label>Brand and model<input name="model" placeholder="e.g. Samsung A14" required></label></div>
    <label>Repair<select name="service">${Object.entries(t.prices).map(([k, p]) => `<option value="${k}" ${k === s ? 'selected' : ''}>${k}, ${money(p)}</option>`).join('')}</select></label>
    <div class="two"><label>Date<input name="date" type="date" min="${today()}" required></label><label>Time<input name="time" type="time" min="08:00" max="18:00" required></label></div>
    <label>Describe the problem<textarea name="problem"></textarea></label>
    <button>Request booking</button></form>`);
}

/* ---------- Customer bookings and ratings ---------- */
const rated = b => db.reviews.some(r => r.booking === b.id);
function renderBookings() {
  $('#bookings').innerHTML = '<h2>My bookings</h2>' + (db.bookings.filter(b => b.customer === db.user?.id).sort((a, b) => b.id - a.id).map(b => `<div class="item">
    <div class="row"><b>${esc(tech(b.tech)?.name || 'Technician unavailable')}</b><span class="badge ${b.status}">${b.status}</span></div>
    <p>${esc(b.service)} for ${esc(b.model)}, ${esc(b.date)} at ${esc(b.time)}. ${money(b.price)}</p>
    ${b.status === 'Pending' ? `<button class="alt" data-a="status" data-s="Cancelled" data-id="${b.id}">Cancel booking</button>` : ''}
    ${b.status === 'Completed' && !rated(b) ? `<button data-a="rate" data-id="${b.id}">Rate this repair</button>` : ''}
    ${rated(b) ? '<span class="muted">You rated this repair.</span>' : ''}</div>`).join('')
    || '<p>No bookings yet. <a href="#find">Find a technician</a> to book your first repair.</p>');
}

/* ---------- Technician sign up, sign in, dashboard ---------- */
function profileForm(t = {}) {
  return `<form id="profileForm">
    <div class="two"><label>Business or full name<input name="name" value="${esc(t.name)}" required></label>
    <label>Phone (WhatsApp)<input name="phone" type="tel" value="${esc(t.phone)}" required></label></div>
    <div class="two"><label>Area<input name="area" value="${esc(t.area)}" required></label>
    <label>Years of experience<input name="years" type="number" min="0" max="60" value="${esc(t.years)}" required></label></div>
    <div class="checks">${['Phone','Computer'].map(d => `<label><input type="checkbox" name="devices" value="${d}" ${t.devices?.includes(d) ? 'checked' : ''}>${d} repair</label>`).join('')}</div>
    <label>Profile picture (optional)<input name="photo" type="file" accept="image/*"></label>
    <label>About your work<textarea name="about" maxlength="200" required>${esc(t.about)}</textarea></label>
    <b>Your prices in RWF (leave empty if you don't offer it)</b>
    <div class="two">${SERVICES.map((s, i) => `<label>${s}<input name="p${i}" type="number" min="500" value="${t.prices?.[s] || ''}"></label>`).join('')}</div>
    <button>${t.id ? 'Save profile' : 'Create profile'}</button></form>`;
}

function renderTech() {
  if (!db.user) {
    $('#tech').innerHTML = `<h2>Sign in or create an account</h2><p>For customers and technicians.</p>
      <form id="loginForm"><input name="email" type="email" placeholder="Email" required><input name="password" type="password" minlength="8" placeholder="Password (8 or more characters)" required>
      <div class="row"><button value="in">Sign in</button><button class="alt" value="up">Create account</button></div>
      <button type="button" class="alt" data-a="forgot">Forgot password?</button></form>`;
    return;
  }
  if (recovering) {
    $('#tech').innerHTML = `<h2>Choose a new password</h2><form id="passwordForm">
      <input name="password" type="password" minlength="8" placeholder="New password (8 or more characters)" autocomplete="new-password" required><button>Save password</button></form>`;
    return;
  }
  const out = `<p>${esc(db.user.email)} <button class="alt" data-a="logout">Sign out</button></p>`;
  const me = tech(db.user.id);
  if (!me) {
    $('#tech').innerHTML = `${out}<h2>Are you a technician?</h2><p>Create a profile so customers can find you.</p>${profileForm()}`;
    return;
  }
  const jobs = db.bookings.filter(b => b.tech === me.id).sort((a, b) => b.id - a.id);
  const msgs = db.messages.filter(m => m.tech === me.id).reverse();
  const next = (b, s, label, cls = '') => `<button class="${cls}" data-a="status" data-s="${s}" data-id="${b.id}">${label}</button>`;
  $('#tech').innerHTML = `${head(me)}${out}<button class="alt" data-a="delete">Delete technician profile</button>
    ${'Notification' in window && Notification.permission === 'default' ? '<p><button data-a="notify">Turn on notifications</button></p>' : ''}
    <h2>Booking requests</h2>${jobs.map(b => `<div class="item"><div class="row"><b>${esc(b.name)}</b><span class="badge ${b.status}">${b.status}</span></div>
      <p>${esc(b.service)}, ${esc(b.model)}. ${esc(b.date)} at ${esc(b.time)}. ${money(b.price)}</p><p>${esc(b.problem)}</p>
      <div class="row"><a href="tel:+${phoneNum(b.phone)}">${esc(b.phone)}</a>
      ${b.status === 'Pending' ? next(b, 'Accepted', 'Accept') + next(b, 'Declined', 'Decline', 'alt') : ''}
      ${b.status === 'Accepted' ? next(b, 'Completed', 'Mark completed') : ''}</div></div>`).join('') || '<p>No requests yet.</p>'}
    <h2>Messages</h2>${msgs.map(m => `<div class="item"><b>${esc(m.name)}</b> <a href="https://wa.me/${phoneNum(m.phone)}" target="_blank" rel="noopener">Reply on WhatsApp</a><p>${esc(m.text)}</p></div>`).join('') || '<p>No messages yet.</p>'}
    <h2>Edit profile</h2>${profileForm(me)}`;
}

/* Crop the picture to a small square so it fits in browser storage */
async function shrinkPhoto(file) {
  const img = new Image(), url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    const side = Math.min(img.width, img.height), canvas = document.createElement('canvas');
    canvas.width = canvas.height = 240;
    canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 240, 240);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- Notifications for technicians ---------- */
let alertsFor = null, pushOn = false, pushChecked = false;
const VAPID_PUBLIC = 'BCNmASjAeI7gtx8WAPLInlKnrGH_JsJtL8fy3UROTDsTRPNw5xj3g0ikbdgoCecy6EbWPKZ1gFx82yh55UC3suw';
const keyBytes = b64 => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

/* Lets the technician's device receive notifications even when the website is closed */
async function ensurePush() {
  if (!('PushManager' in window) || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ||
      await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC)});
    const j = sub.toJSON();
    pushOn = await run(sb.rpc('register_push', {e: j.endpoint, p: j.keys.p256dh, a: j.keys.auth}));
  } catch {}
}
async function stopPush() {
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) { await sb.rpc('unregister_push', {e: sub.endpoint}); await sub.unsubscribe(); }
  } catch {}
  pushOn = pushChecked = false;
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

async function notify(title, body) {
  toast(title);
  if (!pushOn && 'Notification' in window && Notification.permission === 'granted') {
    try { await (await navigator.serviceWorker.ready).showNotification(title, {body}); }
    catch { try { new Notification(title, {body}); } catch {} }
  }
  await load();
  if (!document.activeElement?.closest('form')) route();
}

function setupAlerts() {
  const me = db.user && tech(db.user.id);
  if (!me) { if (alertsFor) { sb.removeAllChannels(); alertsFor = null; } return; }
  if (!pushChecked) { pushChecked = true; ensurePush(); }
  if (alertsFor === me.id) return;
  alertsFor = me.id;
  const filter = `tech=eq.${me.id}`;
  sb.channel('alerts')
    .on('postgres_changes', {event: 'INSERT', schema: 'public', table: 'messages', filter}, p => notify('New message from ' + p.new.name, p.new.text.slice(0, 100)))
    .on('postgres_changes', {event: 'INSERT', schema: 'public', table: 'bookings', filter}, p => notify('New booking request', `${p.new.name}: ${p.new.service}, ${p.new.date}`))
    .subscribe();
}

/* ---------- Admin ---------- */
$('nav').insertAdjacentHTML('beforeend', '<a href="#admin" id="adminLink" hidden>Admin</a>');
$('main').insertAdjacentHTML('beforeend', '<section id="admin" class="wrap"></section>');

function renderAdmin() {
  if (!db.admin) { $('#admin').innerHTML = '<p>This page is for the administrator. Sign in on the Account page.</p>'; return; }
  const done = db.bookings.filter(b => b.status === 'Completed');
  $('#admin').innerHTML = `<h2>Admin dashboard</h2>
    <p>${db.techs.length} technicians, ${db.bookings.length} bookings, ${done.length} completed, worth ${money(done.reduce((a, b) => a + b.price, 0))}</p>
    <h3>Technicians</h3>${db.techs.map(t => `<div class="item">${head(t)}
      <p>${esc(t.area)}, ${esc(t.phone)} ${t.hidden ? '<span class="badge Pending">Hidden</span>' : ''}</p>
      <label>Paid until<input type="date" data-paid="${t.id}" value="${db.payments.find(p => p.tech === t.id)?.paid_until || ''}"></label>
      <div class="row"><button data-a="verify" data-id="${t.id}">${t.verified ? 'Remove verification' : 'Verify'}</button>
      <button class="alt" data-a="hide" data-id="${t.id}">${t.hidden ? 'Show to customers' : 'Hide'}</button>
      <button class="alt" data-a="remove" data-id="${t.id}">Delete</button></div></div>`).join('') || '<p>No technicians yet.</p>'}
    <h3>Reviews</h3>${db.reviews.map(r => `<div class="item"><b>${esc(r.name)}</b> ${r.stars}★ for ${esc(tech(r.tech)?.name)}<p>${esc(r.text)}</p>
      <button class="alt" data-a="unreview" data-id="${r.booking}">Delete review</button></div>`).join('') || '<p>No reviews yet.</p>'}
    <h3>Bookings</h3><div class="scroll"><table><tr><th>Date</th><th>Technician</th><th>Repair</th><th>Price</th><th>Status</th></tr>
      ${db.bookings.map(b => `<tr><td>${esc(b.date)}</td><td>${esc(tech(b.tech)?.name)}</td><td>${esc(b.service)}</td><td>${money(b.price)}</td><td>${b.status}</td></tr>`).join('')}</table></div>`;
}

async function adminAction(a, id) {
  const t = tech(id);
  let query;
  if (a === 'verify') query = sb.rpc('admin_set_tech', {t: id, v: !t.verified, h: t.hidden});
  if (a === 'hide') query = sb.rpc('admin_set_tech', {t: id, v: t.verified, h: !t.hidden});
  if (a === 'remove' && confirm(`Delete ${t.name}, with all bookings, messages and reviews? This cannot be undone.`)) query = sb.from('technicians').delete().eq('id', id);
  if (a === 'unreview' && confirm('Delete this review?')) query = sb.from('reviews').delete().eq('booking', +id);
  if (query && await run(query)) { await load(); route(); toast('Done'); }
}

/* ---------- Events ---------- */
function route() {
  const page = ['bookings','tech','admin'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'find';
  document.querySelectorAll('main>section').forEach(s => s.classList.toggle('on', s.id === page));
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.hash === '#' + page));
  ({find: renderList, bookings: renderBookings, tech: renderTech, admin: renderAdmin})[page]();
  $('#adminLink').hidden = !db.admin;
}

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-a]'); if (!el) return;
  const {a, id, s} = el.dataset;
  if (a === 'close') $('#dlg').close();
  if (a === 'view') view(id);
  if (a === 'book') book(id);
  if (a === 'compare') compare();
  if (a === 'clear') { picked.clear(); renderList(); }
  if (a === 'forgot') {
    const email = $('#loginForm [name=email]');
    if (!email.value || !email.checkValidity()) { email.focus(); return toast('Type your email first, then press Forgot password.'); }
    el.disabled = true;
    if (await run(sb.auth.resetPasswordForEmail(email.value, {redirectTo: siteURL}))) toast('If that email has an account, a reset link is on its way.');
    el.disabled = false;
  }
  if (['verify','hide','remove','unreview'].includes(a)) await adminAction(a, id);
  if (a === 'notify') { await Notification.requestPermission(); pushChecked = false; await ensurePush(); route(); }
  if (a === 'logout') { await stopPush(); await sb.auth.signOut(); await load(); route(); }
  if (a === 'delete' && confirm('Delete your technician profile, its bookings, messages and reviews? This cannot be undone.')) {
    if (await run(sb.from('technicians').delete().eq('id', db.user.id))) { picked.delete(db.user.id); await load(); route(); toast('Profile deleted'); }
  }
  if (a === 'status' && await run(sb.from('bookings').update({status: s}).eq('id', +id))) { await load(); route(); }
  if (a === 'rate') open(`<h2>Rate your repair</h2><form id="rateForm" data-id="${id}">
    <label>Stars<select name="stars">${[5,4,3,2,1].map(n => `<option value="${n}">${'★'.repeat(n)} (${n})</option>`).join('')}</select></label>
    <label>Your review<textarea name="text" required></textarea></label><button>Post review</button></form>`);
});

document.addEventListener('change', async e => {
  const paid = e.target.dataset.paid;
  if (paid) {
    if (await run(sb.from('payments').upsert({tech: paid, paid_until: e.target.value || null}))) { await load(); toast('Payment date saved'); }
    return;
  }
  const id = e.target.dataset.compare; if (!id) return;
  if (!e.target.checked) picked.delete(id);
  else if (picked.size < 3) picked.add(id);
  else toast('You can compare up to 3 technicians.');
  renderList();
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, fd = new FormData(form), f = Object.fromEntries(fd), id = form.dataset.id;
  const buttons = form.querySelectorAll('button'), busy = on => buttons.forEach(b => b.disabled = on);
  if (form.id !== 'loginForm' && needLogin()) return;
  busy(true);

  if (form.id === 'loginForm') {
    const creds = {email: f.email, password: f.password};
    const up = e.submitter?.value === 'up';
    const {data, error} = up
      ? await sb.auth.signUp({...creds, options: {emailRedirectTo: siteURL}})
      : await sb.auth.signInWithPassword(creds);
    if (error) toast(error.message);
    else if (up && !data.session) { form.reset(); toast('Check your email and click the link to confirm your account.'); }
    else { await load(); route(); }
  }
  if (form.id === 'passwordForm' && await run(sb.auth.updateUser({password: f.password}))) {
    recovering = false; route(); toast('Password changed');
  }
  if (form.id === 'msgForm' && await run(sb.from('messages').insert({...f, tech: id}))) {
    form.reset(); toast('Message sent');
  }
  if (form.id === 'bookForm' && await run(sb.from('bookings').insert({...f, tech: id}))) {
    $('#dlg').close(); await load(); location.hash = 'bookings'; route(); toast('Booking requested');
  }
  if (form.id === 'rateForm') {
    const b = db.bookings.find(x => x.id === +id);
    if (await run(sb.from('reviews').insert({booking: b.id, tech: b.tech, name: b.name, stars: +f.stars, text: f.text}))) {
      $('#dlg').close(); await load(); route(); toast('Review posted');
    }
  }
  if (form.id === 'profileForm') {
    const me = tech(db.user.id), devices = fd.getAll('devices');
    const prices = Object.fromEntries(SERVICES.map((s, i) => [s, +f['p' + i]]).filter(x => x[1]));
    const data = {name: f.name, area: f.area, about: f.about, years: +f.years, phone: phoneNum(f.phone), devices, prices};
    const file = fd.get('photo');
    if (!devices.length || !Object.keys(prices).length) toast('Choose a device type and add at least one price.');
    else {
      try {
        if (file.size) data.photo = await shrinkPhoto(file);
        if (await run(me ? sb.from('technicians').update(data).eq('id', me.id) : sb.from('technicians').insert(data))) {
          await load(); route(); scrollTo(0, 0); toast('Profile saved');
        }
      } catch { toast('That picture could not be opened. Try a JPG or PNG.'); }
    }
  }
  busy(false);
});

$('#service').innerHTML = '<option value="">Any repair</option>' + SERVICES.map(s => `<option>${s}</option>`).join('');
['#q','#device','#service','#sort'].forEach(s => $(s).addEventListener('input', renderList));
addEventListener('hashchange', async () => { route(); await load(); route(); });
load().then(() => { route(); if (linkError) toast(linkError); });
