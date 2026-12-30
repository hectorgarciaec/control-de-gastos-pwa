const APP_VERSION = '2.0.0';

// Configuración GLOBAL (sin necesidad de guardar nada por dispositivo).
// Son identificadores públicos (no secretos); la seguridad real está en
// Google OAuth 2.0 + validación server-side en Apps Script (APP_ALLOWED_EMAILS).
const DEFAULT_API_URL =
  'https://script.google.com/macros/s/AKfycbz_rLCd0lh90J15FZicH9dxo4O1uukeA1a6QjUxxxtup4pfmoh9Exn1xoIP1CGu4Y7LTQ/exec';
const DEFAULT_GOOGLE_CLIENT_ID =
  '938805880043-ojng7hm3l678kp4nb6n4m3baps5q5kg3.apps.googleusercontent.com';

const SESSION_KEY = 'cg_google_session_v2';

const state = {
  session: loadSession(),
  data: null,
  activeTab: 'resumen',
  deferredPrompt: null,
  swReg: null
};

const $ = (id) => document.getElementById(id);

function money(val) {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD'
  }).format(Number(val || 0));
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed.exp && Date.now() > parsed.exp * 1000 - 60000) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveSession(next) {
  state.session = next;
  if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
  else localStorage.removeItem(SESSION_KEY);
}

function showError(msg) {
  const el = $('authError');
  if (!msg) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  el.textContent = msg;
  el.classList.remove('hidden');
}

function decodeJwtPayload(token) {
  const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(decodeURIComponent(escape(atob(base64))));
}

function initGoogleIdentity() {
  if (!window.google?.accounts?.id) {
    setTimeout(initGoogleIdentity, 250);
    return;
  }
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
        theme: 'filled_blue',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        width: 300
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
  if (state.session?.picture) {
    avatar.innerHTML = `<img src="${escapeHtml(state.session.picture)}" alt="">`;
  } else {
    avatar.textContent = (state.session?.name || 'H').slice(0, 1).toUpperCase();
  }
  $('versionText').textContent = `v${APP_VERSION} • Auto-actualización activa`;
}

function logout() {
  saveSession(null);
  state.data = null;
  $('appShell').classList.add('hidden');
  $('authScreen').classList.remove('hidden');
  $('gisButtonWrap').innerHTML = '';
}

async function loadLiveData() {
  if (!state.session?.idToken) return;
  $('statusText').textContent = 'Sincronizando…';
  try {
    const url = `${DEFAULT_API_URL}?action=dashboard&idToken=${encodeURIComponent(state.session.idToken)}`;
    const res = await fetch(url, { method: 'GET', cache: 'no-store' });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Respuesta inválida del servidor.');
    state.data = json;
    const stamp = new Date(json.updatedAt || Date.now()).toLocaleString('es-EC', {
      hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit'
    });
    $('statusText').textContent = `Bolivariano • Actualizado ${stamp}`;
    $('lastSyncText').textContent = `Última sincronización: ${stamp}`;
    populateCycles();
    renderAll();
  } catch (err) {
    $('statusText').textContent = 'Error de conexión';
    if (/token|no autorizado|unauthorized|expirad/i.test(err.message)) {
      logout();
      showError(err.message);
    } else {
      $('txList').innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
    }
  }
}

function populateCycles() {
  const sel = $('filterCycle');
  const prev = sel.value;
  const ciclos = state.data?.hector?.ciclos || [];
  sel.innerHTML =
    ciclos.map((c) =>
      `<option value="${escapeHtml(c.id)}">Ciclo ${escapeHtml(c.label)} (${escapeHtml(c.inicio)} → ${escapeHtml(c.fin)})</option>`
    ).join('') +
    '<option value="ALL">Todos los movimientos</option>';
  if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
}

function switchTab(target) {
  state.activeTab = target;
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === target));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
  $(`tab-${target}`).classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'instant' });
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

  $('kpiSaldoMes').textContent = money(saldoMes);
  $('kpiSaldoHistorico').textContent = money(saldoHist);
  $('kpiIngresos').textContent = money(ingresos);
  $('kpiEgresos').textContent = money(egresos);

  const pct = ingresos > 0 ? Math.min(100, Math.round((egresos / ingresos) * 100)) : 0;
  $('heroProgressBar').style.width = `${pct}%`;
  $('heroProgressText').textContent = ingresos > 0
    ? `${pct}% de tus ingresos del ciclo utilizados`
    : 'Sin ingresos registrados en este filtro';

  $('txCountLabel').textContent = `${movs.length} movs`;
  $('txList').innerHTML = movs.slice(0, 150).map((tx) => {
    const isIn = /ingreso/i.test(tx.flujo);
    const mesCls = (tx.saldoMes || 0) >= 0 ? 'mes-pos' : 'mes-neg';
    return `
      <article class="tx-card">
        <div class="tx-row-top">
          <div>
            <div class="tx-title">${escapeHtml(tx.concepto || tx.categoria)}</div>
            <div class="tx-sub">${escapeHtml(tx.fecha)} • ${escapeHtml(tx.categoria)} • ${escapeHtml(tx.medio)}</div>
          </div>
          <div class="tx-amount ${isIn ? 'in' : 'out'}">${isIn ? '+' : '-'}${money(tx.montoTotal)}</div>
        </div>
        <div class="tx-balances">
          <div class="bal-pill ${mesCls}"><span>Saldo Mes</span><strong>${money(tx.saldoMes)}</strong></div>
          <div class="bal-pill"><span>Saldo Banco</span><strong>${tx.saldoHistorico !== null ? money(tx.saldoHistorico) : '—'}</strong></div>
        </div>
      </article>`;
  }).join('') || '<div class="empty-state">Sin movimientos para este filtro.</div>';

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

  document.querySelectorAll('[data-cycle-id]').forEach((card) => {
    card.addEventListener('click', () => {
      $('filterCycle').value = card.dataset.cycleId;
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
  $('btnRefresh').addEventListener('click', loadLiveData);
  $('btnSyncNow').addEventListener('click', loadLiveData);
  $('btnLogout').addEventListener('click', logout);
  $('filterCycle').addEventListener('change', renderAll);
  $('filterSearch').addEventListener('input', renderAll);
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
    loadLiveData();
  }
})();
