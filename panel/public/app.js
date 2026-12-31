'use strict';

(() => {
  // ---------------------------------------------------------------------------
  // Static SVG icons (trusted constants only — never upstream data)
  // ---------------------------------------------------------------------------
  const stroke = (inner) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

  const ICONS = {
    overview: stroke('<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>'),
    console: stroke('<polyline points="4 17 9 12 4 7"/><line x1="12" y1="19" x2="20" y2="19"/>'),
    mods: stroke('<path d="M12 2.8 20 7.4v9.2L12 21.2l-8-4.6V7.4L12 2.8Z"/><path d="M4 7.4 12 12l8-4.6M12 12v9.2"/>'),
    version: stroke('<path d="M12 3v11"/><path d="m7.5 9.5 4.5 4.5 4.5-4.5"/><path d="M4 20h16"/>'),
    config: stroke('<line x1="4" y1="6" x2="20" y2="6"/><circle cx="9" cy="6" r="2.1"/><line x1="4" y1="12" x2="20" y2="12"/><circle cx="15" cy="12" r="2.1"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="7" cy="18" r="2.1"/>'),
    players: stroke('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),
    logout: stroke('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>'),
    play: stroke('<path d="M7 4.5v15l13-7.5-13-7.5Z" fill="currentColor" stroke="none"/>'),
    restart: stroke('<path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/>'),
    stop: stroke('<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>'),
    cube: stroke('<path d="M12 2.5 21 7.6v9.8L12 22.5l-9-5.1V7.6L12 2.5Z"/><path d="M3.3 7.7 12 12.6l8.7-4.9M12 12.6v9.7"/><path d="m7.5 5.1 9 5.1"/>'),
    memory: stroke('<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>'),
    cpu: stroke('<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>'),
    disk: stroke('<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/>'),
    send: stroke('<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>'),
    warning: stroke('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>'),
    search: stroke('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>'),
    download: stroke('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'),
    refresh: stroke('<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><polyline points="21 3 21 8 16 8"/><polyline points="3 21 3 16 8 16"/>'),
    check: stroke('<polyline points="20 6 9 17 4 12"/>'),
    close: stroke('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
    eye: stroke('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z"/><circle cx="12" cy="12" r="3"/>'),
    eyeOff: stroke('<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>'),
    trash: stroke('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>'),
    link: stroke('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
    shield: stroke('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>'),
    clock: stroke('<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>'),
    info: stroke('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'),
    power: stroke('<path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/>'),
    ban: stroke('<circle cx="12" cy="12" r="9"/><line x1="5.6" y1="5.6" x2="18.4" y2="18.4"/>'),
    network: stroke('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.5 4 5.7 4 9s-1.4 6.5-4 9c-2.6-2.5-4-5.7-4-9s1.4-6.5 4-9Z"/>'),
    backups: stroke('<path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/><path d="M12 7v5l3 2"/>'),
    plus: stroke('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
    edit: stroke('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
    key: stroke('<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 8.8-8.8M15 8l2.5 2.5M18 5l2.5 2.5"/>'),
    copy: stroke('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'),
  };

  const LOADER_INFO = {
    fabric: { label: 'Fabric', desc: 'Lightweight, fast-updating mod loader. Downloads the official Fabric server launcher from meta.fabricmc.net.', hasVersion: true, versionLabel: 'Fabric loader version' },
    forge: { label: 'Forge', desc: 'The classic modding platform. Runs the official Forge installer — this can take several minutes.', hasVersion: true, versionLabel: 'Forge version' },
    neoforge: { label: 'NeoForge', desc: 'Modern fork of Forge for recent Minecraft versions. Runs the official NeoForge installer — this can take several minutes.', hasVersion: true, versionLabel: 'NeoForge version' },
    paper: { label: 'Paper', desc: 'High-performance server software for plugins. It does not load mods, but is great for Vanilla+ servers.', hasVersion: true, versionLabel: 'Paper build' },
    vanilla: { label: 'Vanilla', desc: 'The official Mojang server with no mods or plugins. Maximum compatibility with worlds.', hasVersion: false },
  };

  const VIEW_META = {
    overview: ['Overview', 'Your server at a glance'],
    console: ['Console', 'Live server output and commands'],
    mods: ['Mods', 'Browse and manage Modrinth mods'],
    version: ['Version', 'Install Minecraft server versions and loaders'],
    config: ['Configuration', 'Edit server.properties with descriptions and validation'],
    players: ['Players', 'Online players, whitelist, operators and bans'],
    network: ['Network', 'Playit.gg account, paired agent container and tunnels'],
    backups: ['Backups', 'Backups, storage limits and maintenance'],
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const iconHtml = (name) => ICONS[name] || '';

  function hydrateIcons(root = document) {
    for (const node of $$('[data-icon]', root)) {
      const name = node.getAttribute('data-icon');
      if (ICONS[name]) node.innerHTML = ICONS[name];
    }
  }

  /** Small hyperscript helper. Strings become text nodes (never parsed as HTML). */
  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'html') node.innerHTML = v; // static icon constants only
      else if (k === 'onClick') node.addEventListener('click', v);
      else if (k === 'onInput') node.addEventListener('input', v);
      else if (k === 'onChange') node.addEventListener('change', v);
      else if (k === 'onSubmit') node.addEventListener('submit', v);
      else if (k === 'onKeydown') node.addEventListener('keydown', v);
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k in node && k !== 'list' && k !== 'type' && typeof v !== 'string') node[k] = v;
      else node.setAttribute(k, v === true ? '' : String(v));
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function btn(label, cls, opts = {}) {
    const b = el('button', { class: cls, type: 'button' }, label);
    if (opts.icon) b.prepend(el('span', { class: 'btn-icon', html: iconHtml(opts.icon) }));
    if (opts.onClick) b.addEventListener('click', opts.onClick);
    if (opts.title) b.title = opts.title;
    if (opts.disabled) b.disabled = true;
    return b;
  }

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  const state = {
    user: null,
    csrf: '',
    view: 'overview',
    status: null,
    system: null,
    install: null,
    logs: [],
    players: [],
    maxPlayers: 20,
    activity: [],
    job: null,
    dismissedJobId: null,
    jobLogOpen: false,
    sse: null,
    connected: false,
    pollTimer: null,
    clockTimer: null,
    serverBusy: false,
    consoleFilter: '',
    consoleCleared: false,
    cmdHistory: [],
    cmdIdx: -1,
    modsInited: false,
    modsTab: 'browse',
    mods: [],
    modsLoaded: false,
    modsRestartNeeded: false,
    modsUpdates: null,
    modsCheckingUpdates: false,
    modUpdatesQueue: [],
    modUpdatesBatch: 0,
    search: { q: '', loader: 'fabric', mc: '', sort: 'relevance', offset: 0, limit: 20, total: 0, hits: [], loading: false },
    version: { loader: 'fabric', mcList: null, latest: null, options: [], optionsSeq: 0, initialized: false },
    config: null,
    cfgFilter: '',
    cfgCategory: 'all',
    cfgTab: 'guided',
    cfgRestartRequired: false,
    playersData: null,
    lastPlayersLoadAt: 0,
    settingsSummary: null,
    playit: null,
    playitLoading: false,
    playitLinkTimer: null,
    playitSettingsDraft: null,
    backups: null,
    backupsLoading: false,
    storageDraft: null,
    sessionExpiredAt: 0,
    loginBusy: false,
  };

  // ---------------------------------------------------------------------------
  // Formatting helpers
  // ---------------------------------------------------------------------------
  const pad2 = (n) => String(n).padStart(2, '0');
  function fmtTime(ts) {
    const d = new Date(ts);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }
  function fmtBytes(n) {
    const v = Number(n);
    if (!Number.isFinite(v) || v <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    let x = v;
    while (x >= 1024 && i < units.length - 1) { x /= 1024; i++; }
    return `${x >= 100 || i === 0 ? Math.round(x) : x.toFixed(1)} ${units[i]}`;
  }
  function fmtDuration(ms) {
    let s = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const d = Math.floor(s / 86400); s -= d * 86400;
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    if (d) return `${d}d ${h}h`;
    if (h) return `${h}h ${m}m`;
    if (m) return `${m}m ${s}s`;
    return `${s}s`;
  }
  const fmtNum = (n) => {
    const v = Number(n) || 0;
    try { return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(v); }
    catch { return String(v); }
  };
  function fmtDate(ts) {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }
  const clampPct = (n) => Math.max(0, Math.min(100, Number.isFinite(n) ? n : 0));

  function loaderLabel(loader) {
    const map = { vanilla: 'Vanilla', fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge', paper: 'Paper', quilt: 'Quilt', 'fabric-or-custom': 'Custom / Fabric launcher', unknown: 'Unknown' };
    return map[String(loader || '').toLowerCase()] || String(loader || 'Unknown');
  }
  function modLoaderForInstall(install) {
    const l = String((install && install.loader) || '').toLowerCase();
    if (l.startsWith('fabric')) return 'fabric';
    if (l === 'forge' || l === 'neoforge' || l === 'quilt') return l;
    return null;
  }
  function installDetail(install) {
    if (!install) return '—';
    const parts = [];
    if (install.mcVersion) parts.push(`MC ${install.mcVersion}`);
    if (install.loader === 'paper' && install.build) parts.push(`build ${install.build}`);
    else if (install.loaderVersion) parts.push(install.loaderVersion);
    return parts.length ? parts.join(' · ') : '—';
  }

  // ---------------------------------------------------------------------------
  // Toasts
  // ---------------------------------------------------------------------------
  function toast(message, type = 'info', timeout = 4500) {
    const root = $('#toasts');
    if (!root) return;
    const node = el('div', { class: `toast ${type}` },
      el('span', { class: 'toast-dot' }),
      el('span', { class: 'toast-text' }, String(message))
    );
    root.append(node);
    setTimeout(() => {
      node.classList.add('out');
      setTimeout(() => node.remove(), 240);
    }, timeout);
  }

  function reportError(err, fallback = 'Something went wrong') {
    if (err && err.status === 401) return;
    if (err && err.name === 'AbortError') return;
    toast((err && err.message) || fallback, 'error');
  }

  // ---------------------------------------------------------------------------
  // Modals
  // ---------------------------------------------------------------------------
  function openModal({ title, subtitle, body, wide, actions = [], onClose }) {
    const backdrop = el('div', { class: 'modal-backdrop' });
    const modal = el('div', { class: `modal${wide ? ' wide' : ''}` });
    const head = el('div', { class: 'modal-head' });
    const headText = el('div', {}, el('h3', {}, title));
    if (subtitle) headText.append(el('p', {}, subtitle));
    const closeBtn = el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close' });
    closeBtn.innerHTML = iconHtml('close');
    head.append(headText, closeBtn);

    const bodyEl = el('div', { class: 'modal-body' });
    if (body) {
      if (typeof body === 'string') bodyEl.append(el('p', {}, body));
      else bodyEl.append(body);
    }
    const foot = el('div', { class: 'modal-foot' });

    const close = () => {
      if (!backdrop.isConnected) return;
      backdrop.remove();
      document.removeEventListener('keydown', onKey);
      if (onClose) { try { onClose(); } catch { /* ignore */ } }
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    document.addEventListener('keydown', onKey);
    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(); });

    const api = { close, root: modal, body: bodyEl, foot };
    for (const a of actions) {
      const b = btn(a.label, a.class || 'btn btn-secondary', {
        icon: a.icon,
        onClick: async () => {
          if (b.disabled) return;
          b.disabled = true;
          try {
            const r = a.onClick ? a.onClick(api) : undefined;
            if (r && typeof r.then === 'function') await r;
            if (a.close !== false) close();
          } catch (err) {
            reportError(err, 'Operation failed');
          } finally {
            if (b.isConnected) b.disabled = false;
          }
        },
      });
      if (a.id) b.id = a.id;
      foot.append(b);
    }

    modal.append(head, bodyEl);
    if (actions.length) modal.append(foot);
    backdrop.append(modal);
    document.body.append(backdrop);
    return api;
  }

  function confirmDialog({ title, subtitle, message, body, confirmLabel = 'Confirm', confirmClass = 'btn-primary', onConfirm }) {
    const content = body || el('div', {}, el('p', {}, message || ''));
    openModal({
      title,
      subtitle,
      body: content,
      actions: [
        { label: 'Cancel', class: 'btn btn-ghost' },
        {
          label: confirmLabel,
          class: `btn ${confirmClass}`,
          onClick: async (api) => {
            await onConfirm(api);
          },
        },
      ],
    });
  }

  // ---------------------------------------------------------------------------
  // API client
  // ---------------------------------------------------------------------------
  async function api(method, path, body) {
    const opts = { method, credentials: 'same-origin', headers: {} };
    if (method !== 'GET' && method !== 'HEAD') {
      opts.headers['X-CSRF-Token'] = state.csrf;
      if (body !== undefined) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body);
      }
    }
    let res;
    try {
      res = await fetch(path, opts);
    } catch {
      const err = new Error('Network error — is the panel still running?');
      err.status = 0;
      throw err;
    }
    let data = null;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      try { data = await res.json(); } catch { data = null; }
    }
    if (res.status === 401 && path !== '/api/login') {
      handleSessionExpired();
      const err = new Error('Session expired');
      err.status = 401;
      throw err;
    }
    if (!res.ok) {
      const err = new Error((data && data.error) || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // ---------------------------------------------------------------------------
  // Auth / session lifecycle
  // ---------------------------------------------------------------------------
  function stopClient() {
    if (state.sse) { try { state.sse.close(); } catch { /* ignore */ } state.sse = null; }
    if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; }
    if (state.clockTimer) { clearInterval(state.clockTimer); state.clockTimer = null; }
    state.connected = false;
  }

  function showLogin(message = '') {
    stopClient();
    $('#app').classList.add('hidden');
    $('#login-view').classList.remove('hidden');
    const err = $('#login-error');
    if (err) {
      err.textContent = message || '';
      err.classList.toggle('hidden', !message);
    }
    const pw = $('#login-password');
    if (pw) pw.value = '';
    const submit = $('#login-submit');
    if (submit) { submit.disabled = false; const s = submit.querySelector('span'); if (s) s.textContent = 'Sign in'; }
    setTimeout(() => { if (message) { const p = $('#login-password'); if (p) p.focus(); } }, 30);
  }

  function handleSessionExpired() {
    if (!state.user) return;
    state.user = null;
    state.csrf = '';
    state.sessionExpiredAt = Date.now();
    showLogin('Your session has expired. Please sign in again.');
  }

  function startApp(session) {
    state.user = session.username || 'admin';
    state.csrf = session.csrf || '';
    state.sessionExpiredAt = 0;
    $('#login-view').classList.add('hidden');
    $('#app').classList.remove('hidden');
    hydrateIcons(document);
    initModLoaderSelects();
    setView('overview');
    connectEvents();
    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = setInterval(() => { if (!document.hidden) refreshStatus(); }, 10000);
    if (state.clockTimer) clearInterval(state.clockTimer);
    state.clockTimer = setInterval(tickClock, 1000);
    pushActivity('Connected to panel.', 'info');
  }

  async function submitLogin(e) {
    if (e) e.preventDefault();
    if (state.loginBusy) return;
    const username = $('#login-username').value.trim();
    const password = $('#login-password').value;
    const errEl = $('#login-error');
    errEl.classList.add('hidden');
    if (!username || !password) {
      errEl.textContent = 'Enter your username and password.';
      errEl.classList.remove('hidden');
      return;
    }
    state.loginBusy = true;
    const submit = $('#login-submit');
    submit.disabled = true;
    const label = submit.querySelector('span');
    if (label) label.textContent = 'Signing in…';
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      let data = null;
      try { data = await res.json(); } catch { data = null; }
      if (!res.ok) throw new Error((data && data.error) || `Sign in failed (${res.status})`);
      startApp({ username: data.username || username, csrf: data.csrf, expiresAt: data.expiresAt });
    } catch (err) {
      errEl.textContent = err.message || 'Sign in failed';
      errEl.classList.remove('hidden');
      $('#login-password').select?.();
    } finally {
      state.loginBusy = false;
      submit.disabled = false;
      if (label) label.textContent = 'Sign in';
    }
  }

  async function logout() {
    try { await api('POST', '/api/logout'); } catch { /* ignore */ }
    stopClient();
    state.user = null;
    state.csrf = '';
    location.reload();
  }

  // ---------------------------------------------------------------------------
  // Server-sent events
  // ---------------------------------------------------------------------------
  function setConnected(ok) {
    state.connected = ok;
    const wrap = $('#conn-state');
    if (wrap) wrap.classList.toggle('offline', !ok);
    const text = $('#conn-text');
    if (text) text.textContent = ok ? 'Live · connected' : 'Reconnecting…';
  }

  function connectEvents() {
    if (state.sse) { try { state.sse.close(); } catch { /* ignore */ } }
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/events', { withCredentials: true });
    state.sse = es;
    es.onopen = () => setConnected(true);
    es.onerror = () => {
      if (state.sse !== es) return;
      setConnected(false);
      if (es.readyState === EventSource.CLOSED && state.user) {
        setTimeout(() => { if (state.user && state.sse === es) connectEvents(); }, 3000);
      }
    };
    es.onmessage = (ev) => {
      let data;
      try { data = JSON.parse(ev.data); } catch { return; }
      handleEvent(data);
    };
  }

  function handleEvent(ev) {
    if (!ev || typeof ev !== 'object') return;
    switch (ev.type) {
      case 'snapshot': {
        state.logs = Array.isArray(ev.logs) ? ev.logs : [];
        state.consoleCleared = false;
        renderAllLogs();
        if (ev.install) state.install = ev.install;
        if (ev.status) {
          if (!state.status) state.status = { server: ev.status, system: null, install: ev.install || null, activeJob: null };
          else state.status.server = ev.status;
        }
        if (Array.isArray(ev.players)) state.players = ev.players;
        else if (ev.status && Array.isArray(ev.status.onlinePlayers)) state.players = ev.status.onlinePlayers;
        renderHeaderStatus(); renderHero(); renderOverviewPlayers(); updateControls(); updateUptime(); renderVersionCurrent(); updateModsContext();
        if (ev.activeJob) handleJobUpdate(ev.activeJob);
        else if (state.job && state.job.status === 'running') fetchJob(state.job.id).catch(() => {});
        break;
      }
      case 'log':
        if (ev.log) appendLog(ev.log);
        break;
      case 'logsCleared':
        state.logs = [];
        state.consoleCleared = false;
        renderAllLogs();
        break;
      case 'status':
        if (ev.status) handleServerStatus(ev.status);
        break;
      case 'players':
        if (Array.isArray(ev.players)) {
          state.players = ev.players;
          renderOverviewPlayers();
          renderHero();
          renderPlayersView();
          if (state.view === 'players') loadPlayers().catch(() => {});
        }
        break;
      case 'tps':
        if (state.status && state.status.server) {
          state.status.server.tps = ev.tps;
          renderHero();
        }
        break;
      case 'activity':
        pushActivity(ev.message, ev.level, ev.at);
        break;
      case 'job':
        if (ev.job) handleJobUpdate(ev.job);
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Logs
  // ---------------------------------------------------------------------------
  function logEntryClass(entry) {
    const line = String(entry.line || '');
    const source = entry.source || 'server';
    if (source === 'panel' || source === 'panel-activity' || line.startsWith('[Panel]') || line.startsWith('> ')) return 'panel';
    if (source === 'stderr' || /\b(ERROR|FATAL)\b/.test(line)) return 'error';
    if (/\bException\b/.test(line) || (/\bError\b/.test(line) && !/\b0 errors?\b/i.test(line))) return 'error';
    if (/\bWARN\b/.test(line)) return 'warn';
    if (/joined the game$|left the game$|\[Server thread\/INFO\]: <[A-Za-z0-9_]{1,16}> /.test(line)) return 'chat';
    return 'info';
  }

  function buildLogLine(entry, mini) {
    const lineEl = el('div', { class: `log-line ${logEntryClass(entry)}` },
      el('span', { class: 'log-time' }, fmtTime(entry.t || Date.now())),
      el('span', { class: 'log-text' }, String(entry.line == null ? '' : entry.line))
    );
    if (!mini && state.consoleFilter) applyFilterToLine(lineEl, state.consoleFilter);
    return lineEl;
  }

  function applyFilterToLine(lineEl, filter) {
    const text = (lineEl.querySelector('.log-text')?.textContent || '').toLowerCase();
    const match = text.includes(filter);
    lineEl.classList.toggle('match', match);
    lineEl.classList.toggle('dimmed', !match);
  }

  function renderAllLogs() {
    const mini = $('#ov-console-mini');
    if (mini) {
      mini.replaceChildren();
      const recent = state.logs.slice(-80);
      if (!recent.length) mini.append(el('div', { class: 'mini-empty' }, 'Console output will appear here when the server starts.'));
      for (const entry of recent) mini.append(buildLogLine(entry, true));
      mini.scrollTop = mini.scrollHeight;
    }
    const out = $('#console-output');
    if (out) {
      out.replaceChildren();
      for (const entry of state.logs.slice(-2000)) out.append(buildLogLine(entry, false));
      out.scrollTop = out.scrollHeight;
    }
  }

  function appendLog(entry) {
    state.logs.push(entry);
    if (state.logs.length > 2000) state.logs.splice(0, state.logs.length - 2000);
    const mini = $('#ov-console-mini');
    if (mini) {
      const empty = mini.querySelector('.mini-empty');
      if (empty) empty.remove();
      mini.append(buildLogLine(entry, true));
      while (mini.children.length > 80) mini.firstElementChild.remove();
      mini.scrollTop = mini.scrollHeight;
    }
    const out = $('#console-output');
    if (out) {
      const stick = out.scrollHeight - out.scrollTop - out.clientHeight < 90;
      out.append(buildLogLine(entry, false));
      while (out.children.length > 2000) out.firstElementChild.remove();
      const auto = $('#console-autoscroll');
      if (stick && (!auto || auto.checked)) out.scrollTop = out.scrollHeight;
    }
  }

  function setConsoleFilter(value) {
    state.consoleFilter = String(value || '').trim().toLowerCase();
    const out = $('#console-output');
    if (!out) return;
    for (const lineEl of Array.from(out.children)) {
      if (state.consoleFilter) applyFilterToLine(lineEl, state.consoleFilter);
      else lineEl.classList.remove('match', 'dimmed');
    }
  }

  // ---------------------------------------------------------------------------
  // Server status / overview
  // ---------------------------------------------------------------------------
  function isAlive() {
    const srv = state.status && state.status.server;
    return Boolean(srv && srv.alive);
  }
  function jobRunning() {
    return Boolean(state.job && state.job.status === 'running');
  }
  function pushActivity(message, level = 'info', at = Date.now()) {
    if (!message) return;
    state.activity.unshift({ message: String(message), level, at });
    if (state.activity.length > 60) state.activity.length = 60;
    renderActivity();
  }

  function avatar(name, extra = '') {
    const text = String(name || '?');
    let sum = 0;
    for (let i = 0; i < text.length; i++) sum += text.charCodeAt(i);
    const colors = ['', 'violet', 'amber', 'rose'];
    return el('span', { class: `avatar ${colors[sum % colors.length]} ${extra}`.trim() }, text.slice(0, 1).toUpperCase());
  }

  function playerChip(name) {
    return el('span', { class: 'player-chip' }, avatar(name), el('span', {}, name));
  }

  async function fetchJob(id) {
    try {
      const data = await api('GET', `/api/jobs/${encodeURIComponent(id)}`);
      if (data && data.job) handleJobUpdate(data.job);
    } catch (err) {
      if (err.status === 404) {
        state.job = null;
        renderJob();
        updateControls();
      }
    }
  }

  async function ensureSettingsSummary() {
    if (state.settingsSummary) return;
    try {
      const s = await api('GET', '/api/settings');
      state.settingsSummary = {
        eula: Boolean(s.eula),
        maxPlayers: Number(s.properties && s.properties['max-players']) || 20,
        serverPort: Number(s.properties && s.properties['server-port']) || 25565,
      };
      state.maxPlayers = state.settingsSummary.maxPlayers;
      renderHeaderStatus();
      renderSystemMetrics();
      renderHero();
    } catch { /* non-fatal */ }
  }

  async function refreshStatus() {
    if (!state.user) return;
    try {
      const data = await api('GET', '/api/status');
      if (data) applyStatusData(data);
      await ensureSettingsSummary();
      // The overview only needs online names from /api/status. The player
      // directory scans world data, so refresh it only while that view is open
      // and at a slow cadence (explicit actions still trigger an immediate load).
      if (state.view === 'players' && Date.now() - state.lastPlayersLoadAt > 30000) {
        loadPlayers().catch(() => {});
      }
    } catch (err) {
      if (err.status !== 401) console.warn('[panel] status refresh failed:', err.message);
    }
  }

  function applyStatusData(data) {
    state.status = data;
    if (data.system) state.system = data.system;
    if (data.install) state.install = data.install;
    if (data.server && Array.isArray(data.server.onlinePlayers)) state.players = data.server.onlinePlayers;
    if (data.server && !data.server.alive) state.cfgRestartRequired = false;
    if (data.activeJob && data.activeJob.status === 'running' && (!state.job || state.job.id !== data.activeJob.id)) {
      handleJobUpdate(data.activeJob);
    }
    renderHeaderStatus();
    renderHero();
    renderSystemMetrics();
    renderOverviewPlayers();
    renderPlayersView();
    updateControls();
    updateUptime();
    renderVersionCurrent();
    updateModsContext();
    updateCfgRestartNote();
  }

  function handleServerStatus(status) {
    if (!state.status) state.status = { server: status, system: state.system, install: state.install, activeJob: null };
    else state.status.server = status;
    if (Array.isArray(status.onlinePlayers)) state.players = status.onlinePlayers;
    if (!status.alive) state.cfgRestartRequired = false;
    renderHeaderStatus();
    renderHero();
    renderOverviewPlayers();
    renderPlayersView();
    updateControls();
    updateUptime();
    updateCfgRestartNote();
  }

  function statusLabel(st) {
    return { stopped: 'Stopped', starting: 'Starting', running: 'Running', stopping: 'Stopping', crashed: 'Crashed' }[st] || st || 'Stopped';
  }

  function renderHeaderStatus() {
    const srv = state.status && state.status.server;
    const st = srv ? srv.state : 'stopped';
    const pill = $('#global-status');
    if (pill) pill.className = `status-pill state-${st}`;
    const text = $('#global-status-text');
    if (text) text.textContent = statusLabel(st);
    const dot = $('#hero-dot');
    if (dot) dot.className = `status-dot state-${st}`;
    const heroState = $('#ov-state');
    if (heroState) heroState.textContent = statusLabel(st);
  }

  function renderHero() {
    const srv = state.status && state.status.server;
    const st = srv ? srv.state : 'stopped';
    const install = state.install;
    const badge = $('#ov-loader-badge');
    if (badge) {
      badge.textContent = install ? `${loaderLabel(install.loader)}${install.inferred ? ' · detected' : ''}` : '—';
      badge.className = `badge ${install && install.inferred ? 'badge-warn' : 'badge-success'}`;
    }
    const address = $('#ov-address');
    if (address) {
      const port = (state.settingsSummary && state.settingsSummary.serverPort) || 25565;
      address.textContent = `${location.hostname || 'localhost'}:${port}`;
    }
    const version = $('#ov-version');
    if (version) version.textContent = installDetail(install);
    const tps = $('#ov-tps');
    if (tps) {
      const t = srv && srv.tps ? srv.tps['1m'] : null;
      tps.textContent = Number.isFinite(t) ? `${Number(t).toFixed(1)} TPS` : '—';
    }
    const sub = $('#ov-subline');
    if (sub) {
      let text = 'The server is offline.';
      if (st === 'running') {
        const where = install && install.mcVersion ? ` ${loaderLabel(install.loader)} · Minecraft ${install.mcVersion}` : '';
        text = `Online${where} · ${state.players.length} player${state.players.length === 1 ? '' : 's'} connected.`;
      } else if (st === 'starting') {
        text = 'The server is starting up and loading the world…';
      } else if (st === 'stopping') {
        text = 'Saving the world and shutting down…';
      } else if (st === 'crashed') {
        text = (srv && srv.lastError) || 'The server crashed. Check the console for details.';
      } else if (srv && srv.restartScheduledAt) {
        text = `Restarting automatically in ${Math.max(0, Math.ceil((srv.restartScheduledAt - Date.now()) / 1000))}s…`;
      }
      sub.textContent = text;
    }
    updateUptime();
  }

  function updateUptime() {
    const srv = state.status && state.status.server;
    const out = $('#ov-uptime');
    if (!out) return;
    if (srv && srv.alive && srv.startedAt) out.textContent = fmtDuration(Date.now() - srv.startedAt);
    else out.textContent = '—';
  }

  function renderSystemMetrics() {
    const sys = state.system || {};
    const mem = sys.memory || {};
    const used = mem.usedBytes || 0;
    const limit = mem.limitBytes || 0;
    const setText = (sel, v) => { const n = $(sel); if (n) n.textContent = v; };
    setText('#ov-mem-used', fmtBytes(used));
    setText('#ov-mem-total', limit ? `/ ${fmtBytes(limit)}` : '');
    const memBar = $('#ov-mem-bar');
    if (memBar) memBar.style.width = `${clampPct(limit ? (used / limit) * 100 : 0)}%`;
    const cpu = Number((sys.process && sys.process.cpuPercent) || 0);
    setText('#ov-cpu', `${cpu.toFixed(cpu % 1 ? 1 : 0)}%`);
    setText('#ov-cpu-cores', sys.cpuCount ? `/ ${sys.cpuCount} cores` : '');
    const cpuBar = $('#ov-cpu-bar');
    if (cpuBar) cpuBar.style.width = `${clampPct(sys.cpuCount ? cpu / sys.cpuCount : cpu)}%`;
    const disk = sys.disk || {};
    const diskUsed = disk.usedBytes || 0;
    const diskTotal = disk.totalBytes || 0;
    setText('#ov-disk-used', fmtBytes(diskUsed));
    setText('#ov-disk-total', diskTotal ? `/ ${fmtBytes(diskTotal)}` : '');
    const diskBar = $('#ov-disk-bar');
    if (diskBar) diskBar.style.width = `${clampPct(diskTotal ? (diskUsed / diskTotal) * 100 : 0)}%`;
  }

  function renderOverviewPlayers() {
    const list = $('#ov-player-list');
    const names = state.players || [];
    const max = state.maxPlayers || 20;
    const setText = (sel, v) => { const n = $(sel); if (n) n.textContent = v; };
    setText('#ov-players', String(names.length));
    setText('#ov-max-players', `/ ${max}`);
    setText('#ov-players-sub', names.length ? `${names.length} of ${max} slots in use` : 'No one is playing right now');
    setText('#ov-players-caption', names.length ? `${names.length} online` : 'Currently online');
    if (!list) return;
    list.replaceChildren();
    if (!names.length) {
      list.append(el('span', { class: 'muted-empty' }, isAlive() ? 'No players online right now.' : 'Server is offline.'));
      return;
    }
    for (const name of names) list.append(playerChip(name));
  }

  function renderActivity() {
    const list = $('#ov-activity');
    if (!list) return;
    list.replaceChildren();
    if (!state.activity.length) {
      list.append(el('div', { class: 'muted-empty' }, 'Panel activity will appear here.'));
      return;
    }
    for (const item of state.activity) {
      list.append(el('div', { class: `activity-item ${item.level || 'info'}` },
        el('span', { class: 'activity-dot' }),
        el('span', {}, item.message),
        el('span', { class: 'activity-time' }, fmtTime(item.at))
      ));
    }
  }

  function tickClock() {
    updateUptime();
    const srv = state.status && state.status.server;
    if (srv && srv.state === 'crashed' && srv.restartScheduledAt) renderHero();
  }

  // ---------------------------------------------------------------------------
  // Console commands
  // ---------------------------------------------------------------------------
  async function submitConsoleCommand(raw) {
    const command = String(raw || '').trim();
    if (!command) return false;
    try {
      await api('POST', '/api/server/command', { command });
      if (state.cmdHistory[state.cmdHistory.length - 1] !== command) state.cmdHistory.push(command);
      if (state.cmdHistory.length > 100) state.cmdHistory.shift();
      state.cmdIdx = -1;
      return true;
    } catch (err) {
      reportError(err, 'Failed to send command');
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Background jobs
  // ---------------------------------------------------------------------------
  function handleJobUpdate(job) {
    if (!job || !job.id) return;
    const prev = state.job && state.job.id === job.id ? state.job : null;
    const wasRunning = Boolean(prev && prev.status === 'running');
    state.job = job;
    if (job.status === 'running' && state.dismissedJobId === job.id) state.dismissedJobId = null;
    const justFinished = job.status !== 'running' && wasRunning;
    const finishedUnknown = job.status !== 'running' && !prev;
    renderJob();
    updateControls();
    if (justFinished || finishedUnknown) {
      if (justFinished) {
        if (job.status === 'done') toast(`${job.title} completed`, 'success');
        else toast(job.error || `${job.title} failed`, 'error', 6500);
      }
      onJobFinished(job, justFinished);
    }
  }

  function onJobFinished(job, notify) {
    refreshStatus();
    if (job.type === 'mod-install') {
      if (isAlive()) state.modsRestartNeeded = true;
      updateModsRestartNote();
      if (notify && job.status === 'done') {
        const r = job.result || {};
        const inst = Array.isArray(r.installed) ? r.installed : [];
        const skip = Array.isArray(r.skipped) ? r.skipped : [];
        const deps = inst.filter((x) => x.dependency).length;
        const mainCount = inst.length - deps;
        let msg = inst.length ? `Installed ${mainCount} mod${mainCount === 1 ? '' : 's'}` : 'No new mods were installed';
        if (deps) msg += ` + ${deps} dependenc${deps === 1 ? 'y' : 'ies'}`;
        if (skip.length) msg += ` · skipped ${skip.length}`;
        toast(msg, inst.length ? 'success' : 'warn', 6500);
        if (inst.length && isAlive()) toast('Restart the server to load the new mods.', 'info', 6500);
      }
      if (state.view === 'mods' || state.modsUpdates) loadMods().catch(() => {});
      if (state.modUpdatesQueue.length) {
        if (job.status === 'done') loadMods().finally(() => runNextModUpdate());
        else runNextModUpdate();
      } else if (state.modsUpdates && job.status === 'done') {
        loadModUpdates(true);
      }
    }
    if (job.type === 'import') {
      if (notify && job.status === 'done') {
        const r = job.result || {};
        let msg = `Import complete: ${r.added || 0} added, ${r.replaced || 0} replaced`;
        if (r.safetyBackup) msg += ` · safety backup ${r.safetyBackup}`;
        toast(msg, 'success', 7000);
        if (r.startError) toast(`Imported, but the server did not start: ${r.startError}`, 'warn', 8000);
      }
      state.install = null;
      state.playersData = null;
      ensureSettingsSummary();
      refreshStatus();
      if (state.view === 'backups') loadBackups().catch(() => {});
      if (state.view === 'players') loadPlayers().catch(() => {});
    }
    if (job.type === 'server-install') {
      if (notify && job.status === 'done') {
        const r = job.result || {};
        const meta = r.meta || {};
        toast(`Installed ${loaderLabel(meta.loader)} ${meta.mcVersion || ''}`.trim(), 'success', 6500);
        if (r.startError) toast(`Installed, but the server did not start: ${r.startError}`, 'warn', 8000);
      }
      state.version.optionsSeq++;
      state.version.selectedMc = null;
      if (job.status === 'done' && job.result && job.result.meta) {
        const meta = job.result.meta;
        const newLoader = modLoaderForInstall(meta);
        const loaderSel = $('#mod-loader');
        const mcInput = $('#mod-mc');
        if (newLoader && loaderSel) loaderSel.value = newLoader;
        if (meta.mcVersion && mcInput) mcInput.value = meta.mcVersion;
        updateModsContext();
        if (state.modsInited) runModSearch(true);
      }
      renderVersionCurrent();
      loadMods().catch(() => {});
      if (state.view === 'version') loadVersionView().catch(() => {});
    }
    if (job.type === 'backup' || job.type === 'backup-restore') {
      if (notify && job.status === 'done') {
        const r = job.result || {};
        if (job.type === 'backup-restore') {
          toast(`Restored backup ${r.restored || ''}${r.startError ? ` (server not restarted: ${r.startError})` : ''}`, 'success', 7000);
        } else {
          toast(`Backup ready${r.id ? `: ${r.id}` : ''}`, 'success', 5000);
        }
      }
      if (state.view === 'backups') loadBackups().catch(() => {});
      ensureSettingsSummary();
    }
  }

  function renderJob() {
    const panel = $('#job-panel');
    if (!panel) return;
    const job = state.job;
    if (!job || job.id === state.dismissedJobId) {
      panel.classList.add('hidden');
      return;
    }
    panel.classList.remove('hidden');
    panel.classList.toggle('done', job.status === 'done');
    panel.classList.toggle('error', job.status === 'error');
    const setText = (sel, v) => { const n = $(sel); if (n) n.textContent = v; };
    setText('#job-title', job.title || 'Operation');
    setText('#job-message', job.status === 'error' ? (job.error || job.message || 'Failed') : (job.message || ''));
    const spinner = $('#job-spinner');
    if (spinner) spinner.classList.toggle('hidden', job.status !== 'running');
    const badge = $('#job-status-badge');
    if (badge) {
      badge.className = `badge ${job.status === 'running' ? 'badge-info' : job.status === 'done' ? 'badge-success' : 'badge-danger'}`;
      badge.textContent = job.status === 'running' ? 'Running' : job.status === 'done' ? 'Completed' : 'Failed';
    }
    const toggle = $('#job-toggle-log');
    if (toggle) toggle.textContent = state.jobLogOpen ? 'Hide log' : 'Show log';
    const log = $('#job-log');
    if (log) {
      log.classList.toggle('hidden', !state.jobLogOpen);
      const lines = (job.logs || []).map((l) => `${fmtTime(l.t)}  ${l.line}`);
      log.textContent = lines.join('\n') || 'No output yet.';
      if (state.jobLogOpen && job.status === 'running') log.scrollTop = log.scrollHeight;
    }
    const dismiss = $('#job-dismiss');
    if (dismiss) dismiss.classList.toggle('hidden', job.status === 'running');
  }

  function dismissJob() {
    if (!state.job) return;
    state.dismissedJobId = state.job.id;
    renderJob();
  }

  // ---------------------------------------------------------------------------
  // Mods (Modrinth)
  // ---------------------------------------------------------------------------
  function initModLoaderSelects() {
    const sel = $('#mod-loader');
    if (!sel) return;
    sel.replaceChildren();
    for (const l of ['fabric', 'forge', 'neoforge', 'quilt']) sel.append(el('option', { value: l }, loaderLabel(l)));
  }

  function modIcon(iconUrl, name) {
    const wrap = el('div', { class: 'mod-icon' });
    const fallback = () => { wrap.textContent = String(name || '?').trim().slice(0, 1).toUpperCase() || '?'; };
    if (iconUrl && typeof iconUrl === 'string') {
      const img = el('img', {
        src: `/api/modrinth/icon?url=${encodeURIComponent(iconUrl)}`,
        alt: '',
        loading: 'lazy',
        referrerpolicy: 'no-referrer',
      });
      img.addEventListener('error', () => { img.remove(); fallback(); }, { once: true });
      wrap.append(img);
    } else fallback();
    return wrap;
  }

  function initModsView() {
    if (!state.modsInited) {
      state.modsInited = true;
      const install = state.install;
      const loader = modLoaderForInstall(install) || 'fabric';
      const sel = $('#mod-loader');
      if (sel) sel.value = loader;
      const mc = $('#mod-mc');
      if (mc) mc.value = (install && install.mcVersion) || '';
      updateModsContext();
      runModSearch(true);
      loadMods();
    } else {
      updateModsContext();
      loadMods();
    }
    switchModsTab(state.modsTab);
  }

  function updateModsContext() {
    const install = state.install || {};
    const supported = modLoaderForInstall(install);
    const notice = $('#mods-unsupported');
    if (notice) notice.classList.toggle('hidden', Boolean(supported));
    const noteText = $('#mods-unsupported-text');
    if (!supported && noteText) {
      if (!install.loader || install.loader === 'unknown') {
        noteText.textContent = 'No server installation detected yet. Install Fabric, Forge, NeoForge or Quilt from the Version tab to browse and install mods from Modrinth.';
      } else {
        noteText.textContent = `${loaderLabel(install.loader)} does not load Modrinth mods. Install Fabric, Forge, NeoForge or Quilt from the Version tab to browse and install mods. Paper plugins are not managed here.`;
      }
    }
    const badges = $('#mods-context');
    if (badges) {
      badges.replaceChildren();
      if (supported) {
        badges.append(el('span', { class: 'badge badge-success' }, `${loaderLabel(install.loader)}${install.mcVersion ? ` ${install.mcVersion}` : ''}`));
      }
      const sel = $('#mod-loader');
      const mc = $('#mod-mc');
      const loader = sel ? sel.value : '';
      if (loader) {
        const mcVal = mc && mc.value ? mc.value.trim() : '';
        badges.append(el('span', { class: 'badge badge-muted' }, `Searching ${loaderLabel(loader)}${mcVal ? ` · MC ${mcVal}` : ''}`));
      }
    }
    updateModsRestartNote();
  }

  function updateModsRestartNote() {
    const note = $('#mods-restart-note');
    if (note) note.classList.toggle('hidden', !(state.modsRestartNeeded && isAlive()));
  }

  function switchModsTab(tab) {
    state.modsTab = tab === 'installed' ? 'installed' : 'browse';
    const browse = state.modsTab === 'browse';
    const browseBtn = $('#mods-tab-browse');
    const installedBtn = $('#mods-tab-installed');
    if (browseBtn) browseBtn.classList.toggle('active', browse);
    if (installedBtn) installedBtn.classList.toggle('active', !browse);
    const browsePane = $('#mods-pane-browse');
    const installedPane = $('#mods-pane-installed');
    if (browsePane) browsePane.classList.toggle('hidden', !browse);
    if (installedPane) installedPane.classList.toggle('hidden', browse);
    if (!browse) loadMods();
  }

  async function loadMods() {
    try {
      const data = await api('GET', '/api/mods');
      state.mods = (data && Array.isArray(data.mods)) ? data.mods : [];
      state.modsLoaded = true;
      const count = $('#mods-installed-count');
      if (count) count.textContent = String(state.mods.length);
      renderInstalledMods();
    } catch (err) {
      reportError(err, 'Failed to load installed mods');
    }
  }

  function modUpdateFor(filename) {
    const list = state.modsUpdates && Array.isArray(state.modsUpdates.updates)
      ? state.modsUpdates.updates
      : [];
    return list.find((u) => u.filename === filename) || null;
  }

  async function loadModUpdates(silent = false) {
    if (state.modsCheckingUpdates) return;
    state.modsCheckingUpdates = true;
    const checkBtn = $('#mods-check-updates');
    if (checkBtn) checkBtn.disabled = true;
    try {
      const install = state.install || {};
      const params = new URLSearchParams();
      const loader = modLoaderForInstall(install);
      if (loader) params.set('loader', loader);
      if (install.mcVersion) params.set('mc', install.mcVersion);
      const data = await api('GET', `/api/mods/updates${params.toString() ? `?${params}` : ''}`);
      state.modsUpdates = data || { updates: [], checked: 0 };
      const n = (state.modsUpdates.updates || []).length;
      if (!silent) {
        toast(n ? `${n} mod update${n === 1 ? '' : 's'} available` : 'All mods are up to date', n ? 'info' : 'success', 4500);
      }
    } catch (err) {
      if (!silent) reportError(err, 'Could not check for mod updates');
    } finally {
      state.modsCheckingUpdates = false;
      if (checkBtn) checkBtn.disabled = false;
      renderInstalledMods();
    }
  }

  function startModUpdate(updateOrList) {
    if (jobRunning()) {
      toast('Another operation is already in progress. Wait for it to finish.', 'warn');
      return;
    }
    const list = Array.isArray(updateOrList) ? updateOrList : [updateOrList];
    if (!list.length) return;
    state.modUpdatesBatch = list.length;
    state.modUpdatesQueue = [...list];
    runNextModUpdate();
  }

  async function runNextModUpdate() {
    const update = state.modUpdatesQueue.shift();
    if (!update) {
      state.modUpdatesBatch = 0;
      renderInstalledMods();
      return;
    }
    const install = state.install || {};
    const loader = modLoaderForInstall(install) || (Array.isArray(update.loaders) && update.loaders[0]) || 'fabric';
    const mcVersion = install.mcVersion || (Array.isArray(update.gameVersions) && update.gameVersions[0]) || '';
    if (!mcVersion) {
      toast('Could not determine the server Minecraft version for the mod update.', 'warn');
      state.modUpdatesQueue = [];
      state.modUpdatesBatch = 0;
      return;
    }
    try {
      const res = await api('POST', '/api/modrinth/install', {
        projectId: update.projectId,
        versionId: update.latestVersionId,
        loader,
        mcVersion,
      });
      if (res && res.job) handleJobUpdate(res.job);
      toast(`Updating ${update.title || update.filename}…`, 'info', 3000);
    } catch (err) {
      reportError(err, 'Could not start mod update');
      runNextModUpdate();
    }
  }

  function renderInstalledMods() {
    const list = $('#mods-installed-list');
    const empty = $('#mods-installed-empty');
    if (!list) return;
    list.replaceChildren();
    const mods = state.mods || [];
    if (empty) empty.classList.toggle('hidden', mods.length > 0);
    list.classList.toggle('hidden', mods.length === 0);
    for (const mod of mods) {
      const name = mod.title || mod.baseName || mod.filename;
      const row = el('div', { class: `installed-row${mod.enabled ? '' : ' disabled'}` });
      const main = el('div', { class: 'installed-main' },
        modIcon(mod.iconUrl, name),
        el('div', { style: 'min-width:0' },
          el('div', { class: 'installed-name' }, name),
          el('div', { class: 'installed-file' }, mod.filename)
        )
      );
      const update = modUpdateFor(mod.filename);
      const meta = el('div', { class: 'installed-meta' });
      if (mod.versionNumber) meta.append(el('span', { class: 'badge badge-muted' }, `v${mod.versionNumber}`));
      if (mod.projectId) meta.append(el('span', { class: 'badge badge-info' }, 'Modrinth'));
      meta.append(el('span', { class: 'badge badge-muted' }, fmtBytes(mod.size)));
      if (!mod.enabled) meta.append(el('span', { class: 'badge badge-warn' }, 'Disabled'));
      if (update) {
        meta.append(el('span', { class: 'badge badge-accent' }, update.latestVersionNumber ? `Update v${update.latestVersionNumber}` : 'Update available'));
      }
      const actions = el('div', { class: 'installed-actions' },
        update ? btn('Update', 'btn btn-primary btn-sm', { icon: 'download', disabled: jobRunning(), onClick: () => startModUpdate(update) }) : null,
        btn(mod.enabled ? 'Disable' : 'Enable', 'btn btn-secondary btn-sm', { onClick: () => toggleMod(mod.filename) }),
        btn('Remove', 'btn btn-danger-soft btn-sm', { icon: 'trash', onClick: () => confirmRemoveMod(mod) })
      );
      row.append(main, meta, actions);
      list.append(row);
    }
    const updateAll = $('#mods-update-all');
    const updateAllLabel = $('#mods-update-all-label');
    const updates = state.modsUpdates && Array.isArray(state.modsUpdates.updates) ? state.modsUpdates.updates : [];
    if (updateAll) {
      updateAll.classList.toggle('hidden', updates.length === 0);
      updateAll.disabled = jobRunning() || state.modsCheckingUpdates;
    }
    if (updateAllLabel) {
      updateAllLabel.textContent = updates.length ? `Update all (${updates.length})` : 'Update all';
    }
    const checkBtn = $('#mods-check-updates');
    if (checkBtn) {
      checkBtn.disabled = state.modsCheckingUpdates;
      const label = checkBtn.querySelector('span:last-child');
      if (label) label.textContent = state.modsCheckingUpdates ? 'Checking…' : 'Check updates';
    }
  }

  async function toggleMod(filename) {
    try {
      const res = await api('POST', '/api/mods/toggle', { filename });
      state.modsRestartNeeded = true;
      toast(`Mod ${res && res.enabled ? 'enabled' : 'disabled'}. Restart the server to apply.`, 'success');
      await loadMods();
      updateModsRestartNote();
    } catch (err) {
      reportError(err, 'Failed to toggle mod');
    }
  }

  function confirmRemoveMod(mod) {
    const name = mod.title || mod.baseName || mod.filename;
    confirmDialog({
      title: 'Remove mod?',
      message: `“${name}” (${mod.filename}) will be deleted from the mods folder. This cannot be undone.`,
      confirmLabel: 'Remove mod',
      confirmClass: 'btn-danger',
      onConfirm: async () => {
        await api('POST', '/api/mods/delete', { filename: mod.filename });
        state.modsRestartNeeded = true;
        toast(`Removed ${name}`, 'success');
        await loadMods();
        updateModsRestartNote();
      },
    });
  }

  function updateModsPager() {
    const S = state.search;
    const prev = $('#mod-prev');
    const next = $('#mod-next');
    const info = $('#mod-page-info');
    if (!prev || !next || !info) return;
    const has = S.hits.length > 0;
    prev.disabled = S.loading || !has || S.offset <= 0;
    next.disabled = S.loading || !has || S.offset + S.limit >= S.total;
    const page = has ? Math.floor(S.offset / S.limit) + 1 : 0;
    const pages = has ? Math.max(1, Math.ceil(S.total / S.limit)) : 0;
    info.textContent = has ? `Page ${page} of ${pages}` : '—';
  }

  async function runModSearch(resetOffset = false) {
    const loaderSel = $('#mod-loader');
    const mcInput = $('#mod-mc');
    const qInput = $('#mod-search-input');
    const sortSel = $('#mod-sort');
    const results = $('#mod-results');
    const empty = $('#mod-results-empty');
    if (!loaderSel || !results) return;
    const S = state.search;
    const loader = loaderSel.value || 'fabric';
    const mc = (mcInput && mcInput.value ? mcInput.value : '').trim();
    const q = (qInput && qInput.value ? qInput.value : '').trim();
    const sort = (sortSel && sortSel.value) || 'relevance';
    if (mc && !/^[A-Za-z0-9._+~-]{1,64}$/.test(mc)) {
      toast('Invalid Minecraft version filter', 'warn');
      return;
    }
    if (resetOffset) S.offset = 0;
    S.q = q; S.loader = loader; S.mc = mc; S.sort = sort;
    S.loading = true;
    S.seq = (S.seq || 0) + 1;
    const seq = S.seq;
    const requestedOffset = S.offset;
    updateModsContext();
    if (empty) empty.classList.add('hidden');
    results.replaceChildren(...Array.from({ length: 6 }, () => el('div', { class: 'skeleton-card' })));
    const infoEl = $('#mod-results-info');
    if (infoEl) infoEl.textContent = 'Searching Modrinth…';
    updateModsPager();
    const params = new URLSearchParams({ loader, sort, limit: String(S.limit), offset: String(requestedOffset) });
    if (q) params.set('q', q);
    if (mc) params.set('mc', mc);
    try {
      const data = await api('GET', `/api/modrinth/search?${params.toString()}`);
      if (S.seq !== seq) return;
      S.loading = false;
      S.total = Number(data && data.total) || 0;
      S.hits = data && Array.isArray(data.hits) ? data.hits : [];
      S.offset = requestedOffset;
      renderModResults();
    } catch (err) {
      if (S.seq !== seq) return;
      S.loading = false;
      S.hits = [];
      S.total = 0;
      results.replaceChildren();
      if (empty) {
        const h3 = empty.querySelector('h3');
        const p = empty.querySelector('p');
        if (h3) h3.textContent = 'Search failed';
        if (p) p.textContent = err.message || 'Could not reach Modrinth.';
        empty.classList.remove('hidden');
      }
      if (infoEl) infoEl.textContent = 'Search failed';
      updateModsPager();
      reportError(err, 'Search failed');
    }
  }

  function renderModResults() {
    const results = $('#mod-results');
    const empty = $('#mod-results-empty');
    const infoEl = $('#mod-results-info');
    if (!results) return;
    const S = state.search;
    results.replaceChildren();
    updateModsPager();
    if (!S.hits.length) {
      if (empty) {
        const h3 = empty.querySelector('h3');
        const p = empty.querySelector('p');
        if (h3) h3.textContent = 'No mods found';
        if (p) p.textContent = 'Try a different search term or loosen your version filter.';
        empty.classList.remove('hidden');
      }
      if (infoEl) infoEl.textContent = 'No results';
      return;
    }
    if (empty) empty.classList.add('hidden');
    if (infoEl) {
      const from = S.offset + 1;
      const to = Math.min(S.offset + S.limit, S.total);
      infoEl.textContent = `Showing ${from}–${to} of ${fmtNum(S.total)} mods · ${loaderLabel(S.loader)}${S.mc ? ` · MC ${S.mc}` : ''}`;
    }
    for (const hit of S.hits) results.append(buildModCard(hit));
  }

  function buildModCard(hit) {
    const title = hit.title || hit.slug || hit.projectId || 'Unknown mod';
    const top = el('div', { class: 'mod-card-top' },
      modIcon(hit.iconUrl, title),
      el('div', { class: 'mod-title-wrap' },
        el('div', { class: 'mod-title', title }, title),
        el('div', { class: 'mod-author' }, hit.author ? `by ${hit.author}` : '')
      )
    );
    const desc = el('div', { class: 'mod-desc', title: hit.description || '' }, hit.description || 'No description provided.');
    const tags = el('div', { class: 'mod-tags' });
    for (const cat of (hit.categories || []).slice(0, 4)) tags.append(el('span', { class: 'tag' }, String(cat)));
    for (const v of (hit.versions || []).slice(0, 2)) tags.append(el('span', { class: 'tag' }, `MC ${v}`));
    const foot = el('div', { class: 'mod-card-foot' },
      el('div', { class: 'mod-stats' }, `${fmtNum(hit.downloads)} downloads`),
      el('div', { class: 'mod-actions' },
        btn('Install', 'btn btn-primary btn-sm', { icon: 'download', onClick: () => installModFromHit(hit) }),
        btn('Versions', 'btn btn-secondary btn-sm', { onClick: () => openProjectVersions(hit) })
      )
    );
    return el('div', { class: 'mod-card' }, top, desc, tags, foot);
  }

  async function installModFromHit(hit, versionId) {
    if (jobRunning()) {
      toast('Another operation is already in progress. Wait for it to finish.', 'warn');
      return;
    }
    const loaderSel = $('#mod-loader');
    const mcInput = $('#mod-mc');
    const loader = (loaderSel && loaderSel.value) || modLoaderForInstall(state.install) || 'fabric';
    const mc = ((mcInput && mcInput.value) || '').trim() || (state.install && state.install.mcVersion) || '';
    if (!mc) {
      toast('Enter a Minecraft version first', 'warn');
      return;
    }
    const body = { projectId: hit.projectId || hit.id, loader, mcVersion: mc };
    if (versionId) body.versionId = versionId;
    try {
      const res = await api('POST', '/api/modrinth/install', body);
      if (res && res.job) handleJobUpdate(res.job);
      toast(`Installing ${hit.title || 'mod'}…`, 'info', 3000);
    } catch (err) {
      reportError(err, 'Could not start installation');
    }
  }

  function openProjectVersions(hit) {
    const loaderSel = $('#mod-loader');
    const mcInput = $('#mod-mc');
    const loader = (loaderSel && loaderSel.value) || modLoaderForInstall(state.install) || 'fabric';
    const mc = ((mcInput && mcInput.value) || '').trim() || (state.install && state.install.mcVersion) || '';
    const projectId = hit.projectId || hit.id;
    const body = el('div', {}, el('p', {}, 'Loading compatible versions…'));
    const modal = openModal({
      title: `${hit.title || 'Mod'} — versions`,
      subtitle: `Compatible with ${loaderLabel(loader)}${mc ? ` · Minecraft ${mc}` : ''}`,
      body,
      wide: true,
      actions: [{ label: 'Close', class: 'btn btn-secondary' }],
    });
    (async () => {
      try {
        const params = new URLSearchParams({ loader });
        if (mc) params.set('mc', mc);
        const data = await api('GET', `/api/modrinth/project/${encodeURIComponent(projectId)}/versions?${params.toString()}`);
        body.replaceChildren();
        const versions = (data && data.versions) || [];
        if (!versions.length) {
          body.append(el('p', {}, `No ${loaderLabel(loader)} versions found${mc ? ` for Minecraft ${mc}` : ''}. Try a different loader or version filter.`));
          return;
        }
        const list = el('div', { class: 'version-list' });
        for (const v of versions.slice(0, 40)) {
          const deps = (v.dependencies || []).filter((d) => d.dependencyType === 'required').length;
          const subParts = [
            v.versionNumber ? `v${v.versionNumber}` : null,
            v.versionType || null,
            v.gameVersions && v.gameVersions.length ? `MC ${v.gameVersions.join(', ')}` : null,
            v.datePublished ? fmtDate(v.datePublished) : null,
            `${fmtNum(v.downloads)} downloads`,
          ].filter(Boolean);
          const right = el('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' });
          if (deps) right.append(el('span', { class: 'badge badge-muted' }, `${deps} required dep${deps === 1 ? '' : 's'}`));
          right.append(btn('Install', 'btn btn-primary btn-sm', {
            icon: 'download',
            onClick: async () => {
              modal.close();
              await installModFromHit({ projectId, title: hit.title }, v.id);
            },
          }));
          list.append(el('div', { class: 'version-row' },
            el('div', { class: 'version-row-main' },
              el('div', { class: 'version-row-name' }, v.name || v.versionNumber || v.id),
              el('div', { class: 'version-row-sub' }, subParts.join(' · '))
            ),
            right
          ));
        }
        body.append(list);
      } catch (err) {
        body.replaceChildren(el('p', {}, err.message || 'Could not load versions.'));
        reportError(err, 'Could not load versions');
      }
    })();
  }

  // ---------------------------------------------------------------------------
  // Version / loader installer
  // ---------------------------------------------------------------------------
  function updateLoaderTabs() {
    const active = state.version.loader;
    for (const tab of $$('.loader-tab')) tab.classList.toggle('active', tab.dataset.loader === active);
    const info = LOADER_INFO[active] || LOADER_INFO.fabric;
    const desc = $('#ver-loader-desc');
    if (desc) desc.textContent = info.desc;
    const label = $('#ver-loader-version-label');
    if (label) label.textContent = info.versionLabel || 'Version';
  }

  function setLoaderTab(loader) {
    if (!LOADER_INFO[loader]) return;
    state.version.loader = loader;
    state.version.optionsSeq++;
    updateLoaderTabs();
    loadLoaderOptions();
  }

  function populateMcSelect() {
    const V = state.version;
    const sel = $('#ver-mc');
    if (!sel) return;
    const showAll = Boolean($('#ver-show-snapshots') && $('#ver-show-snapshots').checked);
    const all = V.mcList || [];
    let list = all;
    if (!showAll) list = all.filter((v) => v.type === 'release');
    const ids = new Set(list.map((v) => v.id));
    const install = state.install;
    const candidates = [V.selectedMc, install && install.mcVersion, V.latest].filter(Boolean);
    let extra = null;
    for (const id of candidates) {
      if (id && !ids.has(id) && all.some((v) => v.id === id)) { extra = id; break; }
    }
    sel.replaceChildren();
    if (extra) {
      const meta = all.find((v) => v.id === extra);
      sel.append(el('option', { value: extra }, `${extra}${meta && meta.type !== 'release' ? ` (${meta.type})` : ''}`));
      ids.add(extra);
    }
    for (const v of list) sel.append(el('option', { value: v.id }, `${v.id}${v.type !== 'release' ? ` (${v.type})` : ''}`));
    let chosen = candidates.find((id) => id && ids.has(id));
    if (!chosen) chosen = sel.options.length ? sel.options[0].value : '';
    sel.value = chosen;
    V.selectedMc = chosen || null;
  }

  async function loadVersionView() {
    const V = state.version;
    if (!LOADER_INFO[V.loader]) V.loader = 'fabric';
    updateLoaderTabs();
    if (!V.mcList) {
      try {
        const data = await api('GET', '/api/versions/vanilla');
        V.mcList = data && Array.isArray(data.versions) ? data.versions : [];
        V.latest = (data && data.latest && data.latest.release) || (V.mcList[0] && V.mcList[0].id) || '';
      } catch (err) {
        const status = $('#ver-options-status');
        if (status) { status.textContent = err.message || 'Could not load Minecraft versions'; status.classList.remove('hidden'); status.classList.add('error'); }
        reportError(err, 'Could not load Minecraft versions');
        return;
      }
    }
    populateMcSelect();
    await loadLoaderOptions();
  }

  async function loadLoaderOptions() {
    const V = state.version;
    const loader = V.loader;
    const info = LOADER_INFO[loader] || LOADER_INFO.fabric;
    const mcSel = $('#ver-mc');
    const sel = $('#ver-loader-version');
    const field = $('#ver-loader-version-field');
    const status = $('#ver-options-status');
    if (!sel || !mcSel) return;
    const mc = mcSel.value;
    const seq = ++V.optionsSeq;
    V.options = [];
    const setStatus = (text, isError) => {
      if (!status) return;
      status.textContent = text || '';
      status.classList.toggle('hidden', !text);
      status.classList.toggle('error', Boolean(isError));
    };
    setStatus('');
    if (!info.hasVersion) {
      if (field) field.classList.add('hidden');
      sel.disabled = true;
      sel.replaceChildren();
      updateInstallButton();
      return;
    }
    if (field) field.classList.remove('hidden');
    sel.disabled = true;
    sel.replaceChildren(el('option', { value: '' }, 'Loading…'));
    setStatus('Loading available versions…', false);
    updateInstallButton();
    if (!mc) {
      sel.replaceChildren(el('option', { value: '' }, 'Select a Minecraft version'));
      setStatus('Select a Minecraft version first.', false);
      return;
    }
    let defaultIndex = 0;
    try {
      if (loader === 'fabric') {
        const data = await api('GET', `/api/versions/fabric?mc=${encodeURIComponent(mc)}`);
        if (seq !== V.optionsSeq) return;
        V.options = (data.loaders || []).map((l) => ({ value: l.version, label: `${l.version}${l.stable ? ' · stable' : ''}`, stable: Boolean(l.stable) }));
        const stableIdx = V.options.findIndex((o) => o.stable);
        if (stableIdx >= 0) defaultIndex = stableIdx;
      } else if (loader === 'forge') {
        const data = await api('GET', `/api/versions/forge?mc=${encodeURIComponent(mc)}`);
        if (seq !== V.optionsSeq) return;
        V.options = (data.versions || []).map((v) => ({ value: v, label: v }));
      } else if (loader === 'neoforge') {
        const data = await api('GET', `/api/versions/neoforge?mc=${encodeURIComponent(mc)}`);
        if (seq !== V.optionsSeq) return;
        V.options = (data.versions || []).map((v) => ({ value: v, label: v }));
      } else if (loader === 'paper') {
        const data = await api('GET', `/api/versions/paper?mc=${encodeURIComponent(mc)}`);
        if (seq !== V.optionsSeq) return;
        const builds = Array.isArray(data.builds) ? data.builds : [];
        V.options = builds.map((b) => ({ value: String(b.id), label: `Build ${b.id} · ${b.channel || 'DEFAULT'}` }));
        const stable = builds.findIndex((b) => String(b.channel).toUpperCase() === 'STABLE');
        if (stable >= 0) defaultIndex = stable;
      }
      if (seq !== V.optionsSeq) return;
      sel.replaceChildren();
      if (!V.options.length) {
        sel.append(el('option', { value: '' }, 'No versions available'));
        sel.disabled = true;
        setStatus(`No ${info.label} versions found for Minecraft ${mc}.`, true);
        updateInstallButton();
        return;
      }
      for (const o of V.options) sel.append(el('option', { value: o.value }, o.label));
      sel.disabled = false;
      let chosen = '';
      if (state.install && modLoaderForInstall(state.install) === loader) {
        const cur = loader === 'paper' ? String(state.install.build || '') : String(state.install.loaderVersion || '');
        if (cur && V.options.some((o) => o.value === cur)) chosen = cur;
      }
      if (!chosen) chosen = (V.options[defaultIndex] || V.options[0]).value;
      sel.value = chosen;
      setStatus('');
    } catch (err) {
      if (seq !== V.optionsSeq) return;
      sel.replaceChildren(el('option', { value: '' }, 'Unavailable'));
      sel.disabled = true;
      setStatus(err.message || 'Could not load versions', true);
    }
    updateInstallButton();
  }

  function updateInstallButton() {
    const V = state.version;
    const info = LOADER_INFO[V.loader] || LOADER_INFO.fabric;
    const label = $('#ver-install-label');
    if (label) label.textContent = `Install ${info.label}`;
    const btnEl = $('#ver-install-btn');
    if (!btnEl) return;
    const mcSel = $('#ver-mc');
    const sel = $('#ver-loader-version');
    let disabled = jobRunning() || state.serverBusy;
    if (!mcSel || !mcSel.value) disabled = true;
    if (info.hasVersion && (!sel || sel.disabled || !sel.value)) disabled = true;
    btnEl.disabled = disabled;
  }

  function renderVersionCurrent() {
    const box = $('#version-current');
    const badge = $('#ver-current-inferred');
    if (!box) return;
    const install = state.install;
    box.replaceChildren();
    if (!install) {
      box.append(el('div', { class: 'muted-empty' }, 'No server installation detected yet.'));
      if (badge) badge.classList.add('hidden');
      return;
    }
    if (badge) badge.classList.toggle('hidden', !install.inferred);
    const hero = el('div', { class: 'version-hero' },
      el('div', { class: 'loader-logo', html: iconHtml('cube') }),
      el('div', {},
        el('div', { class: 'version-hero-title' }, `${loaderLabel(install.loader)}${install.mcVersion ? ` · ${install.mcVersion}` : ''}`),
        el('div', { class: 'version-hero-sub' }, install.inferred ? 'Detected from existing server files' : 'Installed from the panel')
      )
    );
    const kv = el('div', { class: 'kv-list' });
    const add = (k, v) => kv.append(el('div', { class: 'kv-row' }, el('span', { class: 'kv-key' }, k), el('span', { class: 'kv-val' }, v)));
    add('Loader', loaderLabel(install.loader));
    add('Minecraft', install.mcVersion || '—');
    if (install.loader === 'paper') add('Build', install.build ? String(install.build) : (install.loaderVersion || '—'));
    else add('Loader version', install.loaderVersion || '—');
    if (install.installerVersion) add('Installer', install.installerVersion);
    add('Launcher', install.argsFile ? `@${install.argsFile}` : (install.jar || 'server-launch.jar'));
    add('Installed', install.installedAt ? new Date(install.installedAt).toLocaleString() : 'Detected');
    box.append(hero, kv);
  }

  function handleInstallClick() {
    const V = state.version;
    const info = LOADER_INFO[V.loader] || LOADER_INFO.fabric;
    if (jobRunning()) {
      toast('Another operation is already in progress', 'warn');
      return;
    }
    const mcSel = $('#ver-mc');
    const mc = mcSel ? mcSel.value : '';
    if (!mc) {
      toast('Select a Minecraft version first', 'warn');
      return;
    }
    const body = {
      loader: V.loader,
      mcVersion: mc,
      acceptEula: true,
      stopServer: Boolean($('#ver-stop') && $('#ver-stop').checked),
      startAfter: Boolean($('#ver-start-after') && $('#ver-start-after').checked),
    };
    let versionText = 'Latest';
    if (info.hasVersion) {
      const sel = $('#ver-loader-version');
      if (!sel || sel.disabled || !sel.value) {
        toast('Select a loader version first', 'warn');
        return;
      }
      versionText = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : sel.value;
      if (V.loader === 'paper') body.build = sel.value;
      else body.loaderVersion = sel.value;
    }
    if (isAlive() && !body.stopServer) {
      toast('The server is running. Enable “Stop the server if it is running” or stop it first.', 'warn', 6000);
      return;
    }
    const summary = el('div', { class: 'confirm-summary' });
    const addRow = (k, v) => summary.append(el('div', {}, el('span', {}, k), el('span', {}, v)));
    addRow('Loader', info.label);
    addRow('Minecraft', mc);
    if (info.hasVersion) addRow(info.versionLabel, versionText);
    addRow('Server running', isAlive() ? (body.stopServer ? 'Will be stopped first' : 'Blocked') : 'No');
    addRow('After install', body.startAfter ? 'Start the server' : 'Stay stopped');
    addRow('EULA', 'Accepted automatically');
    const content = el('div', {},
      el('p', {}, 'Your worlds, mods and configuration files are kept. Switching Minecraft versions or loaders can break worlds and mods — create a backup first.'),
      summary,
      el('p', {}, 'Launch files are backed up to .panel/launch-backups before installing. Downloads come from official upstream sources.')
    );
    openModal({
      title: `Install ${info.label} ${mc}`,
      subtitle: 'This replaces the server launcher files and writes a new launch command.',
      body: content,
      actions: [
        { label: 'Cancel', class: 'btn btn-ghost' },
        {
          label: 'Install now',
          class: 'btn btn-primary',
          icon: 'download',
          onClick: async () => {
            const res = await api('POST', '/api/server/install', body);
            if (res && res.job) handleJobUpdate(res.job);
            state.version.selectedMc = null;
            toast('Installation started', 'info', 3000);
          },
        },
      ],
    });
  }

  // ---------------------------------------------------------------------------
  // Configuration (rich server.properties editor)
  // ---------------------------------------------------------------------------
  function applyConfigData(data) {
    const properties = data.properties || {};
    const schema = data.schema || state.config?.schema || { categories: [], properties: {} };
    const fields = Array.isArray(data.fields) ? data.fields : (Array.isArray(state.config?.fields) ? state.config.fields : []);
    state.config = {
      entries: data.entries || Object.keys(properties),
      properties,
      raw: typeof data.raw === 'string' ? data.raw : state.config?.raw || '',
      eula: Boolean(data.eula),
      draft: { ...properties },
      fields,
      schema,
    };
    const catSel = $('#cfg-category');
    if (catSel) {
      const current = state.cfgCategory;
      catSel.replaceChildren();
      catSel.append(el('option', { value: 'all' }, 'All categories'));
      const counts = {};
      for (const f of fields) {
        const cat = (f.meta && f.meta.category) || 'custom';
        counts[cat] = (counts[cat] || 0) + 1;
      }
      for (const cat of schema.categories || []) {
        const n = counts[cat.id] || 0;
        if (!n && cat.id !== 'custom') continue;
        catSel.append(el('option', { value: cat.id }, `${cat.name} (${n})`));
      }
      catSel.value = current && (current === 'all' || counts[current]) ? current : 'all';
      state.cfgCategory = catSel.value;
    }
    const raw = $('#cfg-raw');
    if (raw) raw.value = state.config.raw || '';
  }

  async function loadConfig() {
    try {
      const data = await api('GET', '/api/settings');
      applyConfigData(data);
      state.cfgRestartRequired = false;
      renderConfig();
      updateCfgRestartNote();
    } catch (err) {
      reportError(err, 'Failed to load configuration');
    }
  }

  function buildCfgItem(field) {
    const key = field.key;
    const meta = field.meta || { key, label: key, type: 'string', control: 'text', description: '' };
    const rawValue = state.config.draft[key] != null ? state.config.draft[key] : (state.config.properties[key] || '');
    const str = String(rawValue);
    const update = (v, node) => {
      if (!state.config) return;
      state.config.draft[key] = v;
      const item = node && node.closest ? node.closest('.cfg-item') : null;
      if (item) item.classList.toggle('dirty', String(v) !== String(state.config.properties[key] || ''));
    };
    let input;
    const control = meta.control || 'text';
    if (control === 'toggle') {
      input = el('select', { class: 'select', dataset: { key }, onChange: (e) => update(e.target.value, e.target) });
      input.append(el('option', { value: 'true' }, 'true'), el('option', { value: 'false' }, 'false'));
      input.value = str === 'true' ? 'true' : 'false';
    } else if (control === 'select') {
      input = el('select', { class: 'select', dataset: { key }, onChange: (e) => update(e.target.value, e.target) });
      const opts = meta.options || [];
      if (!opts.map((o) => (typeof o === 'string' ? o : o.value)).includes(str)) input.append(el('option', { value: str }, str || '(empty)'));
      for (const opt of opts) {
        const val = typeof opt === 'string' ? opt : opt.value;
        const label = typeof opt === 'string' ? opt : (opt.label || opt.value);
        input.append(el('option', { value: val }, label));
      }
      input.value = str;
    } else if (control === 'number') {
      input = el('input', {
        class: 'input', type: 'number', dataset: { key }, autocomplete: 'off',
        min: meta.min !== undefined ? String(meta.min) : null,
        max: meta.max !== undefined ? String(meta.max) : null,
        step: '1',
        onInput: (e) => update(e.target.value, e.target),
      });
      input.value = str;
    } else {
      input = el('input', {
        class: 'input',
        type: control === 'password' ? 'password' : 'text',
        dataset: { key },
        spellcheck: 'false',
        autocomplete: 'off',
        maxlength: meta.maxLength ? String(meta.maxLength) : null,
        placeholder: meta.placeholder || '',
        onInput: (e) => update(e.target.value, e.target),
      });
      input.value = str;
    }
    if (meta.suggestions && Array.isArray(meta.suggestions) && input.tagName === 'INPUT') {
      const listId = `cfg-suggest-${key.replace(/[^A-Za-z0-9_-]/g, '-')}`;
      const dl = el('datalist', { id: listId });
      for (const s of meta.suggestions) dl.append(el('option', { value: s }));
      input.setAttribute('list', listId);
      input.after(dl);
    }
    const head = el('div', { class: 'cfg-item-head' },
      el('div', { class: 'cfg-label-wrap' },
        el('span', { class: 'cfg-label' }, meta.label || key),
        el('span', { class: 'cfg-key' }, key)
      ),
      el('div', { class: 'cfg-tags' },
        meta.restartRequired ? el('span', { class: 'badge badge-warn' }, 'Restart') : null,
        el('span', { class: 'cfg-type' }, meta.type || 'string')
      )
    );
    const body = [
      head,
      input,
      meta.description ? el('p', { class: 'cfg-desc' }, meta.description) : null,
      meta.min !== undefined || meta.max !== undefined ? el('p', { class: 'cfg-range' }, `Range: ${meta.min ?? '—'} – ${meta.max ?? '∞'}`) : null,
      meta.patternHint ? el('p', { class: 'cfg-range' }, meta.patternHint) : null,
    ];
    return el('div', { class: 'cfg-item' }, ...body);
  }

  function renderConfig() {
    const grid = $('#cfg-grid');
    const empty = $('#cfg-empty');
    if (!grid) return;
    if (!state.config) {
      grid.replaceChildren();
      if (empty) empty.classList.add('hidden');
      return;
    }
    const filter = state.cfgFilter.trim().toLowerCase();
    const cat = state.cfgCategory || 'all';
    grid.replaceChildren();
    let shown = 0;
    for (const field of state.config.fields || []) {
      const key = field.key;
      const meta = field.meta || {};
      const value = state.config.draft[key] != null ? state.config.draft[key] : (state.config.properties[key] || '');
      if (cat !== 'all' && (meta.category || 'custom') !== cat) continue;
      if (filter) {
        const hay = `${key} ${meta.label || ''} ${meta.description || ''} ${value}`.toLowerCase();
        if (!hay.includes(filter)) continue;
      }
      shown++;
      grid.append(buildCfgItem(field));
    }
    if (empty) empty.classList.toggle('hidden', shown > 0);
  }

  function switchCfgTab(tab) {
    state.cfgTab = tab === 'raw' ? 'raw' : 'guided';
    const guided = state.cfgTab === 'guided';
    $('#cfg-tab-guided')?.classList.toggle('active', guided);
    $('#cfg-tab-raw')?.classList.toggle('active', !guided);
    $('#cfg-pane-guided')?.classList.toggle('hidden', !guided);
    $('#cfg-pane-raw')?.classList.toggle('hidden', guided);
    const catSel = $('#cfg-category');
    if (catSel) catSel.classList.toggle('hidden', !guided);
    if (state.cfgTab === 'raw' && state.config) {
      const raw = $('#cfg-raw');
      if (raw) raw.value = state.config.raw || '';
    }
  }

  function updateCfgRestartNote() {
    const note = $('#cfg-restart-note');
    if (note) note.classList.toggle('hidden', !(state.cfgRestartRequired && isAlive()));
  }

  async function saveConfig() {
    if (!state.config) return;
    const btnEl = $('#cfg-save');
    if (btnEl) btnEl.disabled = true;
    try {
      let payload;
      if (state.cfgTab === 'raw') {
        const rawEl = $('#cfg-raw');
        payload = { raw: rawEl ? rawEl.value : '' };
      } else {
        const properties = {};
        for (const key of state.config.entries) {
          properties[key] = state.config.draft[key] != null ? String(state.config.draft[key]) : String(state.config.properties[key] || '');
        }
        payload = { properties };
      }
      const res = await api('PUT', '/api/settings', payload);
      const nextProps = res.properties || {};
      applyConfigData(res);
      state.cfgRestartRequired = Boolean(res.restartRequired);
      state.settingsSummary = {
        eula: true,
        maxPlayers: Number(nextProps['max-players']) || 20,
        serverPort: Number(nextProps['server-port']) || 25565,
      };
      state.maxPlayers = state.settingsSummary.maxPlayers;
      renderConfig();
      updateCfgRestartNote();
      renderHero();
      renderOverviewPlayers();
      toast(res.restartRequired ? 'Settings saved. Restart the server to apply them.' : 'Settings saved.', 'success', 5000);
    } catch (err) {
      reportError(err, 'Could not save settings');
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Players
  // ---------------------------------------------------------------------------
  async function loadPlayers() {
    try {
      state.lastPlayersLoadAt = Date.now();
      const data = await api('GET', '/api/players');
      state.playersData = data;
      if (Array.isArray(data.online)) state.players = data.online;
      if (Number(data.maxPlayers)) state.maxPlayers = Number(data.maxPlayers);
      renderOverviewPlayers();
      renderHero();
      renderPlayersView();
    } catch (err) {
      if (err.status !== 401) console.warn('[panel] players refresh failed:', err.message);
    }
  }

  function fillPlayerList(box, entries, emptyText, actionsBuilder) {
    if (!box) return;
    box.replaceChildren();
    const list = Array.isArray(entries) ? entries : [];
    if (!list.length) {
      box.append(el('div', { class: 'muted-empty' }, emptyText));
      return;
    }
    for (const entry of list) {
      const name = String(entry.name || '');
      const main = el('div', { class: 'player-row-main' },
        avatar(name, 'sm'),
        el('span', { class: 'player-name', title: entry.reason ? `Reason: ${entry.reason}` : name }, name)
      );
      const actions = el('div', { class: 'player-row-actions' }, ...actionsBuilder(entry));
      box.append(el('div', { class: 'player-row' }, main, actions));
    }
  }

  function renderPlayersView() {
    const onlineBox = $('#players-online');
    if (!onlineBox) return;
    const alive = isAlive();
    const pdata = state.playersData || { online: [], whitelist: [], ops: [], banned: [], players: [] };
    const online = state.players || [];
    const opsSet = new Set((pdata.ops || []).map((p) => String(p.name || '').toLowerCase()));
    renderPlayerDirectory(pdata);
    const sub = $('#players-online-sub');
    if (sub) sub.textContent = `${online.length} of ${state.maxPlayers || 20} online`;
    onlineBox.replaceChildren();
    if (!online.length) {
      onlineBox.append(el('div', { class: 'muted-empty' }, alive ? 'No players are online right now.' : 'Server is offline.'));
    } else {
      for (const name of online) {
        const isOp = opsSet.has(name.toLowerCase());
        const actions = el('div', { class: 'player-row-actions' },
          btn(isOp ? 'Deop' : 'Op', 'btn btn-secondary btn-sm', { disabled: !alive, onClick: () => playerAction(isOp ? 'deop' : 'op', name) }),
          btn('Kick', 'btn btn-secondary btn-sm', { disabled: !alive, onClick: () => playerAction('kick', name) }),
          btn('Ban', 'btn btn-danger-soft btn-sm', { disabled: !alive, onClick: () => playerAction('ban', name) })
        );
        onlineBox.append(el('div', { class: 'player-row' },
          el('div', { class: 'player-row-main' }, avatar(name), el('span', { class: 'player-name' }, name)),
          actions
        ));
      }
    }
    fillPlayerList($('#players-whitelist'), pdata.whitelist, 'Whitelist is empty.', (entry) => [
      btn('Remove', 'btn btn-secondary btn-sm', { disabled: !alive, onClick: () => playerAction('whitelist-remove', entry.name) }),
    ]);
    fillPlayerList($('#players-ops'), pdata.ops, 'No operators configured.', (entry) => [
      btn('Deop', 'btn btn-secondary btn-sm', { disabled: !alive, onClick: () => playerAction('deop', entry.name) }),
    ]);
    fillPlayerList($('#players-banned'), pdata.banned, 'No banned players.', (entry) => [
      btn('Pardon', 'btn btn-secondary btn-sm', { disabled: !alive, onClick: () => playerAction('pardon', entry.name) }),
    ]);
    const plural = (n) => `${n} player${n === 1 ? '' : 's'}`;
    const setText = (sel, v) => { const n = $(sel); if (n) n.textContent = v; };
    setText('#whitelist-count', plural((pdata.whitelist || []).length));
    setText('#ops-count', plural((pdata.ops || []).length));
    setText('#bans-count', plural((pdata.banned || []).length));
    const hint = $('#players-command-hint');
    if (hint) hint.textContent = alive ? 'Player commands run through the server console.' : 'The server is offline — start it to run player commands.';
    for (const b of $$('#view-players [data-player-action]')) b.disabled = !alive;
    const submit = $('#player-action-form button[type="submit"]');
    if (submit) submit.disabled = !alive;
  }

  async function playerAction(action, player) {
    try {
      const body = { action };
      if (player) body.player = player;
      const res = await api('POST', '/api/players/action', body);
      toast(`Sent: /${res && res.command ? res.command : action}`, 'success', 3200);
      setTimeout(() => { loadPlayers().catch(() => {}); }, 900);
    } catch (err) {
      reportError(err, 'Player action failed');
    }
  }

  function fmtCoord(n) {
    const v = Number(n);
    return Number.isFinite(v) ? String(Math.round(v * 10) / 10) : '—';
  }
  function dimLabel(dim) {
    return String(dim || '').replace(/^minecraft:/, '').replace(/_/g, ' ') || 'overworld';
  }
  function fmtStatHighlight(h) {
    const v = Number(h.value) || 0;
    if (h.kind === 'ticks') return fmtDuration((v / 20) * 1000);
    if (h.kind === 'cm') {
      const m = v / 100;
      return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
    }
    if (h.kind === 'halfhearts') return `${(v / 2).toFixed(1)} hearts`;
    return Number(v).toLocaleString();
  }

  function playerSkin(p, extra = '') {
    const wrap = el('span', { class: `player-skin ${extra}`.trim() });
    const fallback = () => {
      wrap.classList.add('fallback');
      const label = String(p && (p.name || p.uuid) || '?').trim();
      wrap.textContent = (label.slice(0, 1) || '?').toUpperCase();
    };
    if (p && p.uuid) {
      const img = el('img', {
        src: `/api/players/${encodeURIComponent(p.uuid)}/skin`,
        alt: '',
        loading: 'lazy',
        referrerpolicy: 'no-referrer',
      });
      img.addEventListener('error', () => { img.remove(); fallback(); }, { once: true });
      wrap.append(img);
    } else fallback();
    return wrap;
  }

  function renderPlayerDirectory(pdata) {
    const box = $('#players-directory');
    if (!box) return;
    const empty = $('#players-empty');
    const list = Array.isArray(pdata.players) ? pdata.players : [];
    const sub = $('#players-directory-sub');
    if (sub) sub.textContent = `${list.length} known player${list.length === 1 ? '' : 's'} · ${(state.players || []).length} online · world: ${pdata.world || '—'}`;
    box.replaceChildren();
    box.classList.toggle('hidden', list.length === 0);
    if (empty) empty.classList.toggle('hidden', list.length > 0);
    for (const p of list) {
      const clickable = Boolean(p.uuid);
      const card = el('div', {
        class: `player-card${p.online ? ' online' : ''}${p.hasData ? '' : ' no-data'}`,
        role: clickable ? 'button' : 'presentation',
        tabindex: clickable ? '0' : null,
        title: clickable ? 'Open player details' : '',
      });
      if (clickable) {
        card.addEventListener('click', () => openPlayerDetail(p.uuid));
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPlayerDetail(p.uuid); }
        });
      }
      const head = el('div', { class: 'player-card-head' },
        playerSkin(p, 'md'),
        el('div', { class: 'player-card-id' },
          el('strong', {}, p.name || (p.uuid ? `${p.uuid.slice(0, 8)}…` : 'Unknown player')),
          el('span', { class: 'player-card-uuid' }, p.uuid || 'No UUID recorded yet')
        )
      );
      const badges = el('div', { class: 'player-card-badges' },
        el('span', { class: `badge ${p.online ? 'badge-success' : 'badge-muted'}` }, p.online ? 'Online' : 'Offline')
      );
      if (p.hasData && p.gamemode) badges.append(el('span', { class: 'badge badge-muted' }, p.gamemode.name));
      if (p.effectsCount) badges.append(el('span', { class: 'badge badge-info' }, `${p.effectsCount} effect${p.effectsCount === 1 ? '' : 's'}`));
      if (p.dataError) badges.append(el('span', { class: 'badge badge-danger' }, 'Data unreadable'));
      const stats = el('div', { class: 'player-card-stats' });
      if (p.hasData) {
        stats.append(
          el('div', { class: 'pc-stat' }, el('span', {}, 'Coordinates'),
            el('strong', {}, p.position ? `${fmtCoord(p.position.x)} ${fmtCoord(p.position.y)} ${fmtCoord(p.position.z)}` : 'Not saved')),
          el('div', { class: 'pc-stat' }, el('span', {}, 'Dimension'), el('strong', {}, dimLabel(p.dimension))),
          el('div', { class: 'pc-stat' }, el('span', {}, 'Health'), el('strong', {}, `${p.health ?? '—'} / ${p.maxHealth ?? 20}`)),
          el('div', { class: 'pc-stat' }, el('span', {}, 'Hunger'), el('strong', {}, `${p.foodLevel ?? '—'} / 20`)),
          el('div', { class: 'pc-stat' }, el('span', {}, 'XP level'), el('strong', {}, String(p.xpLevel ?? 0)))
        );
      } else {
        stats.append(el('div', { class: 'player-card-nodata' }, p.online ? 'Player data will save when they leave the game.' : 'No saved playerdata yet — join the server once.'));
      }
      const foot = el('div', { class: 'player-card-foot' },
        el('span', {}, p.lastSeen ? `Last seen ${fmtDate(p.lastSeen)} ${fmtTime(p.lastSeen)}` : 'Never seen'),
        clickable ? el('span', { class: 'player-card-open' }, 'Inspect →') : null
      );
      card.append(head, badges, stats, foot);
      box.append(card);
    }
  }

  async function openPlayerDetail(uuid) {
    const body = el('div', { class: 'player-detail' }, el('p', { class: 'inline-hint' }, 'Loading player data…'));
    const modal = openModal({
      title: 'Player',
      subtitle: uuid,
      body,
      wide: true,
      actions: [{ label: 'Close', class: 'btn btn-secondary' }],
    });
    await loadPlayerDetailModal(modal, uuid);
  }

  async function loadPlayerDetailModal(modal, uuid, quiet = false) {
    try {
      const detail = await api('GET', `/api/players/${encodeURIComponent(uuid)}`);
      if (!modal.root.isConnected) return;
      renderPlayerDetailModal(modal, detail);
    } catch (err) {
      if (!modal.root.isConnected) return;
      modal.body.replaceChildren(el('p', {}, err.message || 'Could not load player data.'));
      if (!quiet) reportError(err, 'Could not load player data');
    }
  }

  async function runPlayerCommand(modal, detail, action, extra = {}) {
    try {
      const res = await api('POST', '/api/players/action', { action, player: detail.name, ...extra });
      toast(`Sent: /${res && res.command ? res.command : action}`, 'success', 3600);
      setTimeout(() => {
        if (modal && modal.root.isConnected) loadPlayerDetailModal(modal, detail.uuid, true);
        loadPlayers().catch(() => {});
      }, 900);
    } catch (err) {
      reportError(err, 'Player action failed');
    }
  }

  function renderPlayerDetailModal(modal, detail) {
    const h3 = modal.root.querySelector('.modal-head h3');
    const sub = modal.root.querySelector('.modal-head p');
    if (h3) h3.textContent = detail.name || 'Unknown player';
    if (sub) sub.textContent = `${detail.uuid}${detail.online ? ' · Online' : ' · Offline'}${detail.hasData ? '' : ' · No data yet'}`;
    const body = modal.body;
    body.replaceChildren();
    const wrap = el('div', { class: 'player-detail' });
    body.append(wrap);

    const alive = isAlive();
    const canCommand = alive && Boolean(detail.name);
    const pdata = state.playersData || {};
    const opsSet = new Set((pdata.ops || []).map((x) => String(x.name || '').toLowerCase()));
    const wlSet = new Set((pdata.whitelist || []).map((x) => String(x.name || '').toLowerCase()));
    const lowerName = String(detail.name || '').toLowerCase();
    const section = (title, hint, ...children) => el('section', { class: 'pd-section' },
      el('div', { class: 'pd-section-head' }, el('h4', {}, title), hint ? el('p', {}, hint) : null),
      ...children
    );

    // Header summary
    const hero = el('div', { class: 'pd-hero' },
      playerSkin(detail, 'lg'),
      el('div', { class: 'pd-hero-main' },
        el('div', { class: 'pd-hero-name' },
          el('strong', {}, detail.name || 'Unknown player'),
          el('span', { class: `badge ${detail.online ? 'badge-success' : 'badge-muted'}` }, detail.online ? 'Online' : 'Offline'),
          detail.hasData && detail.gamemode ? el('span', { class: 'badge badge-info' }, detail.gamemode.name) : null
        ),
        el('div', { class: 'pd-hero-sub' }, `${detail.world ? `World ${detail.world}` : 'World'}${detail.lastSeen ? ` · Last seen ${fmtDate(detail.lastSeen)} ${fmtTime(detail.lastSeen)}` : ''}${detail.dataVersion ? ` · data v${detail.dataVersion}` : ''}`),
        detail.syntax ? el('div', { class: 'inline-hint' }, `Command syntax: ${detail.syntax.mcVersion || 'modern'} (${detail.syntax.damage ? '/damage' : 'legacy effect damage'}, ${detail.syntax.effectGive ? '/effect give' : '/effect'})`) : null
      )
    );
    wrap.append(hero);
    if (detail.error) {
      wrap.append(el('div', { class: 'notice notice-warn' }, el('span', { class: 'notice-icon', html: iconHtml('warning') }), el('div', {}, el('strong', {}, 'Could not read playerdata'), el('p', {}, detail.error))));
    }

    if (detail.hasData) {
      const overview = el('div', { class: 'pd-overview' });
      const addStat = (label, value) => overview.append(el('div', { class: 'pd-stat' }, el('span', {}, label), el('strong', {}, value)));
      addStat('Position', detail.position ? `${fmtCoord(detail.position.x)} ${fmtCoord(detail.position.y)} ${fmtCoord(detail.position.z)}` : '—');
      addStat('Dimension', dimLabel(detail.dimension));
      addStat('Health', `${detail.health?.value ?? '—'} / ${detail.health?.max ?? 20}${detail.health?.absorption ? ` (+${detail.health.absorption})` : ''}`);
      addStat('Hunger', `${detail.hunger?.foodLevel ?? '—'} / 20 · sat ${detail.hunger?.saturation ?? 0}`);
      addStat('XP', `Lv ${detail.xp?.level ?? 0} · ${Math.round((detail.xp?.progress || 0) * 100)}% · total ${detail.xp?.total ?? 0}`);
      addStat('Spawn', detail.spawn ? `${fmtCoord(detail.spawn.x)} ${fmtCoord(detail.spawn.y)} ${fmtCoord(detail.spawn.z)} (${dimLabel(detail.spawn.dimension)})` : 'Not set');
      addStat('Rotation', detail.rotation ? `yaw ${detail.rotation.yaw}° · pitch ${detail.rotation.pitch}°` : '—');
      addStat('Data file', detail.fileSize ? fmtBytes(detail.fileSize) : '—');
      wrap.append(section('Overview', null, overview));

      const effectsBox = el('div', { class: 'pd-tags' });
      if (detail.effects && detail.effects.length) {
        for (const ef of detail.effects) {
          const secs = Math.round((Number(ef.duration) || 0) / 20);
          effectsBox.append(el('span', { class: 'badge badge-info' }, `${ef.name} ${ef.amplifier + 1}${secs > 0 ? ` · ${fmtDuration(secs * 1000)}` : ''}`));
        }
      } else effectsBox.append(el('span', { class: 'inline-hint' }, 'No active effects.'));
      wrap.append(section('Active effects', null, effectsBox));

      const itemList = (items, emptyText) => {
        const box = el('div', { class: 'pd-items' });
        if (!items || !items.length) {
          box.append(el('span', { class: 'inline-hint' }, emptyText));
          return box;
        }
        for (const item of items.slice(0, 80)) {
          const meta = [item.id, item.enchantments && item.enchantments.length ? item.enchantments.join(', ') : null].filter(Boolean).join(' · ');
          box.append(el('div', { class: 'pd-item', title: meta },
            el('span', { class: 'pd-item-slot' }, item.slot >= 0 ? `#${item.slot}` : '•'),
            el('div', { class: 'pd-item-main' },
              el('strong', {}, item.name || item.id),
              item.name ? el('span', { class: 'pd-item-id' }, meta) : null
            ),
            el('span', { class: 'pd-item-count' }, `×${item.count}`)
          ));
        }
        if (items.length > 80) box.append(el('span', { class: 'inline-hint' }, `+${items.length - 80} more items not shown.`));
        return box;
      };
      wrap.append(section('Inventory', `${detail.inventory?.count ?? 0} item${detail.inventory?.count === 1 ? '' : 's'} stored`, itemList(detail.inventory?.items || [], 'Inventory is empty.')));
      wrap.append(section('Ender chest', `${detail.enderChest?.count ?? 0} item${detail.enderChest?.count === 1 ? '' : 's'} stored`, itemList(detail.enderChest?.items || [], 'Ender chest is empty.')));

      const statsBox = el('div', { class: 'pd-stats-grid' });
      for (const h of detail.stats?.highlights || []) {
        statsBox.append(el('div', { class: 'pd-stat' }, el('span', {}, h.label), el('strong', {}, fmtStatHighlight(h))));
      }
      if (!detail.stats?.available) statsBox.append(el('span', { class: 'inline-hint' }, 'No stats file yet.'));
      wrap.append(section('Statistics', detail.stats?.available ? `${detail.stats.groups || 0} stat categories` : null, statsBox));

      const advBox = el('div', { class: 'pd-adv' });
      if (detail.advancements?.available) {
        advBox.append(el('div', { class: 'pd-adv-summary' },
          el('strong', {}, `${detail.advancements.done} / ${detail.advancements.total}`), el('span', {}, 'advancements completed'),
          el('div', { class: 'bar' }, el('div', { class: 'bar-fill bar-emerald', style: `width:${detail.advancements.total ? clampPct((detail.advancements.done / detail.advancements.total) * 100) : 0}%` }))
        ));
        const tags = el('div', { class: 'pd-tags' });
        for (const adv of detail.advancements.completed || []) tags.append(el('span', { class: 'tag' }, adv));
        if (detail.advancements.truncated) tags.append(el('span', { class: 'inline-hint' }, 'Showing first 80 completed advancements.'));
        if (!detail.advancements.completed?.length) tags.append(el('span', { class: 'inline-hint' }, 'No completed advancements yet.'));
        advBox.append(tags);
      } else advBox.append(el('span', { class: 'inline-hint' }, 'No advancements file yet.'));
      wrap.append(section('Advancements', null, advBox));
    }

    // Live commands
    const cmdSection = el('section', { class: 'pd-section' });
    cmdSection.append(el('div', { class: 'pd-section-head' },
      el('h4', {}, 'Live server actions'),
      el('p', {}, canCommand ? 'Commands are validated and adapted to your Minecraft version.' : (!alive ? 'Start the server to run player commands.' : 'A player name is required to run commands.'))
    ));
    const field = (label, control) => el('label', { class: 'pd-field' }, el('span', {}, label), control);
    const inp = (value, props = {}) => el('input', { class: 'input input-sm', value: value === undefined || value === null ? '' : String(value), ...props });
    const quick = el('div', { class: 'pd-quick-actions' });
    const qbtn = (label, action, extra = {}, cls = 'btn btn-secondary btn-sm') => btn(label, cls, {
      disabled: !canCommand,
      onClick: () => runPlayerCommand(modal, detail, action, extra),
    });
    if (lowerName) {
      quick.append(qbtn('Heal', 'heal'), qbtn('Feed', 'feed'), qbtn('Clear effects', 'effect', { clear: true }), qbtn('Kill', 'kill', {}, 'btn btn-danger-soft btn-sm'));
      quick.append(qbtn(opsSet.has(lowerName) ? 'Deop' : 'Op', opsSet.has(lowerName) ? 'deop' : 'op'));
      quick.append(qbtn(wlSet.has(lowerName) ? 'Whitelist remove' : 'Whitelist add', wlSet.has(lowerName) ? 'whitelist-remove' : 'whitelist-add'));
      quick.append(qbtn('Kick', 'kick'), qbtn('Ban', 'ban', {}, 'btn btn-danger-soft btn-sm'));
    }
    cmdSection.append(quick);

    const cmds = el('div', { class: 'pd-cmd-grid' });
    const makeForm = (...kids) => el('form', { class: 'pd-cmd-form' }, ...kids);
    // Gamemode
    const gmSel = el('select', { class: 'select select-sm' });
    for (const g of ['survival', 'creative', 'adventure', 'spectator']) gmSel.append(el('option', { value: g }, g));
    gmSel.value = (detail.gamemode && ['survival', 'creative', 'adventure', 'spectator'].includes(detail.gamemode.name)) ? detail.gamemode.name : 'survival';
    cmds.append(makeForm(field('Gamemode', gmSel), btn('Set gamemode', 'btn btn-secondary btn-sm', {
      disabled: !canCommand,
      onClick: () => runPlayerCommand(modal, detail, 'gamemode', { value: gmSel.value }),
    })));
    // XP
    const xpAmt = inp(10, { type: 'number', min: '1', max: '100000' });
    const xpMode = el('select', { class: 'select select-sm' }, el('option', { value: 'add' }, 'Add'), el('option', { value: 'set' }, 'Set'));
    const xpUnit = el('select', { class: 'select select-sm' }, el('option', { value: 'levels' }, 'Levels'), el('option', { value: 'points' }, 'Points'));
    cmds.append(makeForm(field('XP amount', xpAmt), field('Mode', xpMode), field('Unit', xpUnit), btn('Apply XP', 'btn btn-secondary btn-sm', {
      disabled: !canCommand,
      onClick: () => runPlayerCommand(modal, detail, 'xp', { amount: Number(xpAmt.value), mode: xpMode.value, unit: xpUnit.value }),
    })));
    // Teleport
    const tpx = inp(detail.position ? fmtCoord(detail.position.x) : 0, { type: 'number', step: '0.1' });
    const tpy = inp(detail.position ? fmtCoord(detail.position.y) : 64, { type: 'number', step: '0.1' });
    const tpz = inp(detail.position ? fmtCoord(detail.position.z) : 0, { type: 'number', step: '0.1' });
    cmds.append(makeForm(field('X', tpx), field('Y', tpy), field('Z', tpz), btn('Teleport', 'btn btn-secondary btn-sm', {
      disabled: !canCommand,
      onClick: () => runPlayerCommand(modal, detail, 'teleport', { x: Number(tpx.value), y: Number(tpy.value), z: Number(tpz.value) }),
    })));
    // Give
    const giveItem = inp('minecraft:diamond', { type: 'text', placeholder: 'minecraft:diamond', spellcheck: 'false' });
    const giveCount = inp(1, { type: 'number', min: '1', max: '6400' });
    cmds.append(makeForm(field('Item', giveItem), field('Count', giveCount), btn('Give item', 'btn btn-secondary btn-sm', {
      disabled: !canCommand,
      onClick: () => runPlayerCommand(modal, detail, 'give', { item: giveItem.value.trim(), count: Number(giveCount.value) }),
    })));
    // Effect
    const efId = inp('minecraft:speed', { type: 'text', placeholder: 'minecraft:speed', spellcheck: 'false' });
    const efDur = inp(30, { type: 'number', min: '1', max: '1000000' });
    const efAmp = inp(0, { type: 'number', min: '0', max: '255' });
    cmds.append(makeForm(field('Effect', efId), field('Seconds', efDur), field('Amplifier', efAmp), btn('Give effect', 'btn btn-secondary btn-sm', {
      disabled: !canCommand,
      onClick: () => runPlayerCommand(modal, detail, 'effect', { effect: efId.value.trim(), duration: Number(efDur.value), amplifier: Number(efAmp.value) }),
    })));
    // Damage
    const dmgAmt = inp(2, { type: 'number', min: '0.5', max: '1000', step: '0.5' });
    cmds.append(makeForm(field('Damage (HP)', dmgAmt), btn('Damage player', 'btn btn-danger-soft btn-sm', {
      disabled: !canCommand,
      onClick: () => runPlayerCommand(modal, detail, 'damage', { amount: Number(dmgAmt.value) }),
    })));
    cmdSection.append(cmds);
    if (!canCommand) cmdSection.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    wrap.append(cmdSection);

    // Offline playerdata editor
    const canEdit = detail.hasData && detail.canEditNbt;
    const editSection = el('section', { class: 'pd-section' });
    editSection.append(el('div', { class: 'pd-section-head' },
      el('h4', {}, 'Offline playerdata editor'),
      el('p', {}, !detail.hasData
        ? 'This player has no saved playerdata yet.'
        : detail.canEditNbt
          ? 'Stop-the-world edits are written directly to the playerdata NBT file. A backup is saved automatically before every write.'
          : 'The server is running. Stop it before editing playerdata offline so online player data cannot be overwritten.')
    ));
    if (detail.hasData) {
      const form = el('form', { class: 'pd-edit-form' });
      const fs = el('fieldset', { class: 'pd-fieldset' });
      if (!canEdit) fs.disabled = true;
      const grid = el('div', { class: 'pd-edit-grid' });
      const eGm = el('select', { class: 'select' });
      for (const g of ['survival', 'creative', 'adventure', 'spectator']) eGm.append(el('option', { value: g }, g));
      const gmName = detail.gamemode?.name;
      eGm.value = ['survival', 'creative', 'adventure', 'spectator'].includes(gmName) ? gmName : 'survival';
      const eHealth = inp(detail.health?.value ?? 20, { type: 'number', min: '1', max: String(Math.max(1, Math.min(1024, detail.health?.max || 20))), step: '0.5' });
      const eFood = inp(detail.hunger?.foodLevel ?? 20, { type: 'number', min: '0', max: '20', step: '1' });
      const eSat = inp(detail.hunger?.saturation ?? 0, { type: 'number', min: '0', max: '20', step: '0.1' });
      const eXpLvl = inp(detail.xp?.level ?? 0, { type: 'number', min: '0', max: '100000', step: '1' });
      const eXpP = inp(detail.xp?.progress ?? 0, { type: 'number', min: '0', max: '1', step: '0.01' });
      const eXpTotal = inp(detail.xp?.total ?? 0, { type: 'number', min: '0', max: '2147483647', step: '1' });
      const eDim = inp(detail.dimension || 'minecraft:overworld', { type: 'text', list: 'pd-dim-list', spellcheck: 'false' });
      const dimList = el('datalist', { id: 'pd-dim-list' },
        el('option', { value: 'minecraft:overworld' }), el('option', { value: 'minecraft:the_nether' }), el('option', { value: 'minecraft:the_end' })
      );
      const eX = inp(detail.position ? fmtCoord(detail.position.x) : 0, { type: 'number', step: '0.1' });
      const eY = inp(detail.position ? fmtCoord(detail.position.y) : 64, { type: 'number', step: '0.1' });
      const eZ = inp(detail.position ? fmtCoord(detail.position.z) : 0, { type: 'number', step: '0.1' });
      const eClearInv = el('input', { type: 'checkbox' });
      const eClearEnder = el('input', { type: 'checkbox' });
      grid.append(
        field('Gamemode', eGm), field(`Health (max ${detail.health?.max ?? 20})`, eHealth),
        field('Food level (0–20)', eFood), field('Saturation', eSat),
        field('XP level', eXpLvl), field('XP progress (0–1)', eXpP),
        field('Total XP', eXpTotal), field('Dimension', eDim),
        field('X', eX), field('Y', eY), field('Z', eZ), dimList
      );
      fs.append(grid,
        el('div', { class: 'pd-edit-checks' },
          el('label', { class: 'check-inline' }, eClearInv, el('span', {}, 'Clear inventory')),
          el('label', { class: 'check-inline' }, eClearEnder, el('span', {}, 'Clear ender chest'))
        )
      );
      const saveBtn = el('button', { class: 'btn btn-primary btn-sm', type: 'submit', disabled: !canEdit },
        el('span', { class: 'btn-icon', html: iconHtml('check') }), el('span', {}, 'Save playerdata')
      );
      form.append(fs, el('div', { class: 'inline-actions' }, saveBtn));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const edits = {
          gamemode: eGm.value,
          health: Number(eHealth.value),
          foodLevel: Number(eFood.value),
          foodSaturationLevel: Number(eSat.value),
          xpLevel: Number(eXpLvl.value),
          xpP: Number(eXpP.value),
          xpTotal: Number(eXpTotal.value),
          dimension: eDim.value.trim(),
          position: { x: Number(eX.value), y: Number(eY.value), z: Number(eZ.value) },
        };
        if (eClearInv.checked) edits.clearInventory = true;
        if (eClearEnder.checked) edits.clearEnderChest = true;
        saveBtn.disabled = true;
        try {
          const res = await api('POST', '/api/players/edit', { uuid: detail.uuid, edits });
          toast(`Playerdata saved${res && res.backup ? ` (backup ${res.backup})` : ''}`, 'success', 5000);
          if (res && res.detail) {
            renderPlayerDetailModal(modal, res.detail);
          } else {
            await loadPlayerDetailModal(modal, detail.uuid, true);
          }
          loadPlayers().catch(() => {});
        } catch (err) {
          reportError(err, 'Could not save playerdata');
        } finally {
          if (saveBtn.isConnected) saveBtn.disabled = false;
        }
      });
      editSection.append(form);
      if (Array.isArray(detail.backups) && detail.backups.length) {
        editSection.append(el('p', { class: 'inline-hint' }, `Safety copies saved: ${detail.backups.length} (latest ${detail.backups[0].at ? fmtDate(detail.backups[0].at) : detail.backups[0].name}).`));
      }
    }
    wrap.append(editSection);
  }

  // ---------------------------------------------------------------------------
  // Network / Playit.gg
  // ---------------------------------------------------------------------------
  function stopPlayitPolling() {
    if (state.playitLinkTimer) {
      clearInterval(state.playitLinkTimer);
      state.playitLinkTimer = null;
    }
  }

  function formatPlayitStatus(status) {
    return {
      WaitingForUserVisit: 'Waiting for you to open the link',
      WaitingForUser: 'Waiting for approval on playit.gg',
      UserAccepted: 'Approved — finishing link…',
      UserRejected: 'Rejected on playit.gg',
      linked: 'Linked',
      expired: 'Code expired',
      error: 'Link failed',
    }[status] || status || 'Waiting';
  }

  async function loadPlayit(opts = {}) {
    if (state.playitLoading) return;
    state.playitLoading = true;
    try {
      const data = await api('GET', `/api/playit${opts.refresh ? '?refresh=1' : ''}`);
      state.playit = data;
      renderPlayit();
      if (data.link && data.link.status && !['linked', 'UserRejected', 'error', 'expired'].includes(data.link.status)) {
        if (!state.playitLinkTimer) {
          state.playitLinkTimer = setInterval(() => { pollPlayitLink(); }, 2200);
        }
      } else {
        stopPlayitPolling();
      }
    } catch (err) {
      if (state.view === 'network') reportError(err, 'Failed to load playit status');
    } finally {
      state.playitLoading = false;
    }
  }

  async function pollPlayitLink() {
    if (!state.user) return;
    try {
      const res = await api('POST', '/api/playit/link/poll');
      const p = res && res.poll;
      if (!state.playit) return;
      if (p && p.status === 'linked') {
        stopPlayitPolling();
        toast('Playit account linked. Setting up tunnel and agent…', 'success', 6000);
        state.playit.link = null;
        await loadPlayit({ refresh: true });
        // The server may still be creating the tunnel/container in the background.
        setTimeout(() => { if (state.view === 'network') loadPlayit({ refresh: true }); }, 3500);
        return;
      }
      if (p) {
        state.playit.link = p;
        if (['UserRejected', 'error', 'expired'].includes(p.status)) {
          stopPlayitPolling();
          if (p.error) toast(p.error, 'error', 6000);
        }
      }
      renderPlayit();
    } catch (err) {
      stopPlayitPolling();
      reportError(err, 'Could not check the playit link status');
    }
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied to clipboard', 'success', 2000);
    } catch {
      toast('Could not copy automatically — select and copy the text.', 'warn');
    }
  }

  function renderPlayitAccount() {
    const body = $('#playit-account-body');
    const badge = $('#playit-linked-badge');
    const sub = $('#playit-account-sub');
    if (!body) return;
    body.replaceChildren();
    const P = state.playit;
    if (!P) {
      body.append(el('div', { class: 'muted-empty' }, 'Loading playit status…'));
      return;
    }
    if (badge) {
      badge.textContent = P.linked ? 'Linked' : 'Not linked';
      badge.className = `badge ${P.linked ? 'badge-success' : 'badge-muted'}`;
    }
    if (sub) sub.textContent = P.linked ? `Agent ${P.agentId || '—'}` : 'Link your playit account or paste an agent key';

    if (P.linked) {
      const info = el('div', { class: 'info-list' });
      const row = (k, v) => info.append(el('div', { class: 'info-row' }, el('span', { class: 'info-label' }, k), el('span', { class: 'info-value' }, v)));
      row('Agent ID', P.agentId || '—');
      row('Secret key', P.keyHint || '••••••••');
      row('Linked', P.linkedAt ? fmtDate(P.linkedAt) : '—');
      row('API', P.apiBase || 'api.playit.gg');
      if (P.agent && P.agent.permissions) {
        row('Account', `${P.agent.permissions.accountStatus || 'unknown'}${P.agent.permissions.hasPremium ? ' · Premium' : ' · Free'}`);
      }
      body.append(info);
      if (P.agentError) body.append(el('div', { class: 'form-error' }, `Agent status unavailable: ${P.agentError}`));
      if (P.lastError) body.append(el('div', { class: 'form-error' }, P.lastError));
      if (P.afterLinkRunning) body.append(el('div', { class: 'inline-hint' }, 'Setting up tunnel and agent container…'));
      const actions = el('div', { class: 'inline-actions' });
      actions.append(
        btn('Refresh', 'btn btn-secondary btn-sm', { icon: 'refresh', onClick: () => loadPlayit({ refresh: true }) }),
        btn('Unlink', 'btn btn-danger-soft btn-sm', {
          icon: 'ban',
          onClick: () => {
            const delBox = el('input', { type: 'checkbox' });
            const modal = openModal({
              title: 'Unlink playit account?',
              subtitle: 'The paired agent container is removed. Your secret key is deleted from this panel.',
              body: el('div', {},
                el('p', {}, 'Tunnels are kept on your playit account unless you choose to delete them below.'),
                el('label', { class: 'check-inline' }, delBox, el('span', {}, 'Also delete all tunnels on this agent'))
              ),
              actions: [
                { label: 'Cancel', class: 'btn btn-ghost' },
                {
                  label: 'Unlink',
                  class: 'btn btn-danger',
                  onClick: async () => {
                    const res = await api('POST', '/api/playit/unlink', { deleteTunnels: delBox.checked });
                    stopPlayitPolling();
                    if (res && res.status) state.playit = res.status;
                    else await loadPlayit({ refresh: true });
                    renderPlayit();
                    toast('Playit account unlinked', 'success');
                  },
                },
              ],
            });
            return modal;
          },
        })
      );
      body.append(actions);
      return;
    }

    const link = P.link;
    if (link && link.code && !['UserRejected', 'error', 'expired'].includes(link.status)) {
      const box = el('div', { class: 'link-flow glass-inset' });
      box.append(
        el('div', { class: 'eyebrow' }, el('span', { class: 'pulse-dot' }), formatPlayitStatus(link.status)),
        el('p', { class: 'link-steps' }, 'Open the playit.gg claim page, sign in (or create a free account) and approve the agent. The panel links the key automatically.'),
        el('div', { class: 'link-code-row' },
          el('code', { class: 'link-code', text: link.code }),
          btn('Copy code', 'btn btn-ghost btn-sm', { icon: 'copy', onClick: () => copyText(link.code) })
        )
      );
      const openLink = el('a', { class: 'btn btn-primary', href: link.link, target: '_blank', rel: 'noopener noreferrer' }, 'Open playit.gg claim page');
      openLink.prepend(el('span', { class: 'btn-icon', html: iconHtml('link') }));
      box.append(el('div', { class: 'inline-actions' },
        openLink,
        btn('Copy link', 'btn btn-secondary btn-sm', { icon: 'copy', onClick: () => copyText(link.link) }),
        btn('Cancel', 'btn btn-ghost btn-sm', {
          onClick: async () => {
            try {
              await api('POST', '/api/playit/link/cancel');
              stopPlayitPolling();
              if (state.playit) state.playit.link = null;
              renderPlayit();
            } catch (err) { reportError(err, 'Could not cancel linking'); }
          },
        })
      ));
      box.append(el('p', { class: 'inline-hint' }, `Link URL: ${link.link}`));
      if (link.error) box.append(el('div', { class: 'form-error' }, link.error));
      body.append(box);
      return;
    }

    const startWrap = el('div', { class: 'link-start' });
    startWrap.append(
      el('p', { class: 'inline-hint' }, 'Recommended: link your playit account. The panel creates the agent key, installs the paired container, creates a Minecraft tunnel and wires it to this server automatically.'),
      el('button', { class: 'btn btn-primary btn-lg', type: 'button', id: 'playit-link-start' }, el('span', { class: 'btn-icon', html: iconHtml('link') }), el('span', {}, 'Link playit account'))
    );
    const startBtn = startWrap.querySelector('#playit-link-start');
    if (startBtn) {
      startBtn.addEventListener('click', async () => {
        startBtn.disabled = true;
        try {
          const res = await api('POST', '/api/playit/link/start');
          if (state.playit && res && res.link) {
            state.playit.link = res.link;
            renderPlayit();
            stopPlayitPolling();
            state.playitLinkTimer = setInterval(() => { pollPlayitLink(); }, 2200);
            if (res.link.link) window.open(res.link.link, '_blank', 'noopener,noreferrer');
          }
        } catch (err) {
          reportError(err, 'Could not start playit linking');
        } finally {
          if (startBtn.isConnected) startBtn.disabled = false;
        }
      });
    }
    body.append(startWrap);

    const manual = el('div', { class: 'manual-key glass-inset' });
    manual.append(el('strong', {}, 'Have a playit agent secret key?'));
    const keyInput = el('input', { class: 'input', type: 'password', placeholder: 'Paste agent secret key', spellcheck: 'false', autocomplete: 'off' });
    const keyBtn = btn('Save key & connect', 'btn btn-secondary', {
      icon: 'key',
      onClick: async () => {
        const key = keyInput.value.trim();
        if (!key) { toast('Paste an agent secret key first', 'warn'); return; }
        keyBtn.disabled = true;
        try {
          const res = await api('POST', '/api/playit/key', { secretKey: key, start: true });
          keyInput.value = '';
          if (res && res.status) state.playit = res.status;
          else await loadPlayit({ refresh: true });
          renderPlayit();
          toast('Playit key saved', 'success');
        } catch (err) {
          reportError(err, 'Could not save the playit key');
        } finally {
          if (keyBtn.isConnected) keyBtn.disabled = false;
        }
      },
    });
    manual.append(el('div', { class: 'manual-key-row' }, keyInput, keyBtn));
    manual.append(el('p', { class: 'inline-hint' }, 'Find it on playit.gg under your agent → Secret key. It is stored in .panel/playit.json with owner-only permissions.'));
    body.append(manual);
  }

  function renderPlayitContainer() {
    const body = $('#playit-container-body');
    const actions = $('#playit-container-actions');
    const badge = $('#playit-container-badge');
    const warn = $('#playit-docker-warning');
    const warnText = $('#playit-docker-warning-text');
    if (!body) return;
    body.replaceChildren();
    if (actions) actions.replaceChildren();
    const P = state.playit;
    if (!P) return;
    const C = P.container || {};
    if (warn) warn.classList.toggle('hidden', Boolean(C.canManage));
    if (warnText && C.reason) warnText.textContent = C.reason;
    if (badge) {
      const st = C.running ? 'Running' : C.exists ? (C.state || 'Stopped') : (C.canManage ? 'Not created' : 'Unmanaged');
      badge.textContent = st;
      badge.className = `badge ${C.running ? 'badge-success' : C.exists && C.state === 'restarting' ? 'badge-warn' : 'badge-muted'}`;
    }
    if (!C.canManage) {
      body.append(el('p', { class: 'inline-hint' }, C.reason || 'Docker container management is unavailable for this environment.'));
      return;
    }
    const info = el('div', { class: 'info-list' });
    const row = (k, v) => info.append(el('div', { class: 'info-row' }, el('span', { class: 'info-label' }, k), el('span', { class: 'info-value' }, v)));
    row('Container', C.pair ? C.pair.playitContainerName : '—');
    if (C.pair) {
      row('Paired server', C.pair.serverContainerName || C.pair.serverContainerId?.slice(0, 12) || '—');
      row('Network mode', C.pair.networkMode || '—');
      row('Volume', C.pair.volumeName || '—');
    }
    row('Image', C.image || P.image || '—');
    if (C.exists && C.container) {
      row('State', C.state || 'unknown');
      if (C.exitCode !== null && C.exitCode !== undefined && !C.running) row('Exit code', String(C.exitCode));
      row('Container ID', C.container.shortId || '—');
    } else {
      row('State', 'Not created yet');
    }
    body.append(info);
    if (C.error) body.append(el('div', { class: 'form-error' }, C.error));
    if (P.lastError) body.append(el('div', { class: 'inline-hint' }, P.lastError));
    if (!actions) return;
    const act = (path, bodyObj, okMsg, label, cls, opts = {}) => btn(label, cls, {
      ...opts,
      onClick: async (e) => {
        const button = e && e.currentTarget ? e.currentTarget : null;
        if (button) button.disabled = true;
        try {
          const res = await api('POST', `/api/playit/agent/${path}`, bodyObj || {});
          if (res && res.status) state.playit = res.status;
          else await loadPlayit({ refresh: true });
          renderPlayit();
          toast(okMsg, 'success');
          setTimeout(() => { if (state.view === 'network') loadPlayit({ refresh: true }); }, 2500);
        } catch (err) {
          reportError(err, `Could not ${label.toLowerCase()} the playit container`);
        } finally {
          if (button && button.isConnected) button.disabled = false;
        }
      },
    });
    if (!C.exists) {
      actions.append(act('start', { pull: false }, 'Playit container started', 'Start container', 'btn btn-primary btn-sm', { icon: 'play' }));
    } else if (C.running) {
      actions.append(
        act('restart', {}, 'Playit container restarted', 'Restart', 'btn btn-secondary btn-sm', { icon: 'restart' }),
        act('stop', {}, 'Playit container stopped', 'Stop', 'btn btn-danger-soft btn-sm', { icon: 'stop' })
      );
    } else {
      actions.append(
        act('start', {}, 'Playit container started', 'Start', 'btn btn-primary btn-sm', { icon: 'play' })
      );
    }
    actions.append(
      act('recreate', { pull: true }, 'Playit container recreated with the latest image', 'Update image', 'btn btn-secondary btn-sm', { icon: 'download' })
    );
    if (C.exists) {
      actions.append(btn('Remove container', 'btn btn-ghost btn-sm', {
        icon: 'trash',
        onClick: () => confirmDialog({
          title: 'Remove paired playit container?',
          message: 'The container is deleted. Your playit account and tunnels are kept; start it again any time.',
          confirmLabel: 'Remove container',
          confirmClass: 'btn-danger',
          onConfirm: async () => {
            const res = await api('POST', '/api/playit/agent/remove', {});
            if (res && res.status) state.playit = res.status;
            renderPlayit();
            toast('Playit container removed', 'success');
          },
        }),
      }));
    }
  }

  function openTunnelModal(existing) {
    const P = state.playit || {};
    const defaults = P.settings || {};
    const isEdit = Boolean(existing && existing.id);
    const nameInput = el('input', { class: 'input', type: 'text', maxlength: '60', value: isEdit ? existing.name : (defaults.defaultTunnelName || 'Minecraft Java'), placeholder: 'Minecraft Java' });
    const ipInput = el('input', { class: 'input', type: 'text', value: isEdit ? (existing.localIp || '127.0.0.1') : (defaults.defaultTunnelLocalIp || '127.0.0.1'), placeholder: '127.0.0.1' });
    const portInput = el('input', { class: 'input', type: 'number', min: '1', max: '65535', value: String(isEdit ? (existing.localPort || 25565) : (defaults.defaultTunnelPort || 25565)) });
    const protoSel = el('select', { class: 'select' });
    for (const p of ['both', 'tcp', 'udp']) protoSel.append(el('option', { value: p }, p === 'both' ? 'TCP + UDP (recommended for Minecraft)' : p.toUpperCase()));
    protoSel.value = isEdit ? (existing.portType || 'both') : (defaults.defaultTunnelProtocol || 'both');
    if (isEdit) protoSel.disabled = true;
    const form = el('div', { class: 'form-grid' },
      el('label', { class: 'field' }, el('span', {}, 'Tunnel name'), nameInput),
      el('label', { class: 'field' }, el('span', {}, 'Protocol'), protoSel),
      el('label', { class: 'field' }, el('span', {}, 'Local IP / host'), ipInput),
      el('label', { class: 'field' }, el('span', {}, 'Local port'), portInput)
    );
    const content = el('div', {},
      form,
      el('p', { class: 'inline-hint' }, isEdit
        ? 'The paired playit container shares this server container\'s network namespace, so 127.0.0.1 always points at this Minecraft server. Protocol type cannot be changed after creation — delete and recreate the tunnel instead.'
        : 'Playit creates a public address pointing at the local IP and port below. Use 127.0.0.1 and your Minecraft server port (25565 by default).')
    );
    openModal({
      title: isEdit ? `Edit tunnel “${existing.name}”` : 'Create playit tunnel',
      subtitle: 'Public address and routing are managed on your playit account.',
      body: content,
      actions: [
        { label: 'Cancel', class: 'btn btn-ghost' },
        {
          label: isEdit ? 'Save tunnel' : 'Create tunnel',
          class: 'btn btn-primary',
          icon: 'check',
          onClick: async () => {
            const name = nameInput.value.trim();
            const localIp = ipInput.value.trim();
            const localPort = Number(portInput.value);
            if (name.length < 3) throw new Error('Tunnel name must be at least 3 characters');
            if (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535) throw new Error('Local port must be between 1 and 65535');
            if (isEdit) {
              const res = await api('POST', `/api/playit/tunnels/${encodeURIComponent(existing.id)}`, { name, localIp, localPort });
              if (state.playit && Array.isArray(res.tunnels)) state.playit.tunnels = res.tunnels;
              toast('Tunnel updated', 'success');
            } else {
              const res = await api('POST', '/api/playit/tunnels', { name, localIp, localPort, portType: protoSel.value });
              if (state.playit && Array.isArray(res.tunnels)) state.playit.tunnels = res.tunnels;
              toast('Tunnel created', 'success');
            }
            await loadPlayit({ refresh: true });
            setTimeout(() => { if (state.view === 'network') loadPlayit({ refresh: true }); }, 2500);
          },
        },
      ],
    });
  }

  function renderPlayitTunnels() {
    const box = $('#playit-tunnels');
    const empty = $('#playit-tunnels-empty');
    if (!box) return;
    box.replaceChildren();
    const P = state.playit;
    const tunnels = P && Array.isArray(P.tunnels) ? P.tunnels : [];
    if (empty) empty.classList.toggle('hidden', tunnels.length > 0 || !P || !P.linked);
    if (!P || !P.linked) {
      box.append(el('div', { class: 'muted-empty' }, 'Link a playit account to see and manage tunnels.'));
      return;
    }
    if (P.tunnelsError) box.append(el('div', { class: 'form-error' }, `Could not list tunnels: ${P.tunnelsError}`));
    if (!tunnels.length) return;
    for (const t of tunnels) {
      const enabled = t.enabled !== false;
      const main = el('div', { class: 'tunnel-main' },
        el('div', { class: 'tunnel-title' },
          el('strong', {}, t.name || 'Tunnel'),
          el('span', { class: `badge ${enabled ? 'badge-success' : 'badge-muted'}` }, enabled ? 'Enabled' : 'Disabled')
        ),
        el('div', { class: 'tunnel-meta' },
          el('span', {}, `Public: ${t.address || 'assigning address…'}`),
          el('span', {}, `${String(t.portType || 'tcp').toUpperCase()} → ${t.localIp || '127.0.0.1'}:${t.localPort || '?'}`)
        )
      );
      if (t.offlineReasons && t.offlineReasons.length) {
        main.append(el('div', { class: 'tunnel-warn' }, `Offline: ${t.offlineReasons.join(', ')}`));
      }
      const actions = el('div', { class: 'tunnel-actions' },
        btn('Edit', 'btn btn-secondary btn-sm', { icon: 'edit', onClick: () => openTunnelModal(t) }),
        btn(enabled ? 'Disable' : 'Enable', 'btn btn-secondary btn-sm', {
          onClick: async () => {
            try {
              const res = await api('POST', `/api/playit/tunnels/${encodeURIComponent(t.id)}`, { enabled: !enabled });
              if (state.playit && Array.isArray(res.tunnels)) state.playit.tunnels = res.tunnels;
              renderPlayitTunnels();
              toast(enabled ? 'Tunnel disabled' : 'Tunnel enabled', 'success');
              loadPlayit({ refresh: true });
            } catch (err) { reportError(err, 'Could not update tunnel'); }
          },
        }),
        btn('Delete', 'btn btn-danger-soft btn-sm', {
          icon: 'trash',
          onClick: () => confirmDialog({
            title: `Delete tunnel “${t.name}”?`,
            message: 'The public address is removed immediately. Players using it will no longer connect.',
            confirmLabel: 'Delete tunnel',
            confirmClass: 'btn-danger',
            onConfirm: async () => {
              const res = await api('POST', `/api/playit/tunnels/${encodeURIComponent(t.id)}/delete`, {});
              if (state.playit && Array.isArray(res.tunnels)) state.playit.tunnels = res.tunnels;
              renderPlayitTunnels();
              toast('Tunnel deleted', 'success');
              loadPlayit({ refresh: true });
            },
          }),
        })
      );
      box.append(el('div', { class: 'tunnel-item' }, main, actions));
    }
  }

  function renderPlayitSettingsForm(force = false) {
    const form = $('#playit-settings-form');
    const P = state.playit;
    if (!form || !P || !P.settings) return;
    if (form.children.length && !force && state.playitSettingsDraft) return;
    const s = P.settings;
    form.replaceChildren();
    const check = (id, label, checked, hint) => {
      const input = el('input', { type: 'checkbox', id });
      input.checked = Boolean(checked);
      return el('label', { class: 'toggle-row settings-toggle' },
        input,
        el('span', { class: 'toggle-ui' }),
        el('span', {}, el('strong', {}, label), hint ? el('small', {}, hint) : null)
      );
    };
    form.append(
      check('playit-auto-start', 'Start paired agent automatically', s.autoStartAgent, 'Relaunch the agent container with the panel and after linking.'),
      check('playit-auto-tunnel', 'Auto-create a tunnel when linked', s.autoCreateTunnel, 'Only runs when the agent has no tunnels yet.'),
      check('playit-pull', 'Pull latest agent image on start', s.pullImageOnStart, 'Otherwise the local image is used if present.')
    );
    const grid = el('div', { class: 'form-grid' });
    grid.append(
      el('label', { class: 'field' }, el('span', {}, 'Default tunnel name'), el('input', { class: 'input', id: 'playit-default-name', type: 'text', maxlength: '60', value: s.defaultTunnelName || 'Minecraft Java' })),
      el('label', { class: 'field' }, el('span', {}, 'Default protocol'),
        (() => {
          const sel = el('select', { class: 'select', id: 'playit-default-protocol' });
          for (const p of ['both', 'tcp', 'udp']) sel.append(el('option', { value: p }, p === 'both' ? 'TCP + UDP' : p.toUpperCase()));
          sel.value = s.defaultTunnelProtocol || 'both';
          return sel;
        })()),
      el('label', { class: 'field' }, el('span', {}, 'Default local IP'), el('input', { class: 'input', id: 'playit-default-ip', type: 'text', value: s.defaultTunnelLocalIp || '127.0.0.1' })),
      el('label', { class: 'field' }, el('span', {}, 'Default local port'), el('input', { class: 'input', id: 'playit-default-port', type: 'number', min: '1', max: '65535', value: String(s.defaultTunnelPort || 25565) }))
    );
    form.append(grid);
    form.append(el('div', { class: 'inline-actions' },
      el('button', { class: 'btn btn-primary', type: 'submit' }, el('span', { class: 'btn-icon', html: iconHtml('check') }), el('span', {}, 'Save network settings')),
      btn('Refresh status', 'btn btn-secondary', { icon: 'refresh', onClick: () => loadPlayit({ refresh: true }) })
    ));
  }

  async function savePlayitSettings(e) {
    e.preventDefault();
    try {
      const body = { playit: {
        autoStartAgent: Boolean($('#playit-auto-start')?.checked),
        autoCreateTunnel: Boolean($('#playit-auto-tunnel')?.checked),
        pullImageOnStart: Boolean($('#playit-pull')?.checked),
        defaultTunnelName: $('#playit-default-name')?.value || '',
        defaultTunnelProtocol: $('#playit-default-protocol')?.value || 'both',
        defaultTunnelLocalIp: $('#playit-default-ip')?.value || '127.0.0.1',
        defaultTunnelPort: Number($('#playit-default-port')?.value || 25565),
      } };
      const res = await api('PUT', '/api/storage/settings', body);
      if (res && res.settings && state.playit) {
        state.playit.settings = res.settings.playit;
        renderPlayitSettingsForm(true);
      }
      toast('Network settings saved', 'success');
    } catch (err) {
      reportError(err, 'Could not save network settings');
    }
  }

  async function loadPlayitLogs() {
    const pre = $('#playit-logs');
    if (!pre) return;
    pre.textContent = 'Loading agent logs…';
    try {
      const data = await api('GET', '/api/playit/logs?tail=200');
      if (!data.exists) {
        pre.textContent = 'No paired playit container exists yet. Start or link an account first.';
        return;
      }
      const logs = Array.isArray(data.logs) ? data.logs : [];
      pre.textContent = logs.length ? logs.map((l) => (typeof l === 'string' ? l : `${fmtTime(l.t)} ${l.line || l.message || ''}`)).join('\n') : 'No agent output yet.';
      pre.scrollTop = pre.scrollHeight;
    } catch (err) {
      pre.textContent = `Could not load logs: ${err.message}`;
    }
  }

  function renderPlayit() {
    renderPlayitAccount();
    renderPlayitContainer();
    renderPlayitTunnels();
    renderPlayitSettingsForm();
  }

  // ---------------------------------------------------------------------------
  // Backups & storage
  // ---------------------------------------------------------------------------
  async function loadBackups() {
    if (state.backupsLoading) return;
    state.backupsLoading = true;
    try {
      const [b, s] = await Promise.all([api('GET', '/api/backups'), api('GET', '/api/storage')]);
      state.backups = b;
      state.storage = s;
      state.storageDraft = { ...s.settings.storage };
      renderBackups();
      renderStorageForm();
    } catch (err) {
      if (state.view === 'backups') reportError(err, 'Failed to load backups');
    } finally {
      state.backupsLoading = false;
    }
  }

  function confirmBackupRestore(b) {
    const content = el('div', {},
      el('p', {}, `Restore the ${b.type === 'full' ? 'full server' : 'world'} backup from ${fmtDate(b.createdAt)} (${fmtBytes(b.sizeBytes)})?`),
      el('p', {}, 'The server is stopped before restoring and a safety backup of the current state is created automatically. Files included in this backup are replaced.')
    );
    openModal({
      title: `Restore backup ${b.id}`,
      subtitle: b.label || (b.type === 'full' ? 'Full server snapshot' : 'World snapshot'),
      body: content,
      actions: [
        { label: 'Cancel', class: 'btn btn-ghost' },
        {
          label: 'Restore backup',
          class: 'btn btn-danger',
          icon: 'restart',
          onClick: async () => {
            const res = await api('POST', `/api/backups/${encodeURIComponent(b.id)}/restore`, {});
            if (res && res.job) handleJobUpdate(res.job);
            toast('Restore started', 'info', 3000);
          },
        },
      ],
    });
  }

  function renderBackups() {
    const B = state.backups;
    const S = state.storage;
    const list = $('#backups-list');
    const empty = $('#backups-empty');
    const badge = $('#backups-summary-badge');
    const quota = $('#backups-quota');
    const usage = $('#storage-usage');
    if (!list) return;
    if (!B || !S) {
      list.replaceChildren();
      return;
    }
    const backups = Array.isArray(B.backups) ? B.backups : [];
    if (badge) badge.textContent = `${backups.length} backup${backups.length === 1 ? '' : 's'} · ${fmtBytes(B.totalBytes || 0)}`;
    if (quota) {
      const q = Number(B.quotaBytes || 0);
      const pct = q > 0 ? Math.min(100, Math.round(((B.totalBytes || 0) / q) * 100)) : 0;
      quota.replaceChildren();
      quota.append(
        el('div', { class: 'quota-head' },
          el('span', {}, `Backup storage: ${fmtBytes(B.totalBytes || 0)}${q > 0 ? ` of ${fmtBytes(q)}` : ' (unlimited)'}`),
          el('span', { class: 'quota-meta' }, `Max ${B.maxBackups || S.settings.storage.maxBackups} backups`)
        ),
        el('div', { class: 'bar' }, el('div', { class: `bar-fill ${q > 0 && pct > 88 ? 'bar-rose' : 'bar-emerald'}`, style: `width:${pct}%` }))
      );
    }
    list.replaceChildren();
    if (empty) empty.classList.toggle('hidden', backups.length > 0);
    for (const b of backups) {
      const kindBadge = el('span', { class: `badge ${b.type === 'full' ? 'badge-info' : 'badge-success'}` }, b.type === 'full' ? 'Full server' : 'World');
      const title = el('div', { class: 'backup-title' },
        kindBadge,
        el('strong', {}, b.label || b.id),
        b.auto ? el('span', { class: 'badge badge-muted' }, 'Auto') : null
      );
      const meta = el('div', { class: 'backup-meta' },
        el('span', {}, fmtDate(b.createdAt)),
        el('span', {}, fmtBytes(b.sizeBytes)),
        b.fileCount ? el('span', {}, `${b.fileCount} files`) : null,
        b.mcVersion ? el('span', {}, `${b.loader || ''} ${b.mcVersion}`.trim()) : null
      );
      const actions = el('div', { class: 'backup-actions' });
      const dl = el('a', { class: 'btn btn-secondary btn-sm', href: `/api/backups/${encodeURIComponent(b.id)}/download`, download: `${b.id}.tar.gz` }, 'Download');
      dl.prepend(el('span', { class: 'btn-icon', html: iconHtml('download') }));
      actions.append(
        dl,
        btn('Restore', 'btn btn-secondary btn-sm', { icon: 'restart', onClick: () => confirmBackupRestore(b) }),
        btn('Delete', 'btn btn-danger-soft btn-sm', {
          icon: 'trash',
          onClick: () => confirmDialog({
            title: 'Delete this backup?',
            message: `${b.label || b.id} (${fmtBytes(b.sizeBytes)}) will be permanently removed.`,
            confirmLabel: 'Delete backup',
            confirmClass: 'btn-danger',
            onConfirm: async () => {
              await api('DELETE', `/api/backups/${encodeURIComponent(b.id)}`);
              toast('Backup deleted', 'success');
              await loadBackups();
            },
          }),
        })
      );
      list.append(el('div', { class: 'backup-item' },
        el('div', { class: 'backup-info' }, title, meta, b.id ? el('code', { class: 'backup-id' }, b.id) : null),
        actions
      ));
    }
    if (usage) {
      usage.replaceChildren();
      const u = S.usage || {};
      const disk = u.disk || {};
      const rows = [
        ['World', u.breakdown?.world || 0, 'bar-emerald'],
        ['Mods', u.breakdown?.mods || 0, 'bar-violet'],
        ['Plugins', u.breakdown?.plugins || 0, 'bar-cyan'],
        ['Logs', u.breakdown?.logs || 0, 'bar-amber'],
        ['Backups', u.breakdown?.backups || 0, 'bar-blue'],
        ['Other', (u.breakdown?.other || 0) + (u.breakdown?.panel || 0), 'bar-rose'],
      ];
      const total = Math.max(1, u.totalBytes || 1);
      const summary = el('div', { class: 'storage-summary' },
        el('div', {}, el('span', { class: 'storage-big' }, fmtBytes(u.totalBytes || 0)), el('span', { class: 'inline-hint' }, `server folder · ${u.totalFiles || 0} items`)),
        disk.totalBytes ? el('div', { class: 'storage-disk' }, `Disk: ${fmtBytes(disk.freeBytes)} free of ${fmtBytes(disk.totalBytes)}`) : null
      );
      usage.append(summary);
      const bars = el('div', { class: 'storage-bars' });
      for (const [label, bytes, cls] of rows) {
        const pct = Math.min(100, Math.max(bytes > 0 ? 1 : 0, (bytes / total) * 100));
        bars.append(el('div', { class: 'storage-row' },
          el('div', { class: 'storage-row-head' }, el('span', {}, label), el('span', {}, fmtBytes(bytes))),
          el('div', { class: 'bar' }, el('div', { class: `bar-fill ${cls}`, style: `width:${pct}%` }))
        ));
      }
      usage.append(bars);
      if (Array.isArray(u.top) && u.top.length) {
        const top = el('div', { class: 'storage-top' });
        top.append(el('div', { class: 'info-label' }, 'Largest items'));
        for (const item of u.top.slice(0, 6)) {
          top.append(el('div', { class: 'info-row' }, el('span', { class: 'info-value mono' }, item.name), el('span', { class: 'info-label' }, fmtBytes(item.bytes || 0))));
        }
        usage.append(top);
      }
      if (u.truncated) usage.append(el('p', { class: 'inline-hint' }, 'Folder scan stopped early — totals may be lower than actual usage.'));
    }
  }

  function renderStorageForm(force = false) {
    const form = $('#storage-settings-form');
    const S = state.storage;
    if (!form || !S) return;
    if (form.children.length && !force) return;
    const s = S.settings.storage;
    const MB = 1024 * 1024;
    form.replaceChildren();
    const field = (label, input, hint) => el('label', { class: 'field' }, el('span', {}, label), input, hint ? el('small', { class: 'field-hint' }, hint) : null);
    const num = (id, value, min, max, step = '1') => el('input', { class: 'input', id, type: 'number', min: String(min), max: String(max), step, value: String(value) });
    const mb = (bytes) => Math.round((Number(bytes) || 0) / MB);
    const grid = el('div', { class: 'form-grid' });
    grid.append(
      field('Backup quota (MB, 0 = unlimited)', num('st-backup-quota', mb(s.backupQuotaBytes), 0, 1048576), 'Oldest backups are pruned when this is exceeded.'),
      field('Maximum backups kept', num('st-max-backups', s.maxBackups, 1, 500)),
      field('Max upload / mod size (MB)', num('st-max-upload', mb(s.maxUploadBytes), 1, 51200), 'Applies to mod installs and imports.'),
      field('Max server folder size (MB, 0 = unlimited)', num('st-max-server', mb(s.maxServerBytes), 0, 1048576), 'Blocks backups/imports when the server folder is already this large.'),
      field('Auto-backup interval (hours)', num('st-auto-hours', s.autoBackupIntervalHours, 1, 720)),
      (() => {
        const sel = el('select', { class: 'select', id: 'st-auto-kind' });
        sel.append(el('option', { value: 'world' }, 'World only'), el('option', { value: 'full' }, 'Full server'));
        sel.value = s.autoBackupKind;
        return field('Scheduled backup scope', sel);
      })(),
      field('Temp file retention (hours)', num('st-temp-retention', s.tempRetentionHours, 1, 720)),
      field('Log retention (days)', num('st-log-retention', s.logRetentionDays, 1, 3650))
    );
    const autoInput = el('input', { type: 'checkbox', id: 'st-auto-enabled' });
    autoInput.checked = Boolean(s.autoBackupEnabled);
    form.append(
      el('label', { class: 'toggle-row settings-toggle' }, autoInput, el('span', { class: 'toggle-ui' }),
        el('span', {}, el('strong', {}, 'Scheduled backups'), el('small', {}, S.schedule && S.schedule.nextRunAt && s.autoBackupEnabled ? `Next run: ${fmtDate(S.schedule.nextRunAt)}` : 'Automatically snapshot the server on a timer.'))),
      grid,
      el('div', { class: 'inline-actions' },
        el('button', { class: 'btn btn-primary', type: 'submit' }, el('span', { class: 'btn-icon', html: iconHtml('check') }), el('span', {}, 'Save storage settings')),
        btn('Reload', 'btn btn-secondary', { icon: 'refresh', onClick: () => loadBackups() })
      )
    );
  }

  async function saveStorageSettings(e) {
    e.preventDefault();
    const MB = 1024 * 1024;
    const numVal = (id) => Number($(`#${id}`)?.value);
    const body = { storage: {
      backupQuotaBytes: Math.round(numVal('st-backup-quota') * MB),
      maxBackups: Math.round(numVal('st-max-backups')),
      autoBackupEnabled: Boolean($('#st-auto-enabled')?.checked),
      autoBackupIntervalHours: Math.round(numVal('st-auto-hours')),
      autoBackupKind: $('#st-auto-kind')?.value || 'world',
      maxUploadBytes: Math.round(numVal('st-max-upload') * MB),
      maxServerBytes: Math.round(numVal('st-max-server') * MB),
      tempRetentionHours: Math.round(numVal('st-temp-retention')),
      logRetentionDays: Math.round(numVal('st-log-retention')),
    } };
    for (const [k, v] of Object.entries(body.storage)) {
      if (!Number.isFinite(v)) { toast(`Invalid value for ${k}`, 'warn'); return; }
    }
    try {
      const res = await api('PUT', '/api/storage/settings', body);
      if (res && res.settings) {
        state.storage = res;
        renderStorageForm(true);
      }
      await loadBackups();
      toast('Storage settings saved', 'success');
    } catch (err) {
      reportError(err, 'Could not save storage settings');
    }
  }

  async function createBackup() {
    if (jobRunning()) { toast('Another operation is already in progress', 'warn'); return; }
    const kindSel = $('#backup-kind');
    const labelInput = $('#backup-label');
    const kind = kindSel ? kindSel.value : 'world';
    const label = labelInput ? labelInput.value.trim() : '';
    const button = $('#backup-create');
    if (button) button.disabled = true;
    try {
      const res = await api('POST', '/api/backups', { kind, label });
      if (res && res.job) handleJobUpdate(res.job);
      if (labelInput) labelInput.value = '';
      toast(`${kind === 'full' ? 'Full server' : 'World'} backup started`, 'info', 3000);
    } catch (err) {
      reportError(err, 'Could not start backup');
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function cleanupStorage(targets) {
    try {
      const res = await api('POST', '/api/storage/cleanup', { targets });
      const freed = (res.temp?.freedBytes || 0) + (res.logs?.freedBytes || 0);
      const removed = (res.temp?.removed || 0) + (res.logs?.removed || 0);
      toast(`Cleaned ${removed} item${removed === 1 ? '' : 's'} (${fmtBytes(freed)} freed)`, 'success', 5000);
      await loadBackups();
    } catch (err) {
      reportError(err, 'Cleanup failed');
    }
  }

  function submitImport(e) {
    e.preventDefault();
    if (jobRunning()) {
      toast('Another operation is already in progress. Wait for it to finish.', 'warn');
      return;
    }
    const fileInput = $('#import-file');
    const file = fileInput && fileInput.files && fileInput.files[0];
    const progress = $('#import-progress');
    const button = $('#import-submit');
    if (!file) {
      toast('Choose a .tar.gz or .zip archive first', 'warn');
      return;
    }
    const maxUpload = Number(state.storage?.settings?.storage?.maxUploadBytes) || 0;
    if (maxUpload > 0 && file.size > maxUpload) {
      toast(`Archive is larger than the configured upload limit (${fmtBytes(maxUpload)})`, 'warn', 6000);
      return;
    }
    if (!/\.(tar\.gz|tgz|gz|zip)$/i.test(file.name)) {
      toast('Upload a .tar.gz, .tgz or .zip archive', 'warn');
      return;
    }
    const replace = Boolean($('#import-replace')?.checked);
    if (button) button.disabled = true;
    if (progress) progress.textContent = 'Starting upload…';
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/import?replace=${replace ? '1' : '0'}`);
    xhr.setRequestHeader('X-CSRF-Token', state.csrf);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (ev) => {
      if (!progress) return;
      if (ev.lengthComputable && ev.total > 0) {
        const pct = Math.round((ev.loaded / ev.total) * 100);
        progress.textContent = `Uploading ${file.name}: ${pct}% (${fmtBytes(ev.loaded)} / ${fmtBytes(ev.total)})`;
      } else {
        progress.textContent = `Uploading ${file.name}: ${fmtBytes(ev.loaded)}`;
      }
    };
    xhr.onerror = () => {
      if (progress) progress.textContent = 'Upload failed';
      toast('Upload failed — check the panel connection and try again', 'error', 6000);
      if (button) button.disabled = false;
    };
    xhr.onload = () => {
      if (button) button.disabled = false;
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch { data = null; }
      if (xhr.status === 401) {
        handleSessionExpired();
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        const msg = (data && (data.error || data.message)) || `Import failed (HTTP ${xhr.status})`;
        if (progress) progress.textContent = msg;
        toast(msg, 'error', 6500);
        return;
      }
      if (progress) progress.textContent = '';
      if (fileInput) fileInput.value = '';
      const replaceBox = $('#import-replace');
      if (replaceBox) replaceBox.checked = false;
      if (data && data.job) handleJobUpdate(data.job);
      toast('Upload complete — importing in the background', 'info', 4000);
      state.jobLogOpen = true;
      if (state.job && state.job.status === 'running') renderJob();
    };
    xhr.send(file);
  }

  // ---------------------------------------------------------------------------
  // Server controls / navigation
  // ---------------------------------------------------------------------------
  function updateControls() {
    const srv = state.status && state.status.server;
    const alive = Boolean(srv && srv.alive);
    const st = srv ? srv.state : 'stopped';
    const busy = state.serverBusy || jobRunning();
    const setDisabled = (sel, v) => { const n = $(sel); if (n) n.disabled = v; };
    setDisabled('#btn-start', busy || alive || st === 'starting' || st === 'stopping');
    setDisabled('#btn-stop', busy || !alive);
    setDisabled('#btn-restart', busy || !alive);
    updateInstallButton();
    if (!state.playersData) {
      const hint = $('#players-command-hint');
      if (hint) hint.textContent = alive ? 'Player commands run through the server console.' : 'The server is offline — start it to manage players.';
    }
  }

  async function serverAction(action) {
    if (state.serverBusy || jobRunning()) return;
    state.serverBusy = true;
    updateControls();
    try {
      await api('POST', `/api/server/${action}`);
      toast(action === 'start' ? 'Server starting…' : action === 'stop' ? 'Server stopped.' : 'Server restarting…', 'success', 3000);
      await refreshStatus();
    } catch (err) {
      reportError(err, `Could not ${action} server`);
    } finally {
      state.serverBusy = false;
      updateControls();
    }
  }

  function confirmServerAction(action) {
    if (action === 'start') {
      serverAction('start');
      return;
    }
    if (action === 'stop') {
      confirmDialog({
        title: 'Stop the server?',
        message: 'The world will be saved and the server will shut down. Players will be disconnected.',
        confirmLabel: 'Stop server',
        confirmClass: 'btn-danger',
        onConfirm: () => serverAction('stop'),
      });
      return;
    }
    if (action === 'restart') {
      confirmDialog({
        title: 'Restart the server?',
        message: 'The server will stop, save the world and start again. Players will be disconnected briefly.',
        confirmLabel: 'Restart server',
        confirmClass: 'btn-secondary',
        onConfirm: () => serverAction('restart'),
      });
    }
  }

  function setView(view) {
    if (!VIEW_META[view]) view = 'overview';
    if (state.view === 'network' && view !== 'network') stopPlayitPolling();
    state.view = view;
    for (const nav of $$('.nav-item')) nav.classList.toggle('active', nav.dataset.view === view);
    for (const section of $$('.view')) section.classList.toggle('hidden', section.id !== `view-${view}`);
    const meta = VIEW_META[view];
    const title = $('#view-title');
    const sub = $('#view-subtitle');
    if (title) title.textContent = meta[0];
    if (sub) sub.textContent = meta[1];
    if (view === 'overview') {
      refreshStatus();
    } else if (view === 'console') {
      const filter = $('#console-filter');
      setConsoleFilter(filter ? filter.value : '');
      const out = $('#console-output');
      if (out) out.scrollTop = out.scrollHeight;
      const input = $('#console-input');
      if (input) input.focus();
    } else if (view === 'mods') {
      initModsView();
    } else if (view === 'version') {
      renderVersionCurrent();
      loadVersionView();
    } else if (view === 'config') {
      loadConfig();
    } else if (view === 'players') {
      loadPlayers();
    } else if (view === 'network') {
      renderPlayit();
      loadPlayit({ refresh: false });
    } else if (view === 'backups') {
      loadBackups();
    }
  }

  // ---------------------------------------------------------------------------
  // Event wiring
  // ---------------------------------------------------------------------------
  function bindEvents() {
    const loginForm = $('#login-form');
    if (loginForm) loginForm.addEventListener('submit', submitLogin);

    const togglePw = $('#login-toggle-pw');
    if (togglePw) {
      togglePw.addEventListener('click', () => {
        const input = $('#login-password');
        if (!input) return;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        togglePw.innerHTML = iconHtml(show ? 'eyeOff' : 'eye');
        togglePw.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      });
    }

    const logoutBtn = $('#logout-btn');
    if (logoutBtn) logoutBtn.addEventListener('click', logout);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.user) refreshStatus();
    });

    for (const nav of $$('.nav-item')) {
      nav.addEventListener('click', () => setView(nav.dataset.view));
    }

    document.addEventListener('click', (e) => {
      const target = e.target instanceof Element ? e.target.closest('[data-goto]') : null;
      if (target && target.dataset.goto) setView(target.dataset.goto);
    });

    const bindClick = (sel, fn) => { const n = $(sel); if (n) n.addEventListener('click', fn); };
    bindClick('#btn-start', () => confirmServerAction('start'));
    bindClick('#btn-stop', () => confirmServerAction('stop'));
    bindClick('#btn-restart', () => confirmServerAction('restart'));

    bindClick('#job-toggle-log', () => {
      state.jobLogOpen = !state.jobLogOpen;
      renderJob();
    });
    bindClick('#job-dismiss', dismissJob);

    // Console
    const consoleForm = $('#console-form');
    if (consoleForm) {
      consoleForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = $('#console-input');
        if (!input) return;
        const cmd = input.value.trim();
        if (!cmd) return;
        if (!(await submitConsoleCommand(cmd))) return;
        input.value = '';
        state.cmdIdx = -1;
      });
    }
    const consoleInput = $('#console-input');
    if (consoleInput) {
      consoleInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowUp') {
          if (!state.cmdHistory.length) return;
          e.preventDefault();
          if (state.cmdIdx === -1) state.cmdIdx = state.cmdHistory.length;
          state.cmdIdx = Math.max(0, state.cmdIdx - 1);
          consoleInput.value = state.cmdHistory[state.cmdIdx] || '';
        } else if (e.key === 'ArrowDown') {
          if (state.cmdIdx === -1) return;
          e.preventDefault();
          state.cmdIdx += 1;
          if (state.cmdIdx >= state.cmdHistory.length) {
            state.cmdIdx = -1;
            consoleInput.value = '';
          } else {
            consoleInput.value = state.cmdHistory[state.cmdIdx] || '';
          }
        }
      });
    }
    for (const chip of $$('.chip-btn[data-cmd]')) {
      chip.addEventListener('click', async () => {
        const cmd = chip.dataset.cmd || '';
        if (!cmd) return;
        if (await submitConsoleCommand(cmd)) {
          const input = $('#console-input');
          if (input) input.value = '';
        }
      });
    }
    const filterInput = $('#console-filter');
    if (filterInput) filterInput.addEventListener('input', () => setConsoleFilter(filterInput.value));
    bindClick('#console-clear', () => {
      const out = $('#console-output');
      if (out) out.replaceChildren();
    });

    // Mods
    bindClick('#mods-tab-browse', () => switchModsTab('browse'));
    bindClick('#mods-tab-installed', () => switchModsTab('installed'));
    bindClick('#mods-empty-browse-btn', () => switchModsTab('browse'));
    bindClick('#mods-refresh', () => loadMods());
    bindClick('#mods-check-updates', () => loadModUpdates(false));
    bindClick('#mods-update-all', () => {
      const updates = state.modsUpdates && Array.isArray(state.modsUpdates.updates) ? state.modsUpdates.updates : [];
      if (!updates.length) return;
      startModUpdate(updates);
    });
    const searchForm = $('#mod-search-form');
    if (searchForm) searchForm.addEventListener('submit', (e) => { e.preventDefault(); runModSearch(true); });
    const modSort = $('#mod-sort');
    if (modSort) modSort.addEventListener('change', () => runModSearch(true));
    const modLoader = $('#mod-loader');
    if (modLoader) modLoader.addEventListener('change', () => runModSearch(true));
    const modPrev = $('#mod-prev');
    if (modPrev) modPrev.addEventListener('click', () => {
      const S = state.search;
      if (S.offset <= 0) return;
      S.offset = Math.max(0, S.offset - S.limit);
      runModSearch(false);
    });
    const modNext = $('#mod-next');
    if (modNext) modNext.addEventListener('click', () => {
      const S = state.search;
      if (S.offset + S.limit >= S.total) return;
      S.offset += S.limit;
      runModSearch(false);
    });

    // Version
    const loaderTabs = $('#loader-tabs');
    if (loaderTabs) {
      loaderTabs.addEventListener('click', (e) => {
        const tab = e.target instanceof Element ? e.target.closest('.loader-tab') : null;
        if (tab && tab.dataset.loader) setLoaderTab(tab.dataset.loader);
      });
    }
    const verMc = $('#ver-mc');
    if (verMc) verMc.addEventListener('change', () => {
      state.version.selectedMc = verMc.value;
      loadLoaderOptions();
    });
    const verSnapshots = $('#ver-show-snapshots');
    if (verSnapshots) verSnapshots.addEventListener('change', () => {
      populateMcSelect();
      loadLoaderOptions();
    });
    bindClick('#ver-install-btn', handleInstallClick);

    // Config
    const cfgFilter = $('#cfg-filter');
    if (cfgFilter) cfgFilter.addEventListener('input', () => {
      state.cfgFilter = cfgFilter.value || '';
      renderConfig();
    });
    const cfgCategory = $('#cfg-category');
    if (cfgCategory) cfgCategory.addEventListener('change', () => {
      state.cfgCategory = cfgCategory.value || 'all';
      renderConfig();
    });
    bindClick('#cfg-tab-guided', () => switchCfgTab('guided'));
    bindClick('#cfg-tab-raw', () => switchCfgTab('raw'));
    bindClick('#cfg-save', saveConfig);

    // Network / Playit
    bindClick('#playit-tunnel-new', () => openTunnelModal(null));
    bindClick('#playit-tunnels-empty-new', () => openTunnelModal(null));
    bindClick('#playit-logs-refresh', () => loadPlayitLogs());
    const playitForm = $('#playit-settings-form');
    if (playitForm) playitForm.addEventListener('submit', savePlayitSettings);

    // Backups & storage
    bindClick('#backup-create', createBackup);
    bindClick('#cleanup-temp', () => cleanupStorage(['temp']));
    bindClick('#cleanup-logs', () => cleanupStorage(['logs']));
    const storageForm = $('#storage-settings-form');
    if (storageForm) storageForm.addEventListener('submit', saveStorageSettings);
    const importForm = $('#import-form');
    if (importForm) importForm.addEventListener('submit', submitImport);

    // Players
    bindClick('#players-refresh', () => loadPlayers());
    const playerForm = $('#player-action-form');
    if (playerForm) {
      playerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const nameInput = $('#player-name-input');
        const actionSel = $('#player-action-select');
        const name = nameInput ? nameInput.value.trim() : '';
        if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) {
          toast('Enter a valid player name (1–16 letters, numbers or underscores)', 'warn');
          return;
        }
        await playerAction(actionSel ? actionSel.value : 'whitelist-add', name);
        if (nameInput) nameInput.value = '';
      });
    }
    for (const b of $$('#view-players [data-player-action]')) {
      b.addEventListener('click', () => playerAction(b.dataset.playerAction));
    }
  }

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  async function boot() {
    hydrateIcons(document);
    const togglePw = $('#login-toggle-pw');
    if (togglePw) togglePw.innerHTML = iconHtml('eye');
    bindEvents();
    try {
      const res = await fetch('/api/session', { credentials: 'same-origin' });
      const data = await res.json().catch(() => null);
      if (data && data.authenticated) startApp(data);
      else showLogin();
    } catch {
      showLogin('Unable to reach the panel server. Is the container running?');
    }
  }

  boot();
})();
