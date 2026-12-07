require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PIN = process.env.ADMIN_PIN || '1234';
const DRIVER_PIN = process.env.DRIVER_PIN || '5678';

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'store.json');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(__dirname, 'public', 'icons'), { recursive: true });

app.use(express.json({ limit: '6mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const defaultStore = () => ({
  cfg: {
    base: 15,
    perKm: 5,
    min: 20,
    free: 350,
    share: 75,
    minPerKm: 4,
  },
  drivers: ['كابتن محمود', 'كابتن أحمد', 'كابتن كريم'],
  rests: [
    {
      id: 1,
      n: 'مشويات النيل بقوص',
      e: '🥩',
      d: 1.5,
      prep: 18,
      lat: 25.9142,
      lng: 32.7634,
      items: [
        ['وجبة مشويات مشكلة', 190, 'grill'],
        ['كفتة سيخ بالطحينة', 145, 'grill'],
        ['طاجن لحم بالبصل', 165, 'meal'],
      ],
    },
    {
      id: 2,
      n: 'بيتزا وفطير قوص',
      e: '🍕',
      d: 2.0,
      prep: 15,
      lat: 25.916,
      lng: 32.765,
      items: [
        ['بيتزا دجاج رانش وسط', 155, 'pizza'],
        ['بيتزا مارجريتا كبيرة', 140, 'pizza'],
        ['فطير شرقي سجق', 125, 'pie'],
      ],
    },
    {
      id: 3,
      n: 'كرسبي وفرخة',
      e: '🍗',
      d: 1.2,
      prep: 14,
      lat: 25.9125,
      lng: 32.7615,
      items: [
        ['وجبة دجاج مقرمش 5 قطع', 160, 'chicken'],
        ['ساندوتش استربس دبل', 110, 'burger'],
        ['بطاطس وصوص جبنة', 55, 'meal'],
      ],
    },
    {
      id: 4,
      n: 'ركن الفطار والحلويات',
      e: '🍳',
      d: 1.0,
      prep: 10,
      lat: 25.915,
      lng: 32.762,
      items: [
        ['وجبة فطار قوص الكاملة', 75, 'egg'],
        ['كنافة بالمانجو', 95, 'dessert'],
        ['براوني شوكولاتة', 65, 'dessert'],
      ],
    },
  ],
  orders: [],
});

function loadDb() {
  try {
    if (!fs.existsSync(DB_FILE)) {
      const init = defaultStore();
      fs.writeFileSync(DB_FILE, JSON.stringify(init, null, 2), 'utf8');
      return init;
    }
    const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    const base = defaultStore();
    return {
      cfg: { ...base.cfg, ...(raw.cfg || {}) },
      drivers: Array.isArray(raw.drivers) && raw.drivers.length ? raw.drivers : base.drivers,
      rests: Array.isArray(raw.rests) && raw.rests.length ? raw.rests : base.rests,
      orders: Array.isArray(raw.orders) ? raw.orders : [],
    };
  } catch {
    return defaultStore();
  }
}

function saveDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

function calcQuote(db, rest, sub) {
  const c = db.cfg;
  const raw = Math.max(Number(c.min) || 0, Math.round((Number(c.base) || 0) + (Number(rest.d) || 0) * (Number(c.perKm) || 0)));
  const fee = Number(c.free) > 0 && sub >= Number(c.free) ? 0 : raw;
  const eta = (Number(rest.prep) || 10) + Math.round((Number(rest.d) || 0) * (Number(c.minPerKm) || 3));
  return { fee, eta, etaMax: eta + 10, total: sub + fee };
}

function checkPin(req, expected) {
  const pin = req.header('x-pin') || req.query.pin || req.body?.pin || '';
  return String(pin) === String(expected);
}

app.get('/api/data', (req, res) => {
  const db = loadDb();
  res.json({ cfg: db.cfg, drivers: db.drivers, rests: db.rests });
});

app.get('/api/admin/check', (req, res) => {
  if (!checkPin(req, ADMIN_PIN)) return res.status(401).json({ error: 'الرقم السري للأدمن غير صحيح' });
  res.json({ ok: true });
});

app.put('/api/admin', (req, res) => {
  if (!checkPin(req, ADMIN_PIN)) return res.status(401).json({ error: 'غير مصرح' });
  const db = loadDb();
  const { rests, cfg, drivers } = req.body || {};

  if (Array.isArray(rests) && rests.length) {
    db.rests = rests
      .filter((r) => r && String(r.n || '').trim())
      .map((r, idx) => ({
        id: Number.isFinite(+r.id) && +r.id > 0 ? +r.id : idx + 1,
        n: String(r.n).trim(),
        e: String(r.e || '🍽️').trim() || '🍽️',
        d: Math.max(0, Number(r.d) || 0),
        prep: Math.max(0, Number(r.prep) || 0),
        lat: r.lat === '' || r.lat == null ? null : Number(r.lat),
        lng: r.lng === '' || r.lng == null ? null : Number(r.lng),
        items: Array.isArray(r.items)
          ? r.items
              .filter((m) => Array.isArray(m) && String(m[0] || '').trim())
              .map((m) => [String(m[0]).trim(), Math.max(0, Number(m[1]) || 0), String(m[2] || 'x')])
          : [],
      }));
  }

  if (cfg && typeof cfg === 'object') {
    db.cfg = {
      base: Math.max(0, Number(cfg.base) ?? db.cfg.base),
      perKm: Math.max(0, Number(cfg.perKm) ?? db.cfg.perKm),
      min: Math.max(0, Number(cfg.min) ?? db.cfg.min),
      free: Math.max(0, Number(cfg.free) ?? db.cfg.free),
      share: Math.max(0, Number(cfg.share) ?? db.cfg.share),
      minPerKm: Math.max(0, Number(cfg.minPerKm) ?? db.cfg.minPerKm),
    };
  }

  if (Array.isArray(drivers) && drivers.length) {
    db.drivers = drivers.map((d) => String(d).trim()).filter(Boolean);
  }

  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/orders', (req, res) => {
  const db = loadDb();
  const { rest: restId, items, cust } = req.body || {};
  const r = db.rests.find((x) => Number(x.id) === Number(restId));
  if (!r) return res.status(400).json({ error: 'المطعم غير موجود' });
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'اختر صنفاً واحداً على الأقل' });
  if (!cust || !String(cust.name || '').trim() || !String(cust.phone || '').trim() || !String(cust.addr || '').trim()) {
    return res.status(400).json({ error: 'أكمل بيانات الاسم ورقم الموبايل والعنوان' });
  }

  const lineItems = [];
  let sub = 0;
  for (const row of items) {
    const idx = Number(row.i);
    const q = Math.max(1, Math.min(50, Number(row.q) || 1));
    const m = r.items[idx];
    if (!m) continue;
    sub += Number(m[1]) * q;
    lineItems.push({ n: m[0], p: Number(m[1]), q });
  }
  if (!lineItems.length) return res.status(400).json({ error: 'الأصناف المختارة غير صالحة' });

  const q = calcQuote(db, r, sub);
  const nextId = db.orders.length ? Math.max(...db.orders.map((o) => Number(o.id) || 0)) + 1 : 101;
  const code = crypto.randomBytes(4).toString('hex');
  const now = Date.now();

  const order = {
    id: nextId,
    code,
    restId: r.id,
    rest: r.n,
    items: lineItems,
    sub,
    fee: q.fee,
    total: q.total,
    eta: q.eta,
    etaMax: q.etaMax,
    etaAt: now + q.eta * 60000,
    time: now,
    status: 'new',
    driver: null,
    takenAt: null,
    loc: null,
    photo: null,
    restLoc: Number.isFinite(r.lat) && Number.isFinite(r.lng) ? { lat: r.lat, lng: r.lng } : null,
    custLoc:
      Number.isFinite(Number(cust.lat)) && Number.isFinite(Number(cust.lng))
        ? { lat: Number(cust.lat), lng: Number(cust.lng) }
        : null,
    cust: {
      name: String(cust.name).trim(),
      phone: String(cust.phone).trim(),
      addr: String(cust.addr).trim(),
      notes: String(cust.notes || '').trim(),
    },
  };

  db.orders.push(order);
  saveDb(db);
  res.json(order);
});

app.get('/api/orders', (req, res) => {
  if (!checkPin(req, ADMIN_PIN)) return res.status(401).json({ error: 'غير مصرح' });
  const db = loadDb();
  const list = db.orders.map(({ photo, ...restOrder }) => ({ ...restOrder, hasPhoto: Boolean(photo) }));
  res.json(list);
});

app.get('/api/orders/:id/photo', (req, res) => {
  if (!checkPin(req, ADMIN_PIN)) return res.status(401).json({ error: 'غير مصرح' });
  const db = loadDb();
  const o = db.orders.find((x) => String(x.id) === String(req.params.id));
  if (!o || !o.photo) return res.status(404).json({ error: 'الصورة غير متوفرة' });
  res.json({ photo: o.photo });
});

app.get('/api/track/:code', (req, res) => {
  const db = loadDb();
  const o = db.orders.find((x) => x.code === req.params.code);
  if (!o) return res.status(404).json({ error: 'الطلب غير موجود' });
  res.json({
    id: o.id,
    code: o.code,
    rest: o.rest,
    total: o.total,
    fee: o.fee,
    eta: o.eta,
    etaMax: o.etaMax,
    etaAt: o.etaAt,
    time: o.time,
    takenAt: o.takenAt,
    status: o.status,
    driver: o.driver,
    loc: o.loc,
    restLoc: o.restLoc,
    custLoc: o.custLoc,
    photo: o.photo,
  });
});

app.get('/api/driver/orders', (req, res) => {
  if (!checkPin(req, DRIVER_PIN)) return res.status(401).json({ error: 'الرقم السري للسائق غير صحيح' });
  const db = loadDb();
  const cutoff = Date.now() - 12 * 3600 * 1000;
  const list = db.orders
    .filter((o) => o.status !== 'done' || (o.deliveredAt || o.time) >= cutoff)
    .map(({ photo, ...restOrder }) => ({ ...restOrder, hasPhoto: Boolean(photo) }));
  res.json({ drivers: db.drivers, cfg: db.cfg, orders: list });
});

app.post('/api/driver/orders/:id/take', (req, res) => {
  if (!checkPin(req, DRIVER_PIN)) return res.status(401).json({ error: 'غير مصرح' });
  const db = loadDb();
  const o = db.orders.find((x) => String(x.id) === String(req.params.id));
  if (!o) return res.status(404).json({ error: 'الطلب غير موجود' });
  if (o.status !== 'new') return res.status(400).json({ error: 'الطلب تم استلامه بالفعل' });
  o.status = 'taken';
  o.driver = String(req.body?.driver || db.drivers[0] || 'كابتن').trim();
  o.takenAt = Date.now();
  o.etaAt = o.takenAt + o.eta * 60000;
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/driver/orders/:id/loc', (req, res) => {
  if (!checkPin(req, DRIVER_PIN)) return res.status(401).json({ error: 'غير مصرح' });
  const db = loadDb();
  const o = db.orders.find((x) => String(x.id) === String(req.params.id));
  if (!o) return res.status(404).json({ error: 'الطلب غير موجود' });
  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return res.status(400).json({ error: 'إحداثيات غير صالحة' });
  o.loc = { lat, lng, t: Date.now() };
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/driver/orders/:id/deliver', (req, res) => {
  if (!checkPin(req, DRIVER_PIN)) return res.status(401).json({ error: 'غير مصرح' });
  const db = loadDb();
  const o = db.orders.find((x) => String(x.id) === String(req.params.id));
  if (!o) return res.status(404).json({ error: 'الطلب غير موجود' });
  o.status = 'done';
  o.deliveredAt = Date.now();
  if (req.body?.photo) o.photo = String(req.body.photo);
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/assist', async (req, res) => {
  const apiKey = process.env.EXTERNAL_API_KEY;
  const baseUrl = (process.env.EXTERNAL_API_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = process.env.EXTERNAL_API_MODEL || 'gpt-4o-mini';
  const prompt = String(req.body?.prompt || '').trim();
  const context = String(req.body?.context || '').trim();

  if (!prompt) return res.status(400).json({ error: 'اكتب نص الطلب أولاً.' });
  if (!apiKey) return res.status(500).json({ error: 'مفتاح EXTERNAL_API_KEY غير مضبوط في ملف .env على الخادم.' });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'system',
            content: 'أنت مساعد ذكي لمنصة طلبات وتوصيل مطاعم قوص. أجب بإيجاز ووضوح باللغة العربية.',
          },
          {
            role: 'user',
            content: context ? `السياق: ${context}
الطلب: ${prompt}` : prompt,
          },
        ],
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return res.status(response.status).json({ error: data?.error?.message || 'تعذر الحصول على رد من خدمة API الخارجية.' });
    }

    const reply = data?.choices?.[0]?.message?.content?.trim() || 'تم استلام الاستجابة بنجاح.';
    return res.json({ reply });
  } catch (err) {
    const isTimeout = err.name === 'AbortError';
    return res.status(isTimeout ? 504 : 502).json({
      error: isTimeout ? 'انتهت مهلة الاتصال بخدمة API الخارجية.' : 'حدث خطأ أثناء الاتصال بخدمة API الخارجية.',
    });
  } finally {
    clearTimeout(timeoutId);
  }
});

app.listen(PORT, () => {
  console.log(`Qous Restaurants server running on http://localhost:${PORT}`);
});
