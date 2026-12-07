const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];

const TYPES = ['meal', 'pizza', 'grill', 'egg', 'chicken', 'burger', 'pie', 'dessert', 'x'];
const EMOJI = {
  meal: '🍽️',
  pizza: '🍕',
  grill: '🥩',
  egg: '🍳',
  chicken: '🍗',
  burger: '🍔',
  pie: '🥧',
  dessert: '🍰',
  x: '🍴',
};
const STATUS = {
  new: 'جديد',
  taken: 'في الطريق',
  done: 'تم التسليم',
};

const Store = {
  get(k, fallback) {
    try {
      const v = localStorage.getItem('qous_' + k);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('qous_' + k, JSON.stringify(v));
    } catch {}
  },
};

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function money(n) {
  return `${Number(n || 0).toLocaleString('ar-EG')} ج.م`;
}

function mins(ms) {
  return Math.max(0, Math.round(Number(ms || 0) / 60000));
}

function fmtTime(t) {
  if (!t) return '';
  return new Date(t).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

function mapsLink(loc) {
  return `https://maps.google.com/?q=${encodeURIComponent(`${loc.lat},${loc.lng}`)}`;
}

function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('المتصفح لا يدعم تحديد الموقع'));
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          acc: Math.round(pos.coords.accuracy || 15),
        }),
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 }
    );
  });
}

function toast(msg, bad = false) {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.toggle('bad', bad);
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2800);
}

async function api(url, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.pin) headers['x-pin'] = opts.pin;
  const init = {
    method: opts.method || 'GET',
    headers,
  };
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `خطأ (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
