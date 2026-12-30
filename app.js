const APP_VERSION = '1.1.0';
const DEFAULT_API_URL = 'https://script.google.com/macros/s/AKfycbz_rLCd0lh90J15FZicH9dxo4O1uukeA1a6QjUxxxtup4pfmoh9Exn1xoIP1CGu4Y7LTQ/exec';
const STORAGE_KEYS = {
  clientId: 'cg_google_client_id',
  apiUrl: 'cg_apps_script_url',
  idToken: 'cg_google_id_token',
  user: 'cg_google_user'
};

const state = {
  clientId: localStorage.getItem(STORAGE_KEYS.clientId) || '',
  apiUrl: localStorage.getItem(STORAGE_KEYS.apiUrl) || DEFAULT_API_URL,
  idToken: sessionStorage.getItem(STORAGE_KEYS.idToken) || '',
  user: JSON.parse(sessionStorage.getItem(STORAGE_KEYS.user) || 'null'),
  data: null,
  deferredPrompt: null,
  swReg: null
};

const $ = (id) => document.getElementById(id);

function money(val) {
  return new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(Number(val || 0));
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setStatus(text) { $('statusLine').textContent = text; }

function showError(msg) {
  const el = $('authError');
  if (!msg) { el.classList.add('hidden'); el.textContent = ''; return; }
  el.textContent = msg;
  el.classList.remove('hidden');
}

function saveConfig(clientId, apiUrl) {
  state.clientId = clientId.trim();
  state.apiUrl = apiUrl.trim();
  localStorage.setItem(STORAGE_KEYS.clientId, state.clientId);
  localStorage.setItem(STORAGE_KEYS.apiUrl, state.apiUrl);
  ['inputClientId', 'settingsClientId'].forEach((id) => $(id).value = state.clientId);
  ['inputApiUrl', 'settingsApiUrl'].forEach((id) => $(id).value = state.apiUrl);
}

function initGoogleLogin() {
  const wrap = $('googleBtnWrap');
  wrap.innerHTML = '';
  if (!state.clientId) {
    wrap.innerHTML = '<p class="muted">Ingresa tu Google OAuth Client ID y URL de Apps Script abajo para habilitar el botón de Google.</p>';
    return;
  }
  if (!window.google?.accounts?.id) {
    setTimeout(initGoogleLogin, 300);
    return;
  }
  window.google.accounts.id.initialize({
    client_id: state.clientId,
    callback: (resp) => handleCredential(resp.credential),
    auto_select: false
  });
  window.google.accounts.id.renderButton(wrap, {
    theme: 'filled_blue',
    size: 'large',
    text: 'signin_with',
    shape: 'pill',
    width: 280
  });
}

function decodeJwtPayload(token) {
  const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(decodeURIComponent(escape(atob(base64))));
}

async function handleCredential(credential) {
  try {
    showError('');
    const payload = decodeJwtPayload(credential);
    state.idToken = credential;
    state.user = { email: payload.email, name: payload.name || payload.email };
    sessionStorage.setItem(STORAGE_KEYS.idToken, credential);
    sessionStorage.setItem(STORAGE_KEYS.user, JSON.stringify(state.user));
    enterApp();
    await loadLiveData();
  } catch (err) {
    showError('Error al iniciar sesión: ' + err.message);
  }
}

function logout() {
  state.idToken = '';
  state.user = null;
  state.data = null;
  sessionStorage.removeItem(STORAGE_KEYS.idToken);
  sessionStorage.removeItem(STORAGE_KEYS.user);
  $('appView').classList.add('hidden');
  $('btnLogout').classList.add('hidden');
  $('authCard').classList.remove('hidden');
  setStatus('Sesión cerrada • USD (UTC-5)');
  initGoogleLogin();
}

function enterApp() {
  $('authCard').classList.add('hidden');
  $('appView').classList.remove('hidden');
  $('btnLogout').classList.remove('hidden');
  $('userInfo').textContent = state.user ? `Sesión: ${state.user.name} (${state.user.email})` : '';
  $('versionInfo').textContent = `Versión PWA: v${APP_VERSION}`;
}

async function loadLiveData() {
  if (!state.apiUrl) { setStatus('Falta URL de Apps Script en Ajustes'); return; }
  setStatus('Actualizando desde Google Sheets...');
  try {
    const url = `${state.apiUrl}${state.apiUrl.includes('?') ? '&' : '?'}action=dashboard&idToken=${encodeURIComponent(state.idToken)}`;
    const res = await fetch(url, { method: 'GET', cache: 'no-store' });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Respuesta inválida.');
    state.data = json;
    populateCycles();
    setStatus(`En vivo • ${new Date(json.updatedAt || Date.now()).toLocaleString('es-EC')}`);
    renderAll();
  } catch (err) {
    setStatus('Error de sincronización');
    showError(err.message);
    if (/token|no autorizado|unauthorized/i.test(err.message)) logout();
  }
}

function populateCycles() {
  const sel = $('filterCycle');
  const prev = sel.value;
  const ciclos = state.data?.hector?.ciclos || [];
  sel.innerHTML = ciclos.map((c) =>
    `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)} (${escapeHtml(c.inicio)} → ${escapeHtml(c.fin)})</option>`
  ).join('') + '<option value="ALL">Todos los movimientos</option>';
  if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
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
      const hay = `${tx.concepto} ${tx.categoria} ${tx.medio} ${tx.ordenante}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  let ingresos = 0;
  let egresos = 0;
  movs.forEach((tx) => {
    if (/ingreso/i.test(tx.flujo)) ingresos += Number(tx.montoTotal || 0);
    else egresos += Number(tx.montoTotal || 0);
  });

  const saldoMes = cycleObj ? cycleObj.saldoFinalMes : (ingresos - egresos);
  const saldoHist = cycleObj && cycleObj.saldoFinalHistorico !== null ? cycleObj.saldoFinalHistorico : hec.ultimoSaldo;

  $('kpiIngresos').textContent = money(ingresos);
  $('kpiEgresos').textContent = money(egresos);
  $('kpiSaldoMes').textContent = money(saldoMes);
  $('kpiSaldoMes').className = saldoMes >= 0 ? 'pos' : 'neg';
  $('kpiSaldoHistorico').textContent = money(saldoHist);
  $('kpiSaldoHistorico').className = saldoHist >= 0 ? 'pos' : 'neg';

  $('cycleRangeLabel').textContent = cycleObj
    ? `Ciclo ${cycleObj.label}: ${cycleObj.inicio} → ${cycleObj.fin} (${movs.length} movs)`
    : `${movs.length} movimientos mostrados`;

  $('ledgerBody').innerHTML = movs.slice(0, 150).map((tx) => {
    const isIn = /ingreso/i.test(tx.flujo);
    const cls = isIn ? 'pos' : 'neg';
    return `
      <tr>
        <td class="nowrap">${escapeHtml(tx.fecha)}</td>
        <td>
          <div class="tx-title">${escapeHtml(tx.concepto || tx.categoria)}</div>
          <div class="tx-sub">${escapeHtml(tx.categoria)} • ${escapeHtml(tx.medio)}</div>
        </td>
        <td class="num ${cls}">${isIn ? '+' : '-'}${money(tx.montoTotal)}</td>
        <td class="num ${(tx.saldoMes || 0) >= 0 ? 'pos' : 'neg'}">${money(tx.saldoMes)}</td>
        <td class="num">${tx.saldoHistorico !== null ? money(tx.saldoHistorico) : '—'}</td>
      </tr>`;
  }).join('') || '<tr><td colspan="5" class="muted">Sin movimientos en este filtro.</td></tr>';

  $('cyclesList').innerHTML = (hec.ciclos || []).map((c) => `
    <div class="tx-item">
      <div class="tx-main">
        <div class="tx-title">${escapeHtml(c.label)}</div>
        <div class="tx-sub">${escapeHtml(c.inicio)} → ${escapeHtml(c.fin)} • ${c.movimientosCount} movs • +${money(c.ingresos)} / -${money(c.egresos)}</div>
      </div>
      <div class="tx-amt">
        <div class="${c.saldoFinalMes >= 0 ? 'pos' : 'neg'}">Mes: ${money(c.saldoFinalMes)}</div>
        <div class="tx-bal">Banco: ${c.saldoFinalHistorico !== null ? money(c.saldoFinalHistorico) : '—'}</div>
      </div>
    </div>`).join('') || '<p class="muted">Sin ciclos detectados.</p>';

  const hecPend = state.data.pendientes?.hectorCorreos || [];
  const badge = $('alertBadge');
  badge.textContent = String(hecPend.length);
  badge.classList.toggle('hidden', hecPend.length === 0);
  $('alertsList').innerHTML = hecPend.map((a) => `
    <div class="tx-item">
      <div class="tx-main">
        <div class="tx-title">Correo pendiente</div>
        <div class="tx-sub">${escapeHtml(a.fecha)} • Int: ${a.intentos} • ${escapeHtml(a.detalle)}</div>
      </div>
      <div class="tx-amt warn">PEND</div>
    </div>`).join('') || '<p class="muted">0 correos pendientes.</p>';
}

function setupTabs() {
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
      $(`tab-${target}`).classList.remove('hidden');
      $('filtersBar').classList.toggle('hidden', target !== 'resumen');
    });
  });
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
  $('btnSaveConfig').addEventListener('click', () => { saveConfig($('inputClientId').value, $('inputApiUrl').value); showError(''); initGoogleLogin(); });
  $('btnSaveSettings').addEventListener('click', () => { saveConfig($('settingsClientId').value, $('settingsApiUrl').value); loadLiveData(); });
  $('btnRefresh').addEventListener('click', loadLiveData);
  $('btnSyncNow').addEventListener('click', loadLiveData);
  $('btnLogout').addEventListener('click', logout);
  $('btnCheckUpdate').addEventListener('click', async () => { if (state.swReg) await state.swReg.update(); await checkRemoteVersion(); });
  $('btnReloadApp').addEventListener('click', () => { if (state.swReg?.waiting) state.swReg.waiting.postMessage({ type: 'SKIP_WAITING' }); window.location.reload(); });
  $('filterCycle').addEventListener('change', renderAll);
  $('filterSearch').addEventListener('input', renderAll);
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); state.deferredPrompt = e; $('btnInstall').classList.remove('hidden'); });
  $('btnInstall').addEventListener('click', async () => { if (!state.deferredPrompt) return; state.deferredPrompt.prompt(); await state.deferredPrompt.userChoice; state.deferredPrompt = null; $('btnInstall').classList.add('hidden'); });
}

(function init() {
  saveConfig(state.clientId, state.apiUrl);
  setupTabs();
  bindEvents();
  registerServiceWorker();
  checkRemoteVersion();
  setInterval(checkRemoteVersion, 5 * 60 * 1000);
  if (state.idToken && state.user && state.apiUrl) { enterApp(); loadLiveData(); }
  else initGoogleLogin();
})();
