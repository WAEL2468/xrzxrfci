let PIN = sessionStorage.getItem('drvpin') || '';
let orders = [];
let drivers = [];
let timer = null;
let watchId = null;
let activeDeliverOrderId = null;

async function enter(pin) {
  const data = await api('/api/driver/orders', { pin });
  PIN = pin;
  sessionStorage.setItem('drvpin', pin);
  drivers = data.drivers || ['كابتن'];
  orders = data.orders || [];
  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
  $('#logout').classList.remove('hidden');

  const sel = $('#me');
  const savedName = Store.get('driver_name', drivers[0]);
  sel.innerHTML = drivers.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
  sel.value = drivers.includes(savedName) ? savedName : drivers[0];
  sel.onchange = () => {
    Store.set('driver_name', sel.value);
    render();
  };

  startGps();
  render();
  clearInterval(timer);
  timer = setInterval(poll, 7000);
}

async function poll() {
  try {
    const data = await api('/api/driver/orders', { pin: PIN });
    drivers = data.drivers || drivers;
    orders = data.orders || [];
    render();
  } catch (e) {
    if (e.status === 401) logout();
  }
}

function startGps() {
  const st = $('#gpsState');
  if (!navigator.geolocation) {
    st.innerHTML = '<span class="red">الجهاز لا يدعم GPS</span>';
    return;
  }
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  st.innerHTML = '<span class="sky">جاري تفعيل GPS...</span>';
  watchId = navigator.geolocation.watchPosition(
    async (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      st.innerHTML = `<span class="green">GPS نشط (${lat.toFixed(4)}, ${lng.toFixed(4)})</span>`;
      const me = $('#me').value;
      const mineTaken = orders.filter((o) => o.status === 'taken' && o.driver === me);
      for (const o of mineTaken) {
        api(`/api/driver/orders/${o.id}/loc`, { method: 'POST', pin: PIN, body: { lat, lng } }).catch(() => {});
      }
    },
    () => {
      st.innerHTML = '<span class="red">تأكد من صلاحية الموقع الجغرافي</span>';
    },
    { enableHighAccuracy: true, maximumAge: 8000, timeout: 15000 }
  );
}

function orderCard(o, mode) {
  return `<div class="order">
    <div class="top-r">
      <b>طلب #${o.id.toLocaleString('ar-EG')} • ${esc(o.rest)}</b>
      <span class="st ${o.status}">${STATUS[o.status]}${o.driver ? ' — ' + esc(o.driver) : ''}</span>
    </div>
    <div class="lines">${o.items.map((i) => `${i.q}× ${esc(i.n)}`).join('، ')}</div>
    <div>${esc(o.cust.name)} — <a class="sky" dir="ltr" href="tel:${esc(o.cust.phone)}">${esc(o.cust.phone)}</a> — ${esc(o.cust.addr)}</div>
    <div class="row"><span class="price">${money(o.total)}</span><span class="muted">توصيل ${money(o.fee)} • ${fmtTime(o.time)}</span></div>
    <div class="row">
      ${o.custLoc ? `<a class="btn sm" target="_blank" rel="noopener" href="${mapsLink(o.custLoc)}">📍 موقع العميل</a>` : ''}
      ${mode === 'avail' ? `<button type="button" class="btn pri sm" data-take="${o.id}">استلام الطلب</button>` : ''}
      ${mode === 'mine' ? `<button type="button" class="btn go sm" style="width:auto" data-deliver="${o.id}">تأكيد التسليم (مع صورة اختيارية)</button>` : ''}
    </div>
  </div>`;
}

function render() {
  const me = $('#me').value;
  const mine = orders.filter((o) => o.status === 'taken' && o.driver === me);
  const avail = orders.filter((o) => o.status === 'new');
  const done = orders.filter((o) => o.status === 'done' && (!me || !o.driver || o.driver === me));

  $('#mine').innerHTML = mine.length ? mine.map((o) => orderCard(o, 'mine')).join('') : '<p class="muted">لا توجد طلبات جارية معك حالياً.</p>';
  $('#avail').innerHTML = avail.length ? avail.map((o) => orderCard(o, 'avail')).join('') : '<p class="muted">لا توجد طلبات متاحة الآن.</p>';
  $('#done').innerHTML = done.length ? done.map((o) => orderCard(o, 'done')).join('') : '<p class="muted">لا توجد طلبات مسلمة مؤخراً.</p>';
}

function logout() {
  sessionStorage.removeItem('drvpin');
  PIN = '';
  clearInterval(timer);
  if (watchId != null && navigator.geolocation) navigator.geolocation.clearWatch(watchId);
  $('#app').classList.add('hidden');
  $('#logout').classList.add('hidden');
  $('#login').classList.remove('hidden');
}

document.addEventListener('click', async (e) => {
  const t = e.target;
  const g = (s) => t.closest(s);
  let el;
  if ((el = g('[data-take]'))) {
    try {
      await api(`/api/driver/orders/${el.dataset.take}/take`, {
        method: 'POST',
        pin: PIN,
        body: { driver: $('#me').value },
      });
      toast('تم استلام الطلب');
      await poll();
    } catch (ex) {
      toast(ex.message, true);
    }
  } else if ((el = g('[data-deliver]'))) {
    activeDeliverOrderId = el.dataset.deliver;
    $('#cam').value = '';
    $('#cam').click();
  }
});

$('#cam').addEventListener('change', async (e) => {
  const id = activeDeliverOrderId;
  activeDeliverOrderId = null;
  if (!id) return;
  const file = e.target.files?.[0];
  let photo = null;
  if (file) {
    photo = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }
  try {
    await api(`/api/driver/orders/${id}/deliver`, {
      method: 'POST',
      pin: PIN,
      body: { photo },
    });
    toast('تم تأكيد التسليم بنجاح ✅');
    await poll();
  } catch (ex) {
    toast(ex.message, true);
  }
});

$('#logout').addEventListener('click', logout);
$('#login').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#lerr').textContent = '';
  try {
    await enter($('#pin').value.trim());
  } catch (ex) {
    $('#lerr').textContent = ex.message;
  }
});
if (PIN) enter(PIN).catch(logout);
