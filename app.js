const APP_VERSION = '2.1.1';
const AUTO_REFRESH_MS = 60 * 1000;

const DEFAULT_API_URL =
  'https://script.google.com/macros/s/AKfycbz_rLCd0lh90J15FZicH9dxo4O1uukeA1a6QjUxxxtup4pfmoh9Exn1xoIP1CGu4Y7LTQ/exec';
const DEFAULT_GOOGLE_CLIENT_ID =
  '938805880043-ojng7hm3l678kp4nb6n4m3baps5q5kg3.apps.googleusercontent.com';

const SESSION_KEY = 'cg_google_session_v2';
const PALETTE = ['#0f766e', '#14b8a6', '#0284c7', '#6366f1', '#f59e0b', '#e11d48', '#8b5cf6', '#10b981', '#ec4899', '#64748b'];

const state = {
  session: loadSession(),
  data: null,
  activeTab: 'resumen',
  editingTx: null,
  loading: false,
  deferredPrompt: null,
  swReg: null
};

const $ = (id) => document.getElementById(id);

function money(val) {
  return new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(Number(val || 0));
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed.exp && Date.now() > parsed.exp * 1000 - 60000) return null;
    return parsed;
  } catch { return null; }
}

function saveSession(next) {
  state.session = next;
  if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
  else localStorage.removeItem(SESSION_KEY);
}

function showError(msg) {
  const el = $('authError');
  if (!msg) { el.classList.add('hidden'); el.textContent = ''; return; }
  el.textContent = msg;
  el.classList.remove('hidden');
}

function decodeJwtPayload(token) {
  const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(decodeURIComponent(escape(atob(base64))));
}

function initGoogleIdentity() {
  if (!window.google?.accounts?.id) { setTimeout(initGoogleIdentity, 250); return; }
  window.google.accounts.id.initialize({
    client_id: DEFAULT_GOOGLE_CLIENT_ID,
    callback: handleCredential,
    auto_select: false,
    ux_mode: 'popup'
  });
}

function triggerGoogleSignIn() {
  showError('');
  if (!window.google?.accounts?.id) {
    showError('Cargando inicio de sesión de Google… intenta de nuevo en un segundo.');
    return;
  }
  initGoogleIdentity();
  window.google.accounts.id.prompt((notification) => {
    if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
      const wrap = $('gisButtonWrap');
      wrap.innerHTML = '';
      window.google.accounts.id.renderButton(wrap, {
        theme: 'filled_blue', size: 'large', shape: 'pill', text: 'continue_with', width: 300
      });
    }
  });
}

async function handleCredential(resp) {
  try {
    showError('');
    const payload = decodeJwtPayload(resp.credential);
    saveSession({
      idToken: resp.credential,
      email: payload.email,
      name: payload.name || payload.email,
      picture: payload.picture || '',
      exp: payload.exp
    });
    enterApp();
    await loadLiveData();
  } catch (err) {
    showError('No se pudo iniciar sesión: ' + err.message);
  }
}

function enterApp() {
  $('authScreen').classList.add('hidden');
  $('appShell').classList.remove('hidden');
  $('userName').textContent = state.session?.name || 'Héctor';
  $('userEmail').textContent = state.session?.email || '';
  const avatar = $('userAvatar');
  if (state.session?.picture) avatar.innerHTML = `<img src="${escapeHtml(state.session.picture)}" alt="">`;
  else avatar.textContent = (state.session?.name || 'H').slice(0, 1).toUpperCase();
  $('versionText').textContent = `v${APP_VERSION} • Auto-actualización activa`;
}

function logout() {
  saveSession(null);
  state.data = null;
  $('appShell').classList.add('hidden');
  $('authScreen').classList.remove('hidden');
  $('gisButtonWrap').innerHTML = '';
}

async function loadLiveData(silent = false) {
  if (!state.session?.idToken || state.loading) return;
  state.loading = true;
  if (!silent) $('statusText').textContent = 'Sincronizando…';
  try {
    const url = `${DEFAULT_API_URL}?action=dashboard&idToken=${encodeURIComponent(state.session.idToken)}&_t=${Date.now()}`;
    const res = await fetch(url, { method: 'GET', cache: 'no-store' });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Respuesta inválida del servidor.');
    state.data = json;
    const stamp = new Date(json.updatedAt || Date.now()).toLocaleString('es-EC', {
      hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit'
    });
    $('statusText').textContent = `Bolivariano • En vivo ${stamp}`;
    $('lastSyncText').textContent = `Última sync: ${stamp} (auto cada 60 s)`;
    populateCycles();
    renderAll();
  } catch (err) {
    if (!silent) $('statusText').textContent = 'Error de conexión';
    if (/token|no autorizado|unauthorized|expirad/i.test(err.message)) {
      logout();
      showError(err.message);
    } else if (!state.data) {
      $('txList').innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
    }
  } finally {
    state.loading = false;
  }
}

function populateCycles() {
  const sel = $('filterCycle');
  const selG = $('filterCycleGraficos');
  const prev = sel.value;
  const ciclos = state.data?.hector?.ciclos || [];
  const html =
    ciclos.map((c) =>
      `<option value="${escapeHtml(c.id)}">Ciclo ${escapeHtml(c.label)} (${escapeHtml(c.inicio)} → ${escapeHtml(c.fin)})</option>`
    ).join('') +
    '<option value="ALL">Todos los movimientos</option>';
  sel.innerHTML = html;
  if (selG) selG.innerHTML = html;
  if (prev && [...sel.options].some((o) => o.value === prev)) {
    sel.value = prev;
    if (selG) selG.value = prev;
  }
}

function switchTab(target) {
  state.activeTab = target;
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === target));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
  $(`tab-${target}`).classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function renderDonut(containerId, entries) {
  const el = $(containerId);
  const valid = entries.filter((e) => e.value > 0).sort((a, b) => b.value - a.value);
  const total = valid.reduce((s, e) => s + e.value, 0);
  if (!total) {
    el.innerHTML = '<div class="empty-state" style="width:100%">Sin datos para este filtro.</div>';
    return;
  }
  const r = 46;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  const circles = valid.map((e, i) => {
    const frac = e.value / total;
    const dash = Math.max(0.5, frac * circ);
    const color = e.color || PALETTE[i % PALETTE.length];
    const seg = `<circle cx="66" cy="66" r="${r}" fill="none" stroke="${color}" stroke-width="20" stroke-dasharray="${dash} ${circ}" stroke-dashoffset="${-offset}" transform="rotate(-90 66 66)"/>`;
    offset += dash;
    return seg;
  }).join('');

  const legend = valid.map((e, i) => {
    const pct = Math.round((e.value / total) * 100);
    const color = e.color || PALETTE[i % PALETTE.length];
    return `
      <div class="legend-row">
        <div class="legend-left">
          <span class="legend-swatch" style="background:${color}"></span>
          <span class="legend-label">${escapeHtml(e.label)}</span>
        </div>
        <div class="legend-val">${money(e.value)}<span class="legend-pct">${pct}%</span></div>
      </div>`;
  }).join('');

  el.innerHTML = `
    <svg class="donut-svg" viewBox="0 0 132 132">
      <circle cx="66" cy="66" r="${r}" fill="none" stroke="#f1f5f9" stroke-width="20"/>
      ${circles}
      <text x="66" y="63" text-anchor="middle" font-size="11" fill="#64748b" font-weight="600">Total</text>
      <text x="66" y="79" text-anchor="middle" font-size="12.5" fill="#0f172a" font-weight="800">${money(total)}</text>
    </svg>
    <div class="donut-legend">${legend}</div>`;
}

function groupByCategory(list) {
  const map = {};
  list.forEach((tx) => {
    const k = tx.clasificacion || 'Sin clasificar';
    map[k] = (map[k] || 0) + Number(tx.montoTotal || 0);
  });
  return Object.entries(map).map(([label, value]) => ({ label, value }));
}

function openCatModal(tx) {
  state.editingTx = tx;
  const isIn = /ingreso/i.test(tx.flujo);
  const cats = isIn
    ? (state.data?.hector?.categoriasIngreso || ['Sueldo', 'Quincena', 'Transferencia recibida', 'Otros ingresos'])
    : (state.data?.hector?.categoriasEgreso || ['Alimentación', 'Servicios básicos', 'Compras personales', 'Otros egresos']);

  $('modalTxInfo').textContent = `${tx.concepto || tx.categoriaBanco} • ${money(tx.montoTotal)} (${tx.fecha} ${tx.hora || ''})`;
  $('modalStatus').textContent = '';
  $('modalCatGrid').innerHTML = cats.map((cat) =>
    `<button type="button" class="cat-option ${cat === tx.clasificacion ? 'active' : ''}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
  ).join('');
  $('modalCatGrid').querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => saveCategory(btn.dataset.cat));
  });
  $('catModal').classList.remove('hidden');
}

function closeCatModal() {
  state.editingTx = null;
  $('catModal').classList.add('hidden');
}

async function saveCategory(newCat) {
  const tx = state.editingTx;
  if (!tx) return;
  $('modalStatus').textContent = 'Guardando en Google Sheets…';
  try {
    const url = `${DEFAULT_API_URL}?action=updateCategory&idToken=${encodeURIComponent(state.session.idToken)}&id=${encodeURIComponent(tx.id)}&category=${encodeURIComponent(newCat)}`;
    const res = await fetch(url, { method: 'GET', cache: 'no-store' });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'No se pudo guardar.');
    tx.clasificacion = newCat;
    tx.clasificacionManual = true;
    closeCatModal();
    renderAll();
  } catch (err) {
    $('modalStatus').textContent = 'Error: ' + err.message;
  }
}

function renderAll() {
  if (!state.data?.hector) return;
  const hec = state.data.hector;
  const cicloId = $('filterCycle').value;
  const q = $('filterSearch').value.trim().toLowerCase();

  const cycleObj = (hec.ciclos || []).find((c) => c.id === cicloId);
  const movs = (hec.movimientos || []).filter((tx) => {
    if (cicloId !== 'ALL' && tx.cicloId !== cicloId) return false;
    if (q) {
      const hay = `${tx.concepto} ${tx.clasificacion} ${tx.categoriaBanco} ${tx.medio} ${tx.ordenante}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const ingresosList = movs.filter((tx) => /ingreso/i.test(tx.flujo));
  const egresosList = movs.filter((tx) => !/ingreso/i.test(tx.flujo));
  const ingresos = ingresosList.reduce((s, tx) => s + Number(tx.montoTotal || 0), 0);
  const egresos = egresosList.reduce((s, tx) => s + Number(tx.montoTotal || 0), 0);

  const saldoMes = cycleObj && !q ? cycleObj.saldoFinalMes : (ingresos - egresos);
  const saldoHist = cycleObj && cycleObj.saldoFinalHistorico !== null ? cycleObj.saldoFinalHistorico : hec.ultimoSaldo;

  $('negBalanceWarn').classList.toggle('hidden', !((saldoHist || 0) < 0));
  $('kpiSaldoMes').textContent = money(saldoMes);
  $('kpiSaldoHistorico').textContent = money(saldoHist);
  $('kpiIngresos').textContent = money(ingresos);
  $('kpiEgresos').textContent = money(egresos);

  const pct = ingresos > 0 ? Math.min(100, Math.round((egresos / ingresos) * 100)) : 0;
  $('heroProgressBar').style.width = `${pct}%`;
  $('heroProgressText').textContent = ingresos > 0 ? `${pct}% de tus ingresos del ciclo utilizados` : 'Sin ingresos en este filtro';

  $('chartCycleLabel').textContent = cycleObj ? cycleObj.label : 'Todos';
  renderDonut('chartInOut', [
    { label: 'Ingresos', value: ingresos, color: '#059669' },
    { label: 'Egresos', value: egresos, color: '#e11d48' }
  ]);
  renderDonut('chartIngresos', groupByCategory(ingresosList));
  renderDonut('chartEgresos', groupByCategory(egresosList));

  $('txCountLabel').textContent = `${movs.length} movs`;
  $('txList').innerHTML = movs.slice(0, 150).map((tx) => {
    const isIn = /ingreso/i.test(tx.flujo);
    const mesCls = (tx.saldoMes || 0) >= 0 ? 'mes-pos' : 'mes-neg';
    return `
      <article class="tx-card clickable" data-tx-id="${escapeHtml(tx.id)}">
        <div class="tx-row-top">
          <div>
            <div class="tx-title">${escapeHtml(tx.concepto || tx.categoriaBanco)}</div>
            <div class="tx-sub">${escapeHtml(tx.fecha)} ${escapeHtml(tx.hora || '')} • ${escapeHtml(tx.medio)}</div>
            <span class="cat-chip ${isIn ? 'in' : ''} ${tx.clasificacionManual ? 'manual' : ''}">${escapeHtml(tx.clasificacion || 'Sin clasificar')}</span>
          </div>
          <div class="tx-amount ${isIn ? 'in' : 'out'}">${isIn ? '+' : '-'}${money(tx.montoTotal)}</div>
        </div>
        <div class="tx-balances">
          <div class="bal-pill ${mesCls}"><span>Saldo Mes</span><strong>${money(tx.saldoMes)}</strong></div>
          <div class="bal-pill"><span>Saldo Banco</span><strong>${tx.saldoHistorico !== null ? money(tx.saldoHistorico) : '—'}</strong></div>
        </div>
      </article>`;
  }).join('') || '<div class="empty-state">Sin movimientos para este filtro.</div>';

  $('txList').querySelectorAll('[data-tx-id]').forEach((card) => {
    card.addEventListener('click', () => {
      const tx = (hec.movimientos || []).find((m) => m.id === card.dataset.txId);
      if (tx) openCatModal(tx);
    });
  });

  const ciclos = hec.ciclos || [];
  $('cyclesCountLabel').textContent = `${ciclos.length} ciclos`;
  $('cyclesList').innerHTML = ciclos.map((c) => {
    const mesCls = c.saldoFinalMes >= 0 ? 'mes-pos' : 'mes-neg';
    return `
      <article class="tx-card clickable" data-cycle-id="${escapeHtml(c.id)}">
        <div class="tx-row-top">
          <div>
            <div class="tx-title">${escapeHtml(c.label)}</div>
            <div class="tx-sub">${escapeHtml(c.inicio)} → ${escapeHtml(c.fin)} • ${c.movimientosCount} movs</div>
          </div>
          <div class="tx-amount in">+${money(c.ingresos)}</div>
        </div>
        <div class="tx-balances">
          <div class="bal-pill ${mesCls}"><span>Saldo Mes</span><strong>${money(c.saldoFinalMes)}</strong></div>
          <div class="bal-pill"><span>Saldo Banco</span><strong>${c.saldoFinalHistorico !== null ? money(c.saldoFinalHistorico) : '—'}</strong></div>
        </div>
      </article>`;
  }).join('') || '<div class="empty-state">Sin ciclos detectados.</div>';

  $('cyclesList').querySelectorAll('[data-cycle-id]').forEach((card) => {
    card.addEventListener('click', () => {
      $('filterCycle').value = card.dataset.cycleId;
      if ($('filterCycleGraficos')) $('filterCycleGraficos').value = card.dataset.cycleId;
      switchTab('resumen');
      renderAll();
    });
  });

  const hecPend = state.data.pendientes?.hectorCorreos || [];
  $('alertsCountLabel').textContent = `${hecPend.length}`;
  const badge = $('alertBadge');
  badge.textContent = String(hecPend.length);
  badge.classList.toggle('hidden', hecPend.length === 0);
  $('alertsList').innerHTML = hecPend.map((a) => `
    <article class="tx-card">
      <div class="tx-row-top">
        <div>
          <div class="tx-title">Correo pendiente</div>
          <div class="tx-sub">${escapeHtml(a.fecha)} • ${a.intentos} intentos • ${escapeHtml(a.detalle)}</div>
        </div>
        <div class="tx-amount warn">PEND</div>
      </div>
    </article>`).join('') || '<div class="empty-state">Todo al día. 0 correos pendientes.</div>';
}

async function checkRemoteVersion() {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    const meta = await res.json();
    if (meta.version && meta.version !== APP_VERSION) $('updateBanner').classList.remove('hidden');
  } catch (_) {}
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    state.swReg = reg;
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) $('updateBanner').classList.remove('hidden');
      });
    });
  }).catch(() => {});
}

function bindEvents() {
  $('btnGoogleLogin').addEventListener('click', triggerGoogleSignIn);
  $('btnRefresh').addEventListener('click', () => loadLiveData(false));
  $('btnSyncNow').addEventListener('click', () => loadLiveData(false));
  $('btnLogout').addEventListener('click', logout);
  $('filterCycle').addEventListener('change', () => {
    const selG = $('filterCycleGraficos');
    if (selG) selG.value = $('filterCycle').value;
    renderAll();
  });
  if ($('filterCycleGraficos')) {
    $('filterCycleGraficos').addEventListener('change', () => {
      $('filterCycle').value = $('filterCycleGraficos').value;
      renderAll();
    });
  }
  $('filterSearch').addEventListener('input', renderAll);
  $('btnCloseModal').addEventListener('click', closeCatModal);
  $('catModal').addEventListener('click', (e) => { if (e.target === $('catModal')) closeCatModal(); });
  $('btnCheckUpdate').addEventListener('click', async () => {
    if (state.swReg) await state.swReg.update();
    await checkRemoteVersion();
  });
  $('btnReloadApp').addEventListener('click', () => {
    if (state.swReg?.waiting) state.swReg.waiting.postMessage({ type: 'SKIP_WAITING' });
    window.location.reload();
  });
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Auto-actualización en vivo sin tocar botones
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.session?.idToken) loadLiveData(true);
  });
  window.addEventListener('focus', () => {
    if (state.session?.idToken) loadLiveData(true);
  });
  setInterval(() => {
    if (!document.hidden && state.session?.idToken) loadLiveData(true);
  }, AUTO_REFRESH_MS);

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredPrompt = e;
    $('btnInstall').classList.remove('hidden');
    $('btnInstallLogin').classList.remove('hidden');
  });
  const doInstall = async () => {
    if (!state.deferredPrompt) return;
    state.deferredPrompt.prompt();
    await state.deferredPrompt.userChoice;
    state.deferredPrompt = null;
    $('btnInstall').classList.add('hidden');
    $('btnInstallLogin').classList.add('hidden');
  };
  $('btnInstall').addEventListener('click', doInstall);
  $('btnInstallLogin').addEventListener('click', doInstall);
}

(function init() {
  bindEvents();
  initGoogleIdentity();
  registerServiceWorker();
  checkRemoteVersion();
  setInterval(checkRemoteVersion, 5 * 60 * 1000);
  if (state.session?.idToken) {
    enterApp();
    loadLiveData(false);
  }
})();
