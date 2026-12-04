(() => {
  'use strict';

  const form = document.getElementById('loginForm');
  const alertBox = document.getElementById('loginError');
  const submitBtn = document.getElementById('loginBtn');
  const submitLabel = submitBtn.querySelector('.submit-label');
  const toggleBtn = document.getElementById('togglePw');
  const passwordInput = form.elements.password;
  const hero = document.getElementById('hero');
  const scene = document.getElementById('scene');

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Match the theme, accent and font the user picked in the app ----------
  const ACCENT_RGB = {
    indigo: '99, 102, 241', emerald: '16, 185, 129', rose: '244, 63, 94', amber: '245, 158, 11', sky: '14, 165, 233',
  };
  const FONT_CSS = {
    inter: '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    system: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    serif: 'Georgia, "Times New Roman", serif',
  };

  function applyLook(p) {
    const theme = p.theme === 'system'
      ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
      : (p.theme === 'light' ? 'light' : 'dark');
    document.documentElement.dataset.theme = theme;

    const root = document.documentElement.style;
    const rgb = ACCENT_RGB[p.accent];
    if (rgb) {
      root.setProperty('--gold', `rgb(${rgb})`);
      // Amber is light enough for dark text; the other accents read better with white text.
      root.setProperty('--on-accent', p.accent === 'amber' ? '#17120a' : '#ffffff');
    }
    if (FONT_CSS[p.font]) root.setProperty('--font-ui', FONT_CSS[p.font]);
    if (p.size === 'small') root.setProperty('--base-size', '13px');
    if (p.size === 'large') root.setProperty('--base-size', '15.5px');
  }

  // Show this browser's last choice at once, then the look saved on the server (the last one any user set).
  try { applyLook(JSON.parse(localStorage.getItem('hr-prefs') || '{}')); } catch (_) { applyLook({}); }
  fetch('/api/auth/look', { cache: 'no-store' })
    .then((res) => (res.ok ? res.json() : null))
    .then((p) => { if (p) applyLook(p); })
    .catch(() => { /* keep the local look */ });

  // ---------- Sign-in page text, edited by the administrator ----------
  fetch('/api/auth/content', { cache: 'no-store' })
    .then((res) => (res.ok ? res.json() : null))
    .then((c) => {
      if (!c) return;
      document.querySelectorAll('[data-content]').forEach((el) => {
        const value = c[el.dataset.content];
        if (value != null) el.textContent = value;
      });
      submitLabel.dataset.label = c.button || 'Sign in';
    })
    .catch(() => { /* keep the defaults in the HTML */ });

  // ---------- Hotel name and tagline from the settings ----------
  fetch('/api/auth/brand', { cache: 'no-store' })
    .then((res) => (res.ok ? res.json() : null))
    .then((b) => {
      if (!b) return;
      const initial = (b.name || 'H').trim().charAt(0).toUpperCase();
      document.querySelectorAll('[data-brand-logo]').forEach((el) => { el.textContent = initial; });
      document.querySelectorAll('[data-brand-name]').forEach((el) => { el.textContent = b.name; });
      document.querySelectorAll('[data-brand-sub]').forEach((el) => { el.textContent = b.tagline; });
      document.title = `Sign in · ${b.name}`;
    })
    .catch(() => { /* keep the defaults */ });

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  function showError(message) {
    alertBox.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
      <span>${esc(message)}</span>`;
    alertBox.classList.remove('hidden');
    // Restart the shake animation on every new error.
    alertBox.style.animation = 'none';
    void alertBox.offsetWidth;
    alertBox.style.animation = '';
  }

  function clearError() {
    alertBox.classList.add('hidden');
    alertBox.innerHTML = '';
  }


  // Already signed in? Go straight to the dashboard.
  fetch('/api/auth/me', { cache: 'no-store' })
    .then((res) => { if (res.ok) location.replace('/'); })
    .catch(() => { /* server unreachable: stay on the sign-in page */ });

  // ---------- A luxury bedroom in a small house, drawn isometric (cutaway view) ----------
  // Drawn once. CSS animates it in: floor and walls build up, furniture settles into place,
  // the lamp switches on, the roof lowers onto the walls, and "Zzz" drift up from the bed.
  function buildTowerSvg() {
    const U = 88;     // one tile in px
    const W = 3;      // room size in tiles
    const H = 156;    // wall height in px
    const E = 0.2;    // roof overhang in tiles
    const mid = W / 2;
    const ridge = H + 70;

    // Isometric projection: tile x/y and height z (px) -> screen point
    const proj = (x, y, z) => [(x - y) * U * 0.866, (x + y) * U * 0.5 - z];
    const pt = (p) => proj(p[0], p[1], p[2]).map((v) => v.toFixed(1)).join(',');
    const at = (x, y, z) => proj(x, y, z).map((v) => v.toFixed(1));
    const poly = (pts, cls) => `<polygon class="${cls}" points="${pts.map(pt).join(' ')}"/>`;
    const line = (a, b, cls) => `<path class="${cls}" d="M${at(...a).join(',')}L${at(...b).join(',')}"/>`;
    // A closed loop of points from a function of angle t (used for rugs, discs and rings)
    const loop = (fn, n, cls) => poly(Array.from({ length: n }, (_, i) => fn((i / n) * Math.PI * 2)), cls);

    // A solid box: a light top and the two faces that face the viewer.
    const box = (x0, x1, y0, y1, z0, z1, color, delay) => `<g class="item" style="--c:${color};--d:${delay}s">`
      + poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], 'h-top')
      + poly([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], 'h-r')
      + poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], 'h-l')
      + '</g>';

    const WOOD = 'var(--t-wood)';
    const UPH = 'var(--t-upholstery)';
    const LINEN = 'var(--t-linen)';
    const CERA = 'var(--t-ceramic)';
    const BRASS = 'var(--t-brass)';

    const floorPts = [[0, 0, 0], [W, 0, 0], [W, W, 0], [0, W, 0]];
    const back = [[0, 0, 0], [W, 0, 0], [W, 0, H], [0, 0, H]];   // back wall, behind the bed
    const side = [[0, 0, 0], [0, W, 0], [0, W, H], [0, 0, H]];   // left wall, with the window

    // Walnut floor planks: long seams along x, staggered short seams along y
    let planks = '';
    for (let k = 1; k < W * 2; k++) planks += line([0, k * 0.5, 0], [W, k * 0.5, 0], 'seam');
    for (let r = 0; r < W * 2; r++) {
      const off = r % 2 ? 0.5 : 0;
      for (let j = 0; j <= W; j++) {
        const x = off + j;
        if (x > 0 && x < W) planks += line([x, r * 0.5, 0], [x, (r + 1) * 0.5, 0], 'seam');
      }
    }

    let body = '';

    // Floor, light pool from the lamp, rug
    body += `<g clip-path="url(#floorClip)">${poly(floorPts, 'floor')}${planks}</g>`;
    body += `<path class="plate" pathLength="1" d="M${floorPts.map(pt).join('L')}Z"/>`;
    const [lx, ly] = at(2.72, 0.3, 0);
    body += `<ellipse class="pool" cx="${lx}" cy="${ly}" rx="150" ry="74"/>`;
    body += loop((t) => [1.7 + 0.95 * Math.cos(t), 2.3 + 0.6 * Math.sin(t), 0.6], 28, 'rug');
    body += loop((t) => [1.7 + 0.78 * Math.cos(t), 2.3 + 0.48 * Math.sin(t), 0.7], 28, 'rug-inner');

    // Soft contact shadows under the furniture
    body += '<g filter="url(#soft)">'
      + poly([[0.85, 0, 0.6], [2.4, 0, 0.6], [2.4, 1.8, 0.6], [0.85, 1.8, 0.6]], 'shadow')
      + poly([[2.45, 0.05, 0.6], [3.0, 0.05, 0.6], [3.0, 0.6, 0.6], [2.45, 0.6, 0.6]], 'shadow')
      + poly([[0.1, 2.3, 0.6], [0.6, 2.3, 0.6], [0.6, 2.8, 0.6], [0.1, 2.8, 0.6]], 'shadow')
      + '</g>';

    // Walls rise from the floor: wainscot, brass trim, window with curtains, framed art
    body += '<g class="wall" style="--d:0.3s">';
    body += poly(back, 'wall-back') + poly(side, 'wall-side');
    body += poly([[0, 0, 0], [W, 0, 0], [W, 0, 46], [0, 0, 46]], 'wainscot');
    body += poly([[0, 0, 0], [0, W, 0], [0, W, 46], [0, 0, 46]], 'wainscot');
    for (let x = 0.5; x < W; x += 0.5) body += line([x, 0, 56], [x, 0, H - 14], 'groove');
    body += line([0, 0, 46], [W, 0, 46], 'trim') + line([0, 0, 46], [0, W, 46], 'trim');
    body += line([0, 0, H - 6], [W, 0, H - 6], 'trim') + line([0, 0, H - 6], [0, W, H - 6], 'trim');
    body += line([0, 0, 6], [W, 0, 6], 'trim-thin') + line([0, 0, 6], [0, W, 6], 'trim-thin');

    // Window on the left wall
    body += poly([[0, 0.9, 60], [0, 2.1, 60], [0, 2.1, 136], [0, 0.9, 136]], 'glass');
    body += poly([[0, 0.9, 60], [0, 2.1, 60], [0, 2.1, 136], [0, 0.9, 136]], 'win-frame');
    body += line([0, 1.5, 60], [0, 1.5, 136], 'frame') + line([0, 0.9, 98], [0, 2.1, 98], 'frame');
    body += poly([[0, 0.82, 56], [0, 2.18, 56], [0, 2.18, 61], [0, 0.82, 61]], 'sill');
    body += line([0, 0.2, 144], [0, 2.8, 144], 'rod');
    body += poly([[0, 0.3, 142], [0, 0.95, 142], [0, 1.0, 22], [0, 0.25, 22]], 'curtain');
    body += poly([[0, 2.05, 142], [0, 2.7, 142], [0, 2.75, 22], [0, 2.0, 22]], 'curtain');
    [0.42, 0.6, 0.78].forEach((y) => { body += line([0, y, 140], [0, y - 0.02, 24], 'fold'); });
    [2.2, 2.4, 2.6].forEach((y) => { body += line([0, y, 140], [0, y + 0.02, 24], 'fold'); });

    // Framed art above the bed, with a brass disc
    body += poly([[0.3, 0, 100], [1.0, 0, 100], [1.0, 0, 140], [0.3, 0, 140]], 'pic-frame');
    body += loop((t) => [0.65 + 0.2 * Math.cos(t), 0, 120 + 15 * Math.sin(t)], 24, 'pic-art');
    body += '</g>';

    // Bed: walnut base, upholstered tufted headboard, linen mattress, gold duvet, pillows
    body += box(0.9, 2.3, 0.02, 1.72, 0, 16, WOOD, 0.9);
    body += box(0.8, 2.4, 0, 0.16, 0, 74, UPH, 0.75);
    let tufts = '';
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 3; j++) {
        const [cx, cy] = at(1.05 + i * 0.36, 0.16, 26 + j * 18);
        tufts += `<circle class="tuft" cx="${cx}" cy="${cy}" r="1.9"/>`;
      }
    }
    body += `<g class="item" style="--d:0.8s">${tufts}</g>`;
    body += box(0.95, 2.25, 0.16, 1.62, 16, 36, LINEN, 1.0);
    body += box(0.92, 2.28, 0.78, 1.68, 36, 43, 'var(--gold)', 1.15);
    body += box(0.92, 2.28, 1.45, 1.68, 43, 44, 'var(--gold-hi)', 1.2);
    body += box(1.0, 1.6, 0.2, 0.6, 36, 54, LINEN, 1.3);
    body += box(1.7, 2.25, 0.2, 0.6, 36, 54, LINEN, 1.3);
    body += box(1.18, 1.92, 0.95, 1.25, 43, 52, 'var(--t-accent)', 1.35);

    // Bedside table with a brass knob, and a ceramic lamp
    body += box(2.5, 2.95, 0.1, 0.55, 0, 36, WOOD, 1.4);
    const [kx, ky] = at(2.72, 0.55, 24);
    body += `<circle class="knob" cx="${kx}" cy="${ky}" r="2.2"/>`;
    body += box(2.66, 2.8, 0.2, 0.4, 36, 42, CERA, 1.5);
    body += box(2.7, 2.76, 0.26, 0.34, 42, 58, BRASS, 1.5);
    body += '<g class="item" style="--d:1.6s">'
      + poly([[2.6, 0.43, 58], [2.86, 0.43, 58], [2.8, 0.37, 76], [2.66, 0.37, 76]], 'shade shade-l')
      + poly([[2.86, 0.17, 58], [2.86, 0.43, 58], [2.8, 0.37, 76], [2.8, 0.23, 76]], 'shade')
      + '</g>';
    const [gx, gy] = at(2.73, 0.3, 56);
    body += `<circle class="lamp-glow" cx="${gx}" cy="${gy}" r="90" fill="url(#lampGlow)"/>`;

    // Potted plant in the corner
    body += box(0.15, 0.55, 2.35, 2.75, 0, 26, CERA, 1.8);
    const [px, py] = at(0.35, 2.55, 50);
    const leaves = [[-28, -10, -30, 'a'], [22, -22, 40, 'b'], [-6, -40, -10, 'c'], [30, -2, 70, 'a'],
      [-34, 6, -60, 'b'], [6, -6, 15, 'c'], [14, -46, -25, 'a']];
    leaves.forEach(([dx, dy, angle, v], i) => {
      body += `<ellipse class="leaf leaf-${v}" style="--d:${(2 + i * 0.12).toFixed(2)}s" `
        + `cx="${(px * 1 + dx).toFixed(1)}" cy="${(py * 1 + dy).toFixed(1)}" rx="22" ry="9" `
        + `transform="rotate(${angle} ${(px * 1 + dx).toFixed(1)} ${(py * 1 + dy).toFixed(1)})"/>`;
    });

    // "Zzz" above the headboard
    [[1.6, 0.05, 96, 16, 0], [1.9, 0.05, 120, 13, 1.2], [2.1, 0.05, 142, 10, 2.4]].forEach(([x, y, z, fs, d]) => {
      const [sx, sy] = at(x, y, z);
      body += `<text class="zz" x="${sx}" y="${sy}" style="--d:${d}s;font-size:${fs}px">z</text>`;
    });

    // Roof: two translucent slopes and a gable, lowered onto the walls last
    body += '<g class="roof-wrap">'
      + poly([[-E, -E, H], [W + E, -E, H], [W + E, mid, ridge], [-E, mid, ridge]], 'roof')
      + poly([[-E, mid, ridge], [W + E, mid, ridge], [W + E, W + E, H], [-E, W + E, H]], 'roof')
      + poly([[W + E, -E, H], [W + E, W + E, H], [W + E, mid, ridge]], 'roof gable')
      + line([-E, -E, H], [W + E, -E, H], 'eave')
      + line([-E, W + E, H], [W + E, W + E, H], 'eave')
      + '</g>';

    return `<svg class="tower" viewBox="-270 -200 540 500" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="floorClip">${poly(floorPts, '')}</clipPath>
        <linearGradient id="wallGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style="stop-color:var(--t-wall-hi)"/>
          <stop offset="1" style="stop-color:var(--t-wall)"/>
        </linearGradient>
        <linearGradient id="floorGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style="stop-color:var(--t-floor-a)"/>
          <stop offset="1" style="stop-color:var(--t-floor-b)"/>
        </linearGradient>
        <linearGradient id="glassGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style="stop-color:var(--gold-hi);stop-opacity:0.95"/>
          <stop offset="1" style="stop-color:var(--gold);stop-opacity:0.3"/>
        </linearGradient>
        <radialGradient id="lampGlow">
          <stop offset="0" style="stop-color:var(--gold-hi);stop-opacity:0.7"/>
          <stop offset="1" style="stop-color:var(--gold-hi);stop-opacity:0"/>
        </radialGradient>
        <radialGradient id="poolGlow">
          <stop offset="0" style="stop-color:var(--gold-hi);stop-opacity:0.32"/>
          <stop offset="1" style="stop-color:var(--gold-hi);stop-opacity:0"/>
        </radialGradient>
        <radialGradient id="groundGrad">
          <stop offset="0" style="stop-color:var(--gold);stop-opacity:0.22"/>
          <stop offset="1" style="stop-color:var(--gold);stop-opacity:0"/>
        </radialGradient>
        <filter id="soft" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="6"/>
        </filter>
      </defs>
      <ellipse class="ground" cx="0" cy="262" rx="250" ry="36"/>
      <ellipse class="ground-shadow" cx="0" cy="252" rx="200" ry="22" filter="url(#soft)"/>
      <g class="house-body">${body}</g>
    </svg>`;
  }

  if (scene) scene.innerHTML = buildTowerSvg();



  // ---------- 3D parallax: the scene tilts toward the mouse ----------
  if (hero && scene && !reduceMotion) {
    const maxTilt = 9; // degrees
    hero.addEventListener('pointermove', (e) => {
      const r = hero.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;   // -0.5 .. 0.5
      const y = (e.clientY - r.top) / r.height - 0.5;
      scene.style.setProperty('--ry', (x * maxTilt).toFixed(2) + 'deg');
      scene.style.setProperty('--rx', (-y * maxTilt).toFixed(2) + 'deg');
    });
    hero.addEventListener('pointerleave', () => {
      scene.style.setProperty('--rx', '0deg');
      scene.style.setProperty('--ry', '0deg');
    });
  }

  toggleBtn.addEventListener('click', () => {
    const show = passwordInput.type === 'password';
    passwordInput.type = show ? 'text' : 'password';
    toggleBtn.setAttribute('aria-pressed', String(show));
    toggleBtn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    passwordInput.focus();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearError();

    const username = form.elements.username.value.trim();
    const password = passwordInput.value;

    if (!username || !password) {
      showError(!username ? 'Please enter your username.' : 'Please enter your password.');
      (!username ? form.elements.username : passwordInput).focus();
      return;
    }

    submitBtn.disabled = true;
    submitLabel.textContent = 'Signing in…';

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ username, password }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) throw new Error(data.error || 'Sign in failed. Please try again.');

      submitLabel.textContent = 'Welcome';
      location.replace('/');
    } catch (err) {
      showError(err.message);
      passwordInput.value = '';
      passwordInput.focus();
      submitBtn.disabled = false;
      submitLabel.textContent = submitLabel.dataset.label || 'Sign in';
    }
  });
})();
