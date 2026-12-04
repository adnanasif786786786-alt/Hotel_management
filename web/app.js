(() => {
  'use strict';

  // ---------- Preferences (saved in this browser) ----------

  const PREFS_KEY = 'hr-prefs';

  const FONTS = {
    inter: { label: 'Inter', css: '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
    system: { label: 'System', css: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
    serif: { label: 'Serif', css: 'Georgia, "Times New Roman", serif' },
  };

  const SIZES = {
    small: { label: 'Small', px: '13px' },
    medium: { label: 'Medium', px: '14px' },
    large: { label: 'Large', px: '15.5px' },
  };

  const ACCENTS = {
    indigo: { label: 'Indigo', rgb: '99, 102, 241', hover: '#818cf8' },
    emerald: { label: 'Emerald', rgb: '16, 185, 129', hover: '#34d399' },
    rose: { label: 'Rose', rgb: '244, 63, 94', hover: '#fb7185' },
    amber: { label: 'Amber', rgb: '245, 158, 11', hover: '#fbbf24' },
    sky: { label: 'Sky', rgb: '14, 165, 233', hover: '#38bdf8' },
  };

  const DEFAULT_PREFS = { theme: 'dark', font: 'inter', size: 'medium', accent: 'indigo' };

  function loadPrefs() {
    try {
      return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
    } catch (_) {
      return { ...DEFAULT_PREFS };
    }
  }

  let prefs = loadPrefs();

  function savePrefs() {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    // Also save to the account, so the same look follows you to any browser or device.
    api('/profile/prefs', { form: { ...prefs } }).catch(() => { /* offline: this browser's copy still applies */ });
  }

  function resolvedTheme() {
    if (prefs.theme === 'system') {
      return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    return prefs.theme;
  }

  function applyPrefs() {
    const root = document.documentElement;
    const accent = ACCENTS[prefs.accent] || ACCENTS.indigo;

    root.dataset.theme = resolvedTheme();
    root.style.setProperty('--font-ui', (FONTS[prefs.font] || FONTS.inter).css);
    root.style.setProperty('--base-size', (SIZES[prefs.size] || SIZES.medium).px);
    root.style.setProperty('--accent', `rgb(${accent.rgb})`);
    root.style.setProperty('--accent-hover', accent.hover);
    root.style.setProperty('--accent-soft', `rgba(${accent.rgb}, 0.14)`);
    root.style.setProperty('--focus', `rgb(${accent.rgb})`);
    updateThemeButton();
  }

  function updateThemeButton() {
    const btn = $('#themeToggle');
    if (!btn) return;
    const dark = resolvedTheme() === 'dark';
    btn.querySelector('.icon-moon').style.display = dark ? '' : 'none';
    btn.querySelector('.icon-sun').style.display = dark ? 'none' : '';
    btn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  }

  // Keep "System" theme in sync if the OS theme changes.
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (prefs.theme === 'system') applyPrefs();
  });

  // ---------- State ----------
  const state = {
    rooms: [],
    addons: [],
    dates: { checkIn: '', checkOut: '' },
    selectedRoom: null,
    bookings: [],
    bookingFilter: 'ALL',
    bookingSearch: '',
    editing: null,           // the booking open in the edit screen, or null when making a new one
    me: null,
    profile: null,
    profileEditing: false,
    brand: { name: 'HotelRes', tagline: 'Reservation System' },
  };

  let confirmResolve = null;
  let quoteSeq = 0;
  let activeCrop = null;

  // ---------- Helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  const money = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

  // "2027-03-15" -> "15 Mar 2027" (display only; inputs keep ISO)
  const fmtDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso + 'T00:00:00');
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const todayISO = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };

  const label = (s) => ({
    ALL: 'All', CONFIRMED: 'Confirmed', CHECKED_IN: 'Checked in',
    CHECKED_OUT: 'Checked out', CANCELLED: 'Cancelled',
  }[s] || s);

  const pill = (status) => `<span class="pill ${String(status).toLowerCase()}">${label(status)}</span>`;
  const typeTag = (type) => `<span class="type-tag type-${String(type).toLowerCase()}">${esc(type)}</span>`;

  const toParams = (obj = {}) => {
    const p = new URLSearchParams();
    Object.entries(obj).forEach(([k, v]) => {
      (Array.isArray(v) ? v : [v]).forEach((x) => p.append(k, x ?? ''));
    });
    return p;
  };

  // Inline SVG icons (Lucide-style strokes).
  const ICONS = {
    inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6"/><path d="M16 12h-6"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    bed: '<path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    trash: '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
    login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  };
  const svgIcon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

  async function api(path, { form } = {}) {
    const init = { method: 'GET' };
    if (form) {
      init.method = 'POST';
      init.body = toParams(form);
    }
    const res = await fetch('/api' + path, init);
    let data = null;
    try { data = await res.json(); } catch (_) { /* empty body */ }

    // Session expired or missing: send the user back to the sign-in page.
    if (res.status === 401 && !path.startsWith('/auth/')) {
      location.replace('/login.html');
      throw new Error('Please sign in to continue.');
    }

    if (!res.ok) {
      throw new Error((data && data.error) || `Request failed (${res.status})`);
    }
    return data;
  }

  function toast(message, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.textContent = message;
    $('#toasts').appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  function openModal(title, html) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = html;
    $('#modal').classList.remove('hidden');
    const first = $('#modalBody button, #modalBody a');
    if (first) first.focus();
  }

  function hideModal() {
    $('#modal').classList.add('hidden');
    $('#modalBody').innerHTML = '';
    activeCrop = null;
  }

  function closeModal() {
    hideModal();
    if (confirmResolve) {
      const resolve = confirmResolve;
      confirmResolve = null;
      resolve(false);
    }
  }

  function confirmDialog(message, okText = 'Confirm') {
    return new Promise((resolve) => {
      confirmResolve = resolve;
      openModal('Please confirm', `
        <p class="muted">${esc(message)}</p>
        <div class="modal-actions">
          <button class="btn ghost" type="button" data-answer="0">Go back</button>
          <button class="btn primary" type="button" data-answer="1">${esc(okText)}</button>
        </div>`);
    });
  }

  function setView(html) {
    $('#view').innerHTML = html;
  }

  function skeleton() {
    return '<div class="skeleton" aria-label="Loading"></div>';
  }

  function emptyState(title, text) {
    return `<div class="empty"><div class="icon">${svgIcon('inbox')}</div><h3>${esc(title)}</h3><p class="muted">${esc(text)}</p></div>`;
  }

  function stat(labelText, value, hint, icon) {
    return `<div class="stat">
      <div class="stat-top">
        <span class="label">${esc(labelText)}</span>
        <span class="stat-icon">${svgIcon(icon)}</span>
      </div>
      <div class="value">${value}</div>
      <div class="hint">${esc(hint)}</div>
    </div>`;
  }

  function setDbStatus(ok, message = '') {
    const el = $('#dbStatus');
    el.className = 'db-status ' + (ok ? 'ok' : 'bad');
    el.textContent = ok ? 'MySQL: connected' : 'MySQL: ' + message;
  }

  // ---------- Form error summary (accessible) ----------

  function showFormErrors(messages, form = $('#bookForm')) {
    const box = form ? form.querySelector('.form-errors') : null;
    if (!box) {
      messages.forEach((m) => toast(m, 'error'));
      return;
    }
    box.innerHTML = `
      <div class="error-title">${svgIcon('alert')}<strong>Please fix the following:</strong></div>
      <ul>${messages.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`;
    box.classList.remove('hidden');
    box.focus();
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function clearFormErrors(form = $('#bookForm')) {
    const box = form ? form.querySelector('.form-errors') : null;
    if (box) { box.classList.add('hidden'); box.innerHTML = ''; }
    if (form) $$('[aria-invalid="true"]', form).forEach((el) => el.removeAttribute('aria-invalid'));
  }

  function markInvalid(name) {
    const el = $(`#bookForm [name="${name}"]`);
    if (el) el.setAttribute('aria-invalid', 'true');
  }

  // ---------- Avatars ----------

  // Uploaded photo if there is one, otherwise initials.
  function avatarHtml(p) {
    if (p && p.avatar) return `<img src="${esc(p.avatar)}" alt="">`;
    const name = (p && (p.fullName || p.username)) || 'U';
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
    return `<span>${esc(initials || 'U')}</span>`;
  }

  // Push the profile into every place it appears (sidebar, top bar, pages).
  function applyProfile(p) {
    state.profile = p;
    const name = p.fullName || p.username || 'Staff';
    $('#userAvatar').innerHTML = avatarHtml(p);
    $('#userName').textContent = name;
    $('#userRole').textContent = '@' + (p.username || 'staff');
    $('#topAvatar').innerHTML = avatarHtml(p);
    applyRole();
  }

  // Staff have no profile page: their avatar buttons open the Edit profile dialog instead.
  // The administrator's avatar buttons open the full profile page.
  function applyRole() {
    const isAdmin = state.profile?.role === 'ADMIN';
    $('#navProfile').classList.toggle('hidden', !isAdmin);
    $('#userCard').setAttribute('href', '#/profile');
    $('#topAvatar').setAttribute('href', '#/profile');
  }

  // Hotel name and tagline: shown in the sidebar, sign-in page, page title and invoices.
  function applyBrand(b) {
    state.brand = b;
    const initial = (b.name || 'H').trim().charAt(0).toUpperCase();
    $$('[data-brand-logo]').forEach((el) => { el.textContent = initial; });
    $$('[data-brand-name]').forEach((el) => { el.textContent = b.name; });
    $$('[data-brand-sub]').forEach((el) => { el.textContent = b.tagline; });
    document.title = `${b.name} · ${b.tagline}`;
  }

  // ---------- Booking table ----------

  // One row button. The label is wrapped so narrow screens can drop it and keep the icon.
  function rowAction({ action, id, label: text, icon, variant = '', hint }) {
    return `<button class="btn sm row-btn ${variant}" type="button"
      data-action="${action}" data-id="${id}"
      title="${esc(hint || text)}" aria-label="${esc(text)} booking #${id}"
      >${svgIcon(icon)}<span class="row-btn-label">${esc(text)}</span></button>`;
  }

  // Everyday actions first, the ones you cannot undo last.
  function actionButtons(b) {
    const buttons = [];

    if (b.status === 'CONFIRMED') {
      buttons.push(rowAction({ action: 'checkin', id: b.id, label: 'Check in',
        icon: 'login', variant: 'success', hint: 'Check this guest in' }));
    }
    if (b.status === 'CHECKED_IN') {
      buttons.push(rowAction({ action: 'checkout', id: b.id, label: 'Check out',
        icon: 'logout', variant: 'success', hint: 'Check this guest out' }));
    }

    // A finished or cancelled stay is a record now, so it can no longer be changed.
    if (b.status === 'CONFIRMED' || b.status === 'CHECKED_IN') {
      buttons.push(rowAction({ action: 'edit', id: b.id, label: 'Edit',
        icon: 'pencil', hint: 'Change guest, dates, room or add-ons' }));
    }

    buttons.push(rowAction({ action: 'invoice', id: b.id, label: 'Invoice',
      icon: 'receipt', variant: 'quiet', hint: 'View the itemized invoice' }));

    if (b.status === 'CONFIRMED') {
      buttons.push(rowAction({ action: 'cancel', id: b.id, label: 'Cancel',
        icon: 'ban', variant: 'danger', hint: 'Cancel and refund, keeping the record' }));
    }

    // Deleting removes the record for good, so it is the administrator's call.
    if (state.profile?.role === 'ADMIN') {
      buttons.push(rowAction({ action: 'delete', id: b.id, label: 'Delete',
        icon: 'trash', variant: 'danger destructive', hint: 'Delete permanently — cannot be undone' }));
    }

    return buttons.join('');
  }

  function bookingTable(list) {
    if (!list.length) {
      return emptyState('No bookings found', 'Try another filter, or create a new reservation.');
    }

    const rows = list.map((b) => `
      <tr>
        <td><span class="bk-id">#${b.id}</span></td>
        <td>
          <div class="guest-name">${esc(b.guest?.name)}</div>
          <div class="guest-meta">${esc(b.guest?.phone)}</div>
        </td>
        <td>${typeTag(b.roomType)} <span class="num">${b.roomNumber}</span></td>
        <td class="num">${fmtDate(b.checkIn)} → ${fmtDate(b.checkOut)}
          <div class="guest-meta">${b.nights} night(s)</div>
        </td>
        <td class="num"><strong>${money(b.total)}</strong></td>
        <td>${pill(b.status)}</td>
        <td class="actions-cell"><div class="actions">${actionButtons(b)}</div></td>
      </tr>`).join('');

    return `<div class="table-wrap"><table>
      <caption class="sr-only">Bookings</caption>
      <thead><tr>
        <th scope="col">#</th><th scope="col">Guest</th><th scope="col">Room</th>
        <th scope="col">Stay</th><th scope="col">Total</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Actions</span></th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
  }

  // ---------- Views ----------

  async function viewDashboard() {
    // Personal greeting uses the profile name, so it updates as soon as the profile changes.
    const h = new Date().getHours();
    const greet = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    const first = (state.profile?.fullName || '').split(/\s+/)[0] || state.profile?.username || '';
    $('#pageSub').textContent = `${greet}${first ? ', ' + first : ''} · here's today at a glance`;

    setView(skeleton());
    const isAdmin = state.profile?.role === 'ADMIN';
    const [stats, bookings, admin] = await Promise.all([
      api('/stats'),
      api('/bookings'),
      isAdmin ? null : api('/profile/admin').catch(() => null),
    ]);

    setView(`
      ${admin ? `<div class="dash-profiles solo">${adminCardHtml(admin)}</div>` : ''}
      <div class="stats">
        ${stat('Total rooms', stats.totalRooms, 'Across all floors', 'bed')}
        ${stat('Available tonight', stats.availableTonight, 'Ready to book', 'calendar')}
        ${stat('Arrivals today', stats.arrivalsToday, 'Expected check-ins', 'users')}
        ${stat('Guests in-house', stats.checkedIn, 'Currently checked in', 'users')}
        ${stat('Revenue', money(stats.revenue), 'Excluding cancelled', 'wallet')}
      </div>
      <div class="quick-grid">
        <a class="quick-card" href="#/book">
          <div><strong>New reservation</strong><small>Create a booking with live pricing</small></div>
          <span class="arrow">${svgIcon('arrow')}</span>
        </a>
        <a class="quick-card" href="#/rooms">
          <div><strong>Check availability</strong><small>Find free rooms for any dates</small></div>
          <span class="arrow">${svgIcon('arrow')}</span>
        </a>
        <a class="quick-card" href="#/bookings">
          <div><strong>Manage bookings</strong><small>Check-in, check-out and cancellations</small></div>
          <span class="arrow">${svgIcon('arrow')}</span>
        </a>
      </div>
      <div class="panel flush" style="margin-top:20px">
        <div class="panel-head pad">
          <h3>Recent bookings</h3>
          <a class="btn-link" href="#/bookings">View all</a>
        </div>
        ${bookingTable(bookings.slice(0, 6))}
      </div>`);
  }

  function roomCard(r, available) {
    let badge = '';
    let booked = false;

    if (available) {
      booked = !available.has(r.number);
      badge = booked
        ? '<span class="pill booked">Booked</span>'
        : '<span class="pill available">Available</span>';
    }

    const amenities = r.amenities.map((a) => `<span class="amenity">${esc(a)}</span>`).join('');

    return `<article class="room-card ${booked ? 'is-booked' : ''}" aria-label="Room ${r.number}">
      <div class="room-top">
        <div class="room-no"><small>Room</small>${r.number}</div>
        <div class="stack" style="align-items:flex-end;gap:8px">${typeTag(r.type)} ${badge}</div>
      </div>
      <div class="room-rate">${money(r.rate)} <small>/ night</small></div>
      <div class="amenities">${amenities}</div>
      <div class="room-foot">
        <span class="muted" style="font-size:12px">${available ? (booked ? 'Not free for these dates' : 'Free for your dates') : 'Pick dates to check'}</span>
        <button class="btn sm primary" type="button" data-book="${r.number}" ${booked ? 'disabled' : ''}>Book now</button>
      </div>
    </article>`;
  }

  async function renderRoomGrid() {
    const grid = $('#roomGrid');
    if (!grid) return;

    const { checkIn, checkOut } = state.dates;
    let available = null;

    if (checkIn && checkOut) {
      try {
        const list = await api('/rooms/available?' + toParams({ checkIn, checkOut }));
        available = new Set(list.map((r) => r.number));
      } catch (err) {
        toast(err.message, 'error');
      }
    }

    grid.innerHTML = state.rooms.length
      ? state.rooms.map((r) => roomCard(r, available)).join('')
      : emptyState('No rooms found', 'Check the MySQL connection and restart the app.');
  }

  function viewRooms() {
    setView(`
      <form class="panel toolbar" id="dateForm">
        <label class="field">Check-in
          <input type="date" name="checkIn" min="${todayISO()}" value="${esc(state.dates.checkIn)}" required>
        </label>
        <label class="field">Check-out
          <input type="date" name="checkOut" min="${todayISO()}" value="${esc(state.dates.checkOut)}" required>
        </label>
        <button class="btn primary" type="submit">Check availability</button>
        <button class="btn ghost" type="button" id="clearDates">Clear</button>
      </form>
      <div id="roomGrid" class="room-grid"></div>`);
    renderRoomGrid();
  }

  async function renderRoomPicker() {
    const picker = $('#roomPicker');
    const form = $('#bookForm');
    if (!picker || !form) return;

    const ci = form.checkIn.value;
    const co = form.checkOut.value;
    let available = null;

    if (ci && co && ci < co) {
      try {
        const query = { checkIn: ci, checkOut: co };
        if (state.editing) query.exclude = state.editing.id;   // its own room still counts as free
        const list = await api('/rooms/available?' + toParams(query));
        available = new Set(list.map((r) => r.number));
      } catch (err) {
        toast(err.message, 'error');
      }
    }

    picker.innerHTML = state.rooms.map((r) => {
      const free = available ? available.has(r.number) : true;
      const checked = free && state.selectedRoom === r.number ? 'checked' : '';
      const status = available
        ? (free ? '<small class="ok-text">Available</small>' : '<small class="bad-text">Booked</small>')
        : '';
      return `<label class="room-option">
        <input type="radio" name="roomNumber" value="${r.number}" ${free ? '' : 'disabled'} ${checked}>
        <span><b>${r.number}</b><small>${esc(r.type)} · ${money(r.rate)}</small><br>${status}</span>
      </label>`;
    }).join('');
  }

  function quoteSummaryHtml(q) {
    const addOnRows = q.addOns.map((a) => `
      <div class="sum-row"><span>${esc(a.label)}</span><span class="num">${money(a.price)}</span></div>`).join('');

    const nightly = q.priceDetails.map((l) => `<div class="guest-meta" style="padding:4px 0">${esc(l)}</div>`).join('');

    return `
      <h3>Booking summary</h3>
      <div class="sum-row"><span>Room</span><span>${q.roomNumber} · ${esc(q.roomType)}</span></div>
      <div class="sum-row"><span>Stay</span><span>${fmtDate(q.checkIn)} → ${fmtDate(q.checkOut)}</span></div>
      <div class="sum-row"><span>Nights</span><span>${q.nights}</span></div>
      <div class="sum-row"><span>Room charges</span><span class="num">${money(q.roomCharge)}</span></div>
      ${addOnRows}
      <details style="margin-top:12px">
        <summary class="muted" style="cursor:pointer">Per-night breakdown</summary>
        <div style="margin-top:8px">${nightly}</div>
      </details>
      <div class="sum-total"><span>Total</span><strong>${money(q.total)}</strong></div>`;
  }

  async function updateQuote() {
    const summary = $('#summary');
    const form = $('#bookForm');
    if (!summary || !form) return;

    const seq = ++quoteSeq;
    const checked = form.querySelector('input[name="roomNumber"]:checked');
    const ci = form.checkIn.value;
    const co = form.checkOut.value;
    const addons = $$('input[name="addon"]:checked', form).map((i) => i.value);

    if (!checked || !ci || !co || ci >= co) {
      summary.innerHTML = `<div class="empty"><div class="icon">${svgIcon('receipt')}</div>
        <p>Select a room and dates to see the live price.</p></div>`;
      return;
    }

    try {
      const q = await api('/quote?' + toParams({
        roomNumber: checked.value, checkIn: ci, checkOut: co, addon: addons,
      }));
      if (seq !== quoteSeq) return;
      summary.innerHTML = quoteSummaryHtml(q);
    } catch (err) {
      if (seq !== quoteSeq) return;
      summary.innerHTML = `<div class="empty"><div class="icon">${svgIcon('alert')}</div><p>${esc(err.message)}</p></div>`;
    }
  }

  // One form serves both screens: `editing` is null for a new reservation,
  // or the booking being changed.
  function bookingFormHtml(editing) {
    const guest = editing ? editing.guest : { name: '', phone: '', email: '' };
    const checkIn = editing ? editing.checkIn : state.dates.checkIn;
    const checkOut = editing ? editing.checkOut : state.dates.checkOut;

    // A stay that has already begun keeps its original date, so the picker must allow it.
    const minDate = editing && editing.checkIn < todayISO() ? editing.checkIn : todayISO();

    const picked = new Set(editing ? editing.addOns.map((a) => a.code) : []);
    const addonCards = state.addons.map((a) => `
      <label class="addon-option">
        <input type="checkbox" name="addon" value="${esc(a.code)}" ${picked.has(a.code) ? 'checked' : ''}>
        <span>${esc(a.label)} <em>${money(a.price)}</em></span>
      </label>`).join('');

    const banner = editing ? `
      <div class="note">
        ${svgIcon('pencil')}
        <div class="note-body">
          <div>Editing booking <strong>#${editing.id}</strong>${pill(editing.status)}</div>
          <div class="guest-meta">The price is worked out again from the new dates, room and add-ons,
          and the difference is charged or refunded when you save.</div>
        </div>
      </div>` : '';

    const actions = editing
      ? `<a class="btn ghost" href="#/bookings">Discard changes</a>
         <button class="btn primary" type="submit" id="submitBtn">Save changes</button>`
      : `<button class="btn primary" type="submit" id="submitBtn">Confirm reservation</button>`;

    return `
      <div class="book-layout">
        <form class="panel" id="bookForm" novalidate>
          <div class="form-errors hidden" role="alert" tabindex="-1"></div>
          ${banner}

          <h3>1 · Guest details</h3>
          <div class="fields">
            <label class="field">Full name<input name="name" placeholder="e.g. Ali Khan" autocomplete="off" value="${esc(guest?.name || '')}"></label>
            <label class="field">Phone<input name="phone" placeholder="03xx-xxxxxxx" autocomplete="off" value="${esc(guest?.phone || '')}"></label>
            <label class="field span-2">Email<input type="email" name="email" placeholder="guest@example.com" autocomplete="off" value="${esc(guest?.email || '')}"></label>
          </div>

          <h3>2 · Stay dates</h3>
          <div class="fields">
            <label class="field">Check-in<input type="date" name="checkIn" min="${minDate}" value="${esc(checkIn)}" ${editing && editing.status === 'CHECKED_IN' ? 'readonly' : ''}></label>
            <label class="field">Check-out<input type="date" name="checkOut" min="${minDate}" value="${esc(checkOut)}"></label>
          </div>
          ${editing && editing.status === 'CHECKED_IN'
            ? '<p class="guest-meta">The guest has already checked in, so only the check-out date can move.</p>'
            : ''}

          <h3>3 · Choose a room</h3>
          <div class="room-picker" id="roomPicker"></div>

          <h3>4 · Add-ons</h3>
          <div class="addon-grid">${addonCards}</div>

          <div class="modal-actions" style="margin-top:26px">${actions}</div>
        </form>

        <aside class="panel sticky summary" id="summary" aria-live="polite"></aside>
      </div>`;
  }

  function viewBook() {
    state.editing = null;
    setView(bookingFormHtml(null));
    renderRoomPicker();
    updateQuote();
  }

  // Edit screen, reached from the Edit button on a booking row (#/edit/12).
  async function viewEditBooking(id) {
    if (!id || !/^\d+$/.test(id)) {
      location.hash = '#/bookings';
      return;
    }

    setView(skeleton());
    const booking = await api(`/bookings/${id}`);

    if (booking.status !== 'CONFIRMED' && booking.status !== 'CHECKED_IN') {
      state.editing = null;
      toast('This booking can no longer be edited.', 'error');
      location.hash = '#/bookings';
      return;
    }

    state.editing = booking;
    state.selectedRoom = booking.roomNumber;
    state.dates = { checkIn: booking.checkIn, checkOut: booking.checkOut };

    $('#pageSub').textContent = `Booking #${booking.id} · ${booking.guest.name}`;
    setView(bookingFormHtml(booking));

    // The room radios are drawn asynchronously, so the quote has to wait for
    // them — otherwise nothing is selected yet and the summary stays empty.
    await renderRoomPicker();
    updateQuote();
  }

  async function submitBooking(form, button) {
    clearFormErrors(form);
    const editing = state.editing;

    const checked = form.querySelector('input[name="roomNumber"]:checked');
    const data = {
      name: form.name.value.trim(),
      phone: form.phone.value.trim(),
      email: form.email.value.trim(),
      checkIn: form.checkIn.value,
      checkOut: form.checkOut.value,
      roomNumber: checked ? checked.value : '',
      addon: $$('input[name="addon"]:checked', form).map((i) => i.value),
    };

    // Validate every field and report them together in one summary.
    const errors = [];
    if (!data.name) { errors.push('Guest full name is required.'); markInvalid('name'); }
    if (!data.phone) { errors.push('Phone number is required.'); markInvalid('phone'); }
    if (!data.checkIn) { errors.push('Please select a check-in date.'); markInvalid('checkIn'); }
    if (!data.checkOut) { errors.push('Please select a check-out date.'); markInvalid('checkOut'); }
    if (data.checkIn && data.checkOut && data.checkIn >= data.checkOut) {
      errors.push('Check-out must be after check-in.');
      markInvalid('checkOut');
    }
    if (!data.roomNumber) errors.push('Please choose a room.');

    if (errors.length) {
      showFormErrors(errors, form);
      return;
    }

    button.disabled = true;
    try {
      const booking = editing
        ? await api(`/bookings/${editing.id}/update`, { form: data })
        : await api('/bookings', { form: data });

      state.dates = { checkIn: '', checkOut: '' };
      state.selectedRoom = null;

      if (editing) {
        state.editing = null;
        toast(`Booking #${booking.id} updated. New total ${money(booking.total)}.`, 'success');
        location.hash = '#/bookings';
        return;
      }

      viewBook();
      showBookingSuccess(booking);
    } catch (err) {
      // Keep what the guest typed; show the reason as an accessible error summary.
      showFormErrors([err.message], form);
    } finally {
      button.disabled = false;
    }
  }

  function showBookingSuccess(b) {
    openModal('Reservation confirmed', `
      <div class="empty" style="padding-top:8px">
        <div class="icon ok">${svgIcon('check')}</div>
        <h2>Booking #${b.id} is confirmed</h2>
        <p class="muted" style="margin-top:6px">${esc(b.guest.name)} · Room ${b.roomNumber} (${esc(b.roomType)}) · ${fmtDate(b.checkIn)} → ${fmtDate(b.checkOut)}</p>
        <p style="margin-top:14px;font-size:24px;font-weight:800">${money(b.total)}</p>
      </div>
      <div class="modal-actions">
        <button class="btn ghost" type="button" data-invoice="${b.id}">View invoice</button>
        <a class="btn primary" href="#/bookings" data-close>Go to bookings</a>
      </div>`);
  }

  async function viewBookings() {
    setView(skeleton());
    state.bookings = await api('/bookings');

    const chips = ['ALL', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED'].map((s) => `
      <button class="chip ${state.bookingFilter === s ? 'active' : ''}" type="button" data-filter="${s}" aria-pressed="${state.bookingFilter === s}">${label(s)}</button>`).join('');

    setView(`
      <div class="toolbar">
        <div class="grow">
          <label class="sr-only" for="bkSearch">Search bookings</label>
          <input type="search" id="bkSearch" placeholder="Search guest, phone, room or booking #" value="${esc(state.bookingSearch)}">
        </div>
        <div class="chips" id="statusChips">${chips}</div>
      </div>
      <div class="panel flush" id="bookingList"></div>`);

    drawBookings();
  }

  function drawBookings() {
    const list = $('#bookingList');
    if (!list) return;

    const q = state.bookingSearch.trim().toLowerCase();
    const filtered = state.bookings.filter((b) => {
      if (state.bookingFilter !== 'ALL' && b.status !== state.bookingFilter) return false;
      if (!q) return true;
      return [b.id, b.guest?.name, b.guest?.phone, b.roomNumber]
        .some((v) => String(v ?? '').toLowerCase().includes(q));
    });

    list.innerHTML = bookingTable(filtered);
  }

  async function showInvoice(id) {
    const b = await api(`/bookings/${id}`);
    const invNo = 'INV-' + String(b.id).padStart(5, '0');

    const addOnLines = b.addOns.length
      ? b.addOns.map((a) => `<div class="line"><span>${esc(a.label)}</span><span class="num">${money(a.price)}</span></div>`).join('')
      : '<div class="muted">No add-ons</div>';

    openModal(`Invoice ${invNo}`, `
      <div id="printArea" class="invoice">
        <div class="invoice-head">
          <div>
            <div class="invoice-brand">${esc(state.brand.name)}</div>
            <div class="muted">${esc(state.brand.tagline)}</div>
          </div>
          <div style="text-align:right">
            <div class="muted" style="font-size:12px">Status</div>
            ${pill(b.status)}
          </div>
        </div>

        <div class="invoice-grid">
          <div><span>Guest</span>${esc(b.guest.name)}</div>
          <div><span>Phone</span>${esc(b.guest.phone)}</div>
          <div><span>Email</span>${esc(b.guest.email || '—')}</div>
          <div><span>Room</span>${b.roomNumber} · ${esc(b.roomType)}</div>
          <div><span>Check-in</span>${fmtDate(b.checkIn)}</div>
          <div><span>Check-out</span>${fmtDate(b.checkOut)}</div>
        </div>

        <h4>Room charges</h4>
        ${b.priceDetails.map((l) => `<div class="line"><span>${esc(l)}</span></div>`).join('')}
        <div class="line"><span>Room total</span><span class="num">${money(b.roomCharge)}</span></div>

        <h4>Add-ons</h4>
        ${addOnLines}
        <div class="line"><span>Add-on total</span><span class="num">${money(b.addOnCharge)}</span></div>

        <div class="grand"><span>Grand total</span><span class="num">${money(b.total)}</span></div>
      </div>
      <div class="modal-actions">
        <button class="btn ghost" type="button" id="printBtn">Print</button>
      </div>`);
  }

  // ---------- Sign-in page text (administrator, in Settings) ----------

  const LOGIN_FIELDS = [
    { group: 'Hero picture', items: [
      ['headline', 'Headline, first part'],
      ['headline_em', 'Headline, highlighted word (italic)'],
      ['headline_end', 'Headline, last part'],
      ['chip', 'Floating badge'],
    ] },
    { group: 'Highlights', items: [
      ['stat1_value', 'Highlight 1, title'],
      ['stat1_label', 'Highlight 1, text'],
      ['stat2_value', 'Highlight 2, title'],
      ['stat2_label', 'Highlight 2, text'],
      ['stat3_value', 'Highlight 3, title'],
      ['stat3_label', 'Highlight 3, text'],
    ] },
  ];

  function loginSectionHtml(c) {
    const groups = LOGIN_FIELDS.map((g) => `
      <div class="lc-group">
        <h4>${esc(g.group)}</h4>
        <div class="fields">
          ${g.items.map(([key, text]) => `
            <label class="field${key === 'subtitle' || key === 'chip' ? ' span-2' : ''}">${esc(text)}
              <input name="${esc(key)}" value="${esc(c[key])}" maxlength="160" autocomplete="off">
            </label>`).join('')}
        </div>
      </div>`).join('');

    return `<section class="panel wide">
      <div class="sec-head">
        <h3>Sign-in page</h3>
        <p class="muted">Edit the text in the hero picture on the sign-in page. The tagline is set in Hotel details above.</p>
      </div>
      <form id="loginContentForm" class="lc-form" novalidate>
        <div class="form-errors hidden" role="alert" tabindex="-1"></div>
        ${groups}
        <div class="modal-actions" style="margin-top:6px">
          <button class="btn ghost" type="button" id="loginContentReset">Reset to default text</button>
          <button class="btn primary" type="submit">Save sign-in page</button>
        </div>
      </form>
    </section>`;
  }

  async function saveLoginContent(form) {
    clearFormErrors(form);
    const values = {};
    const errors = [];
    LOGIN_FIELDS.forEach((g) => g.items.forEach(([key, text]) => {
      const v = form[key].value.trim();
      values[key] = v;
      if (!v) errors.push(`"${text}" cannot be empty.`);
    }));
    if (errors.length) {
      showFormErrors(errors, form);
      return;
    }

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await api('/settings/content', { form: values });
      toast('Sign-in page saved.', 'success');
      route();
    } catch (err) {
      showFormErrors([err.message], form);
    } finally {
      button.disabled = false;
    }
  }

  // Restores the built-in text by saving the defaults.
  const LOGIN_DEFAULT_TEXT = {
    headline: 'Every stay,', headline_em: 'impeccably', headline_end: 'managed.',
    chip: 'Room 201 · Deluxe · Available',
    stat1_value: 'Real-time', stat1_label: 'availability',
    stat2_value: 'Secure', stat2_label: 'staff access',
    stat3_value: 'One', stat3_label: 'workspace',
  };

  // ---------- Hotel details (administrator, in Settings) ----------

  function brandSectionHtml() {
    const b = state.brand;
    return `<section class="panel wide">
      <div class="sec-head">
        <h3>Hotel details</h3>
        <p class="muted">The name and tagline shown in the sidebar, on the sign-in page, in the page title and on invoices.</p>
      </div>
      <form id="brandForm" class="stack" novalidate style="gap:14px">
        <div class="form-errors hidden" role="alert" tabindex="-1"></div>
        <div class="brand-preview" aria-hidden="true">
          <span class="brand-preview-logo" id="brandPreviewLogo">${esc((b.name || 'H').charAt(0).toUpperCase())}</span>
          <div>
            <strong id="brandPreviewName">${esc(b.name)}</strong>
            <small id="brandPreviewSub">${esc(b.tagline)}</small>
          </div>
        </div>
        <div class="fields">
          <label class="field">Hotel name
            <input name="name" value="${esc(b.name)}" maxlength="40" autocomplete="off">
          </label>
          <label class="field">Tagline
            <input name="tagline" value="${esc(b.tagline)}" maxlength="60" autocomplete="off">
          </label>
        </div>
        <div class="modal-actions" style="margin-top:2px">
          <button class="btn primary" type="submit">Save hotel details</button>
        </div>
      </form>
    </section>`;
  }

  async function saveBrand(form) {
    clearFormErrors(form);
    const name = form.name.value.trim();
    const tagline = form.tagline.value.trim();

    const errors = [];
    if (name.length < 2 || name.length > 40) errors.push('Hotel name must be between 2 and 40 characters.');
    if (tagline.length > 60) errors.push('Tagline must be 60 characters or fewer.');
    if (errors.length) {
      showFormErrors(errors, form);
      return;
    }

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      applyBrand(await api('/settings/brand', { form: { name, tagline } }));
      toast('Hotel details saved.', 'success');
      route();
    } catch (err) {
      showFormErrors([err.message], form);
    } finally {
      button.disabled = false;
    }
  }

  // ---------- Dashboard profile cards ----------

  const dcLine = (icon, value) => (value
    ? `<span class="dc-line">${svgIcon(icon)}${esc(value)}</span>` : '');

  // The signed-in user's own card (with Edit for them).
  function ownCardHtml(p) {
    const role = p.role === 'ADMIN' ? 'Administrator' : 'Staff';
    return `<section class="panel dash-card" aria-label="Your profile">
      <div class="dc-avatar">${avatarHtml(p)}</div>
      <div class="dc-id">
        <span class="eyebrow-sm">Your profile</span>
        <h3>${esc(p.fullName || p.username)}</h3>
        <p class="muted">${p.jobTitle ? esc(p.jobTitle) + ' · ' : ''}${esc(role)}</p>
      </div>
      <div class="dc-actions">
        <button class="btn sm" type="button" id="avatarPick">${svgIcon('camera')}<span>Photo</span></button>
        <button class="btn sm primary" type="button" id="dashEdit">Edit</button>
      </div>
      <div class="dc-lines">
        ${dcLine('phone', p.phone)}${dcLine('mail', p.email)}${dcLine('at', '@' + (p.username || ''))}
      </div>
    </section>`;
  }

  // The administrator's card, shown to everyone else.
  function adminCardHtml(a) {
    return `<section class="panel dash-card" aria-label="Hotel administrator">
      <div class="dc-avatar">${avatarHtml(a)}</div>
      <div class="dc-id">
        <span class="eyebrow-sm">Hotel administrator</span>
        <h3>${esc(a.fullName || a.username)}</h3>
        <p class="muted">${esc(a.jobTitle || 'Administrator')}</p>
      </div>
      <div class="dc-lines">
        ${dcLine('phone', a.phone)}${dcLine('mail', a.email)}
      </div>
    </section>`;
  }

  function openProfileModal() {
    openModal('Edit profile', profileFormHtml(state.profile || {}, true));
  }

  // ---------- Team accounts (administrator, in Settings) ----------

  async function teamSectionHtml() {
    const users = await api('/users');
    const rows = users.map((u) => `
      <tr>
        <td><strong>${esc(u.fullName)}</strong><div class="guest-meta">@${esc(u.username)}</div></td>
        <td>${u.role === 'ADMIN' ? '<span class="pill confirmed">Administrator</span>' : '<span class="pill checked_out">Staff</span>'}</td>
      </tr>`).join('');

    return `<section class="panel wide">
      <div class="sec-head">
        <h3>Team accounts</h3>
        <p class="muted">Create staff accounts. Each person signs in with their username and sees their own profile on the dashboard.</p>
      </div>
      <div class="team-grid">
        <div class="table-wrap">
          <table>
            <caption class="sr-only">Accounts</caption>
            <thead><tr><th scope="col">Name</th><th scope="col">Role</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <form id="createUserForm" class="stack" novalidate style="gap:14px">
          <div class="form-errors hidden" role="alert" tabindex="-1"></div>
          <label class="field">Username
            <input name="username" placeholder="e.g. front.desk" autocapitalize="off" autocomplete="off">
          </label>
          <label class="field">Full name
            <input name="fullName" placeholder="e.g. Sara Ahmed" autocomplete="off">
          </label>
          <label class="field">Temporary password
            <input type="password" name="password" autocomplete="new-password">
          </label>
          <p class="muted pref-hint">At least 8 characters. Staff can change it in Settings.</p>
          <div class="modal-actions" style="margin-top:2px">
            <button class="btn primary" type="submit">Create staff account</button>
          </div>
        </form>
      </div>
    </section>`;
  }

  async function createStaff(form) {
    clearFormErrors(form);

    const data = {
      username: form.username.value.trim().toLowerCase(),
      fullName: form.fullName.value.trim(),
      password: form.password.value,
    };

    const errors = [];
    if (!/^[a-z0-9._-]{3,50}$/.test(data.username)) {
      errors.push('Username must be 3–50 characters: letters, numbers, dot, dash or underscore.');
    }
    if (data.fullName.length < 2) errors.push('Please enter the full name.');
    if (data.password.length < 8) errors.push('Temporary password must be at least 8 characters.');
    if (errors.length) {
      showFormErrors(errors, form);
      return;
    }

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const u = await api('/users', { form: data });
      toast(`Staff account created for @${u.username}.`, 'success');
      route();
    } catch (err) {
      showFormErrors([err.message], form);
    } finally {
      button.disabled = false;
    }
  }

  // ---------- Profile (WhatsApp-style: view everything, edit when needed) ----------

  function profileRow(icon, labelText, value, href = '', copyable = false) {
    const shown = value ? (href ? `<a href="${esc(href)}">${esc(value)}</a>` : esc(value))
                        : '<span class="muted">Not added</span>';
    const copy = value && copyable
      ? `<button class="copy-btn" type="button" data-copy="${esc(value)}" aria-label="Copy ${esc(labelText)}" title="Copy">${svgIcon('copy')}</button>`
      : '';
    return `<div class="info-row">
      <span class="info-ico">${svgIcon(icon)}</span>
      <div class="info-text">
        <small>${esc(labelText)}</small>
        <strong>${shown}</strong>
      </div>
      ${copy}
    </div>`;
  }

  function profileInfoHtml(p) {
    return `
      <div class="info-list">
        ${profileRow('phone', 'Phone', p.phone, p.phone ? 'tel:' + p.phone.replace(/[^+\d]/g, '') : '', true)}
        ${profileRow('mail', 'Email', p.email, p.email ? 'mailto:' + p.email : '', true)}
        ${profileRow('briefcase', 'Job title', p.jobTitle)}
      </div>`;
  }

  function profileFormHtml(p, inModal = false) {
    return `
      <form id="${inModal ? 'profileModalForm' : 'profileForm'}" class="wa-form" novalidate>
        <div class="form-errors hidden" role="alert" tabindex="-1"></div>
        <div class="fields">
          <label class="field span-2">Full name
            <input name="fullName" value="${esc(p.fullName)}" autocomplete="name">
          </label>
          <label class="field">Phone
            <input name="phone" value="${esc(p.phone)}" autocomplete="tel" placeholder="03xx-xxxxxxx">
          </label>
          <label class="field">Email
            <input type="email" name="email" value="${esc(p.email)}" autocomplete="email" placeholder="you@hotel.com">
          </label>
          <label class="field span-2">Job title
            <input name="jobTitle" value="${esc(p.jobTitle)}" placeholder="e.g. General Manager">
          </label>
        </div>
        <div class="modal-actions">
          ${inModal
            ? '<button class="btn ghost" type="button" data-close>Cancel</button>'
            : '<button class="btn ghost" type="button" id="cancelEdit">Cancel</button>'}
          <button class="btn primary" type="submit">Save changes</button>
        </div>
      </form>`;
  }

  function viewProfile() {
    const p = state.profile || {};
    const role = p.role === 'ADMIN' ? 'Administrator' : 'Staff';
    const editing = state.profileEditing;

    setView(`
      <section class="panel pf-hero">
        <div class="pf-cover" aria-hidden="true"></div>
        <div class="pf-body">
          <button class="pf-avatar" type="button" id="avatarPick" aria-label="Change profile photo" title="Change photo">
            ${avatarHtml(p)}
            <span class="pf-avatar-edit" aria-hidden="true">${svgIcon('camera')}</span>
          </button>

          <div class="pf-id">
            <h2>${esc(p.fullName || p.username)}</h2>
            <p class="pf-sub">${esc(p.jobTitle || role)}</p>
            <div class="pf-tags">
              <span class="pf-tag pf-tag-role">${esc(role)}</span>
              <span class="pf-tag"><span class="pf-dot" aria-hidden="true"></span>Active</span>
              <span class="pf-tag">@${esc(p.username)}</span>
            </div>
          </div>

          <div class="pf-actions">
            ${p.avatar ? '<button class="btn ghost" type="button" id="avatarRemove">Remove photo</button>' : ''}
            ${editing ? '' : '<button class="btn primary" type="button" id="editProfile">Edit profile</button>'}
          </div>
        </div>
      </section>

      <div class="pf-grid">
        <section class="panel pf-card">
          <div class="pf-card-head">
            <h3>${editing ? 'Edit contact details' : 'Contact information'}</h3>
            <p class="muted">${editing
              ? 'Changes appear across the dashboard and on invoices.'
              : 'Shown on your profile across the app. Tap copy to use a value elsewhere.'}</p>
          </div>
          ${editing ? profileFormHtml(p) : profileInfoHtml(p)}
        </section>

        <section class="panel pf-card">
          <div class="pf-card-head">
            <h3>Account</h3>
            <p class="muted">Sign-in details and access level.</p>
          </div>
          <div class="info-list">
            ${profileRow('at', 'Username', '@' + (p.username || ''))}
            ${profileRow('shield', 'Role', role)}
          </div>
          <div class="pf-security">
            <div>
              <strong>Password</strong>
              <small>Change it regularly and keep it private.</small>
            </div>
            <a class="btn sm" href="#/settings">Change password</a>
          </div>
          <p class="muted pf-note">Photos are cropped to a square and shown as a circle everywhere in the app.</p>
        </section>
      </div>`);
  }

  async function submitProfile(form) {
    const name = form.fullName.value.trim();
    const email = form.email.value.trim();
    const phone = form.phone.value.trim();
    const jobTitle = form.jobTitle.value.trim();

    const errors = [];
    if (name.length < 2 || name.length > 120) errors.push('Full name must be between 2 and 120 characters.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Please enter a valid email address.');
    if (phone && !/^[0-9+()\-\s]{7,30}$/.test(phone)) errors.push('Please enter a valid phone number.');
    if (errors.length) {
      showFormErrors(errors, form);
      return;
    }

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const p = await api('/profile', { form: { fullName: name, email, phone, jobTitle } });
      applyProfile(p);
      if (form.id === 'profileModalForm') hideModal();
      else state.profileEditing = false;
      toast('Profile saved.', 'success');
      route();
    } catch (err) {
      showFormErrors([err.message], form);
    } finally {
      button.disabled = false;
    }
  }

  // ----- Photo cropper: drag to position, zoom, and save a square image -----

  const CROP_OUTPUT = 256;

  function openCropper(src) {
    openModal('Adjust your photo', `
      <div class="cropper">
        <div class="crop-stage" id="cropStage">
          <img id="cropImg" alt="" draggable="false">
          <div class="crop-shade" aria-hidden="true"></div>
          <div class="crop-ring" aria-hidden="true"></div>
        </div>
        <div class="crop-zoom">
          <span class="muted" aria-hidden="true">−</span>
          <input type="range" id="cropZoom" min="1" max="3" step="0.01" value="1" aria-label="Zoom">
          <span class="muted" aria-hidden="true">+</span>
        </div>
        <p class="muted pref-hint">Drag the photo to position it. Scroll or use the slider to zoom.</p>
        <div class="modal-actions">
          <button class="btn ghost" type="button" data-close>Cancel</button>
          <button class="btn primary" type="button" id="cropSave">Save photo</button>
        </div>
      </div>`);

    const stage = $('#cropStage');
    const img = $('#cropImg');
    const zoomInput = $('#cropZoom');
    const crop = { img, stage, zoomInput, w: 0, h: 0, base: 1, zoom: 1, ox: 0, oy: 0 };
    activeCrop = crop;

    img.onload = () => {
      crop.w = img.naturalWidth;
      crop.h = img.naturalHeight;
      const S = stage.clientWidth;
      crop.base = Math.max(S / crop.w, S / crop.h);   // "cover": the photo fills the circle
      renderCrop();
    };
    img.src = src;

    zoomInput.addEventListener('input', () => {
      crop.zoom = Number(zoomInput.value);
      renderCrop();
    });

    let drag = null;
    stage.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY, ox: crop.ox, oy: crop.oy };
      stage.setPointerCapture(e.pointerId);
      stage.classList.add('dragging');
    });
    stage.addEventListener('pointermove', (e) => {
      if (!drag) return;
      crop.ox = drag.ox + (e.clientX - drag.x);
      crop.oy = drag.oy + (e.clientY - drag.y);
      renderCrop();
    });
    const endDrag = () => { drag = null; stage.classList.remove('dragging'); };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);

    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      crop.zoom = Math.min(3, Math.max(1, crop.zoom - e.deltaY * 0.002));
      zoomInput.value = String(crop.zoom);
      renderCrop();
    }, { passive: false });
  }

  // Keeps the photo covering the circle: clamps the position and applies size.
  function renderCrop() {
    const c = activeCrop;
    if (!c || !c.w) return;

    const S = c.stage.clientWidth;
    const scale = c.base * c.zoom;
    const dw = c.w * scale;
    const dh = c.h * scale;
    const maxX = Math.max(0, (dw - S) / 2);
    const maxY = Math.max(0, (dh - S) / 2);
    c.ox = Math.min(maxX, Math.max(-maxX, c.ox));
    c.oy = Math.min(maxY, Math.max(-maxY, c.oy));

    c.img.style.width = dw + 'px';
    c.img.style.height = dh + 'px';
    c.img.style.left = (S / 2 - dw / 2 + c.ox) + 'px';
    c.img.style.top = (S / 2 - dh / 2 + c.oy) + 'px';
  }

  // Draws exactly what the circle shows into a 256x256 JPEG.
  function cropToDataUrl() {
    const c = activeCrop;
    const S = c.stage.clientWidth;
    const scale = c.base * c.zoom;
    const left = S / 2 - (c.w * scale) / 2 + c.ox;
    const top = S / 2 - (c.h * scale) / 2 + c.oy;

    const canvas = document.createElement('canvas');
    canvas.width = CROP_OUTPUT;
    canvas.height = CROP_OUTPUT;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CROP_OUTPUT, CROP_OUTPUT);
    ctx.drawImage(c.img, -left / scale, -top / scale, S / scale, S / scale, 0, 0, CROP_OUTPUT, CROP_OUTPUT);
    return canvas.toDataURL('image/jpeg', 0.9);
  }

  async function saveCrop() {
    if (!activeCrop || !activeCrop.w) return;
    const button = $('#cropSave');
    button.disabled = true;
    try {
      const dataUrl = cropToDataUrl();
      applyProfile(await api('/profile/avatar', { form: { avatar: dataUrl } }));
      hideModal();
      toast('Profile photo updated.', 'success');
      route();
    } catch (err) {
      toast(err.message, 'error');
      button.disabled = false;
    }
  }

  // Chosen file -> validate -> open the cropper (upload happens after cropping).
  function handleAvatarFile(file) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast('Please choose a PNG, JPG or WebP image.', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast('That image is too large. Please choose one under 8 MB.', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => openCropper(reader.result);
    reader.onerror = () => toast('Could not read that file.', 'error');
    reader.readAsDataURL(file);
  }

  async function removeAvatar() {
    try {
      applyProfile(await api('/profile/avatar/remove', { form: {} }));
      toast('Profile photo removed.', 'success');
      route();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // ---------- Settings ----------

  // Shared password form used on the Settings page.
  async function submitPasswordChange(form) {
    const current = form.currentPassword.value;
    const next = form.newPassword.value;
    const confirm = form.confirmPassword.value;

    const errors = [];
    if (!current) errors.push('Enter your current password.');
    if (next.length < 8) errors.push('New password must be at least 8 characters.');
    if (next !== confirm) errors.push('New passwords do not match.');

    if (errors.length) {
      showFormErrors(errors, form);
      return;
    }

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await api('/auth/change-password', { form: { currentPassword: current, newPassword: next } });
      clearFormErrors(form);
      form.reset();
      toast('Password updated.', 'success');
    } catch (err) {
      showFormErrors([err.message], form);
      form.currentPassword.value = '';
      form.currentPassword.focus();
    } finally {
      button.disabled = false;
    }
  }

  function segmented(group, options, current) {
    return `<div class="seg" role="group" aria-label="${esc(group)}">
      ${Object.entries(options).map(([key, opt]) => `
        <button type="button" data-pref="${group}" data-value="${key}" aria-pressed="${current === key}">${esc(opt.label)}</button>`).join('')}
    </div>`;
  }

  async function viewSettings() {
    const isAdmin = state.profile?.role === 'ADMIN';
    const login = isAdmin ? loginSectionHtml(await api('/settings/content')) : '';
    const brand = isAdmin ? brandSectionHtml() : '';
    const team = isAdmin ? await teamSectionHtml() : '';
    const swatches = Object.entries(ACCENTS).map(([key, a]) => `
      <button type="button" class="swatch" data-pref="accent" data-value="${key}"
        style="--c: rgb(${a.rgb})" aria-label="${esc(a.label)} accent" aria-pressed="${prefs.accent === key}"></button>`).join('');

    const username = state.profile?.username || '';
    const role = state.profile?.role === 'ADMIN' ? 'Administrator' : 'Staff';

    setView(`
      <div class="settings-grid">

        <section class="panel">
          <div class="sec-head">
            <h3>Account</h3>
            <p class="muted">Signed in as <strong>@${esc(username)}</strong> · ${esc(role)}</p>
          </div>
          <form data-pw-form class="stack" novalidate style="gap:14px">
            <div class="form-errors hidden" role="alert" tabindex="-1"></div>
            <label class="field">Current password
              <input type="password" name="currentPassword" autocomplete="current-password">
            </label>
            <label class="field">New password
              <input type="password" name="newPassword" autocomplete="new-password">
            </label>
            <label class="field">Confirm new password
              <input type="password" name="confirmPassword" autocomplete="new-password">
            </label>
            <p class="muted" style="font-size:12px">At least 8 characters. Use a password you don't use elsewhere.</p>
            <div class="modal-actions" style="margin-top:4px">
              <button class="btn primary" type="submit">Update password</button>
            </div>
          </form>
        </section>

        <section class="panel">
          <div class="sec-head">
            <h3>Appearance</h3>
            <p class="muted">Saved to your account. It follows you to any browser, and the sign-in page uses the last one you saved.</p>
          </div>

          <div class="pref-row">
            <div><strong>Theme</strong><div class="muted pref-hint">Light, dark, or follow your system.</div></div>
            ${segmented('theme', { dark: { label: 'Dark' }, light: { label: 'Light' }, system: { label: 'System' } }, prefs.theme)}
          </div>

          <div class="pref-row">
            <div><strong>Font</strong><div class="muted pref-hint">Used across the whole app.</div></div>
            ${segmented('font', FONTS, prefs.font)}
          </div>

          <div class="pref-row">
            <div><strong>Text size</strong><div class="muted pref-hint">Scales the base text.</div></div>
            ${segmented('size', SIZES, prefs.size)}
          </div>

          <div class="pref-row">
            <div><strong>Accent colour</strong><div class="muted pref-hint">Buttons, links and highlights.</div></div>
            <div class="swatches">${swatches}</div>
          </div>

          <div class="modal-actions" style="margin-top:8px">
            <button class="btn ghost" type="button" id="resetPrefs">Reset to defaults</button>
          </div>
        </section>

        ${login}
        ${brand}
        ${team}
      </div>`);
  }

  // ---------- Routing ----------

  const VIEWS = {
    dashboard: ['Dashboard', 'Today at a glance', viewDashboard],
    rooms: ['Rooms', 'Check availability and pick a room', viewRooms],
    book: ['New booking', 'Create a reservation with live pricing', viewBook],
    bookings: ['Bookings', 'Manage check-ins, check-outs and cancellations', viewBookings],
    edit: ['Edit booking', 'Change the guest, dates, room or add-ons', viewEditBooking],
    settings: ['Settings', 'Account, appearance and preferences', viewSettings],
    profile: ['My profile', 'Your name, contact details and photo', viewProfile],
  };

  async function route() {
    // "#/edit/12" -> key "edit", param "12"
    const parts = (location.hash.replace(/^#\//, '') || 'dashboard').split('?')[0].split('/');
    const key = parts[0];
    const param = parts[1] || null;

    // Leaving the edit screen must not leave a half-finished edit behind.
    if (key !== 'edit') state.editing = null;

    // The profile page is for the administrator; staff see their card on the dashboard.
    if (key === 'profile' && state.profile?.role !== 'ADMIN') {
      location.hash = '#/dashboard';
      return;
    }
    const [title, sub, render] = VIEWS[key] || VIEWS.dashboard;

    $$('.nav a').forEach((a) => {
      const active = a.dataset.route === key;
      a.classList.toggle('active', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    $('#pageTitle').textContent = title;
    $('#pageSub').textContent = sub;

    try {
      await render(param);
    } catch (err) {
      setView(`<div class="panel empty"><div class="icon">${svgIcon('alert')}</div>
        <h3>Could not load this page</h3><p class="muted">${esc(err.message)}</p></div>`);
    }
  }

  async function handleAction(action, id, button) {
    if (action === 'invoice') {
      try { await showInvoice(id); } catch (err) { toast(err.message, 'error'); }
      return;
    }

    if (action === 'edit') {
      location.hash = `#/edit/${id}`;
      return;
    }

    if (action === 'cancel') {
      const ok = await confirmDialog('Cancel this booking? The amount will be refunded.', 'Yes, cancel');
      if (!ok) return;
    }

    // Cancelling keeps the record; deleting does not, so the wording says so plainly.
    if (action === 'delete') {
      const ok = await confirmDialog(
        `Delete booking #${id} for good? The guest, add-ons and invoice go with it, and this cannot be undone. `
        + 'To keep the record and free the room, cancel it instead.',
        'Yes, delete it');
      if (!ok) return;
    }

    button.disabled = true;
    try {
      await api(`/bookings/${id}/${action}`, { form: {} });
      const messages = {
        checkin: 'Guest checked in.',
        checkout: 'Guest checked out.',
        cancel: 'Booking cancelled and refunded.',
        delete: `Booking #${id} deleted.`,
      };
      toast(messages[action] || 'Done.', 'success');
      await route();
    } catch (err) {
      toast(err.message, 'error');
      button.disabled = false;
    }
  }

  async function signOut() {
    try { await api('/auth/logout', { form: {} }); } catch (_) { /* leave either way */ }
    location.replace('/login.html');
  }

  // ---------- Events (delegated) ----------

  document.addEventListener('click', (e) => {
    const t = e.target;

    // Copy a contact value (phone or email) to the clipboard.
    const copyBtn = t.closest('[data-copy]');
    if (copyBtn) {
      navigator.clipboard.writeText(copyBtn.dataset.copy)
        .then(() => toast('Copied to clipboard.', 'success'))
        .catch(() => toast('Could not copy. Please copy it manually.', 'error'));
      return;
    }

    // Staff: the avatar buttons (top bar and sidebar) open the Edit profile dialog.
    if (state.profile?.role !== 'ADMIN' && t.closest('#topAvatar, #userCard')) {
      e.preventDefault();
      openProfileModal();
      return;
    }

    // Topbar theme switch: flips between dark and light and remembers it.
    if (t.closest('#themeToggle')) {
      prefs.theme = resolvedTheme() === 'dark' ? 'light' : 'dark';
      savePrefs();
      applyPrefs();
      return;
    }

    if (t.closest('#logoutBtn')) { signOut(); return; }

    // Profile page
    if (t.closest('#avatarPick')) { $('#avatarInput').click(); return; }
    if (t.closest('#avatarRemove')) { removeAvatar(); return; }
    if (t.closest('#editProfile')) { state.profileEditing = true; viewProfile(); return; }
    if (t.closest('#cancelEdit')) { state.profileEditing = false; viewProfile(); return; }
    if (t.closest('#dashEdit')) { openProfileModal(); return; }
    if (t.closest('#cropSave')) { saveCrop(); return; }

    // Settings: segmented controls and swatches
    const pref = t.closest('[data-pref]');
    if (pref) {
      const key = pref.dataset.pref;
      prefs[key] = pref.dataset.value;
      savePrefs();
      applyPrefs();
      $$(`[data-pref="${key}"]`).forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.value === prefs[key]));
      });
      return;
    }

    if (t.closest('#loginContentReset')) {
      const form = $('#loginContentForm');
      Object.entries(LOGIN_DEFAULT_TEXT).forEach(([key, value]) => { form[key].value = value; });
      toast('Default text restored. Click Save to apply it.', 'info');
      return;
    }

    if (t.closest('#resetPrefs')) {
      prefs = { ...DEFAULT_PREFS };
      savePrefs();
      applyPrefs();
      viewSettings();
      toast('Appearance reset to defaults.', 'success');
      return;
    }

    if (t.closest('#modalClose')) { closeModal(); return; }
    if (t.closest('#printBtn')) { window.print(); return; }
    if (t.closest('[data-close]')) { hideModal(); return; }

    const answer = t.closest('[data-answer]');
    if (answer) {
      const resolve = confirmResolve;
      confirmResolve = null;
      hideModal();
      if (resolve) resolve(answer.dataset.answer === '1');
      return;
    }

    const inv = t.closest('[data-invoice]');
    if (inv) {
      showInvoice(inv.dataset.invoice).catch((err) => toast(err.message, 'error'));
      return;
    }

    const action = t.closest('[data-action]');
    if (action) {
      handleAction(action.dataset.action, action.dataset.id, action);
      return;
    }

    const filter = t.closest('[data-filter]');
    if (filter) {
      state.bookingFilter = filter.dataset.filter;
      $$('#statusChips .chip').forEach((c) => {
        const on = c === filter;
        c.classList.toggle('active', on);
        c.setAttribute('aria-pressed', String(on));
      });
      drawBookings();
      return;
    }

    const book = t.closest('[data-book]');
    if (book) {
      state.selectedRoom = Number(book.dataset.book);
      location.hash = '#/book';
      return;
    }

    if (t.closest('#clearDates')) {
      state.dates = { checkIn: '', checkOut: '' };
      $$('#dateForm input').forEach((i) => { i.value = ''; });
      renderRoomGrid();
      return;
    }
  });

  // Close modal when clicking the dimmed backdrop.
  document.addEventListener('click', (e) => {
    if (e.target.id === 'modal') closeModal();
  });

  // Escape closes the modal.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) closeModal();
  });

  document.addEventListener('submit', (e) => {
    if (e.target.id === 'dateForm') {
      e.preventDefault();
      const f = e.target;
      const ci = f.checkIn.value;
      const co = f.checkOut.value;
      if (!ci || !co || ci >= co) {
        toast('Check-out must be after check-in.', 'error');
        return;
      }
      state.dates = { checkIn: ci, checkOut: co };
      renderRoomGrid();
    }

    if (e.target.id === 'bookForm') {
      e.preventDefault();
      submitBooking(e.target, $('#submitBtn'));
    }

    if (e.target.id === 'loginContentForm') {
      e.preventDefault();
      saveLoginContent(e.target);
    }

    if (e.target.id === 'brandForm') {
      e.preventDefault();
      saveBrand(e.target);
    }

    if (e.target.id === 'createUserForm') {
      e.preventDefault();
      createStaff(e.target);
    }

    if (e.target.id === 'profileForm' || e.target.id === 'profileModalForm') {
      e.preventDefault();
      submitProfile(e.target);
    }

    if (e.target.matches('form[data-pw-form]')) {
      e.preventDefault();
      submitPasswordChange(e.target);
    }
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'avatarInput') {
      handleAvatarFile(e.target.files[0]);
      e.target.value = '';
      return;
    }

    const form = e.target.form;
    if (!form || form.id !== 'bookForm') return;

    if (e.target.name === 'checkIn' || e.target.name === 'checkOut') {
      state.dates = { checkIn: form.checkIn.value, checkOut: form.checkOut.value };
      renderRoomPicker();
    }
    updateQuote();
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'bkSearch') {
      state.bookingSearch = e.target.value;
      drawBookings();
    }
  });

  // ---------- Init ----------

  async function init() {
    applyPrefs();

    try { applyBrand(await api('/auth/brand')); } catch (_) { /* keep defaults */ }

    // Require a signed-in session before loading anything.
    let me;
    try {
      me = await api('/auth/me');
    } catch (_) {
      location.replace('/login.html');
      return;
    }
    state.me = me;

    // Load this account's saved appearance, so it works in any browser.
    try {
      const remote = await api('/profile/prefs');
      if (remote.saved) {
        prefs = { ...DEFAULT_PREFS, theme: remote.theme, font: remote.font, size: remote.size, accent: remote.accent };
        localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
        applyPrefs();
      } else {
        savePrefs(); // first time on this account: store the choices made in this browser
      }
    } catch (_) { /* keep the copy saved in this browser */ }

    try {
      applyProfile(await api('/profile'));
    } catch (_) {
      applyProfile({ username: me.username, fullName: me.fullName, role: me.role, avatar: null });
    }

    $('#todayChip').textContent = new Date().toLocaleDateString('en-GB', {
      weekday: 'long', day: 'numeric', month: 'short', year: 'numeric',
    });

    try {
      [state.rooms, state.addons] = await Promise.all([api('/rooms'), api('/addons')]);
      setDbStatus(true);
    } catch (err) {
      setDbStatus(false, err.message);
    }

    window.addEventListener('hashchange', route);
    await route();
  }

  init();
})();
