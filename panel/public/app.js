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
    servers: stroke('<rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/><line x1="7" y1="7" x2="7.01" y2="7"/><line x1="7" y1="17" x2="7.01" y2="17"/>'),
    plus: stroke('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
    edit: stroke('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
    key: stroke('<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 8.8-8.8M15 8l2.5 2.5M18 5l2.5 2.5"/>'),
    copy: stroke('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'),
    folder: stroke('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>'),
    upload: stroke('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>'),
  };

  const LOADER_INFO = {
    fabric: { label: 'Fabric', accent: '#34d399', desc: 'Lightweight, fast-updating mod loader. Downloads the official Fabric server launcher from meta.fabricmc.net.', hasVersion: true, versionLabel: 'Fabric loader version' },
    forge: { label: 'Forge', accent: '#f59e0b', desc: 'The classic modding platform. Runs the official Forge installer — this can take several minutes.', hasVersion: true, versionLabel: 'Forge version' },
    neoforge: { label: 'NeoForge', accent: '#fb923c', desc: 'Modern fork of Forge for recent Minecraft versions. Runs the official NeoForge installer — this can take several minutes.', hasVersion: true, versionLabel: 'NeoForge version' },
    paper: { label: 'Paper', accent: '#38bdf8', desc: 'High-performance server software for plugins. It does not load mods, but is great for Vanilla+ servers.', hasVersion: true, versionLabel: 'Paper build' },
    vanilla: { label: 'Vanilla', accent: '#a3e635', desc: 'The official Mojang server with no mods or plugins. Maximum compatibility with worlds.', hasVersion: false },
  };

  const VIEW_META = {
    servers: ['Fleet', 'Manage and orchestrate all Minecraft servers'],
    overview: ['Overview', 'Live server health, metrics and console'],
    console: ['Console', 'Live output and commands'],
    players: ['Players', 'Players, skin avatars, inventory, advancements and stats'],
    mods: ['Mods', 'Server-compatible mods, one-click updates and modpacks'],
    files: ['Files', 'Server & mod configuration editor'],
    version: ['Versions', 'Switch loaders and manage software snapshots'],
    backups: ['Storage & Backups', 'Backups, disk usage, quotas, retention and scheduled rules'],
    network: ['Network', 'Direct port forwarding and optional tunnel addon'],
    settings: ['Settings', 'Server properties, scheduled tasks and addons'],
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
      else if (k === 'onMouseDown') node.addEventListener('mousedown', v);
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
    if (opts.id) b.id = opts.id;
    if (opts.icon) b.prepend(el('span', { class: 'btn-icon', html: iconHtml(opts.icon) }));
    if (opts.onClick) b.addEventListener('click', opts.onClick);
    if (opts.onMouseDown) b.addEventListener('mousedown', opts.onMouseDown);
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
    search: { q: '', loader: 'fabric', mc: '', sort: 'relevance', categories: [], serverSide: 'compatible', environment: '', minDownloads: 0, license: '', openSource: false, offset: 0, limit: 20, total: 0, hits: [], loading: false },
    version: { loader: 'fabric', mcList: null, latest: null, options: [], optionsSeq: 0, initialized: false },
    config: null,
    cfgFilter: '',
    cfgCategory: 'all',
    cfgTab: 'guided',
    cfgRestartRequired: false,
    playersData: null,
    lastPlayersLoadAt: 0,
    settingsSummary: null,
    serverIconVersion: Date.now(),
    playit: null,
    addons: [],
    localAddons: [],
    currentPairId: null,
    activeServerId: null,
    activeConnState: 'local', // 'local' | 'connected' | 'auth_required' | 'offline'
    remoteAuthNeeded: false,
    switchSeq: 0,
    fleetKeyEnabled: false,
    panelVersion: '3.0.0',
    addonInstances: {},
    settingsTab: 'server',
    metrics: null,
    networkInfo: null,
    snapshots: null,
    snapshotsLoading: false,
    servers: null,
    serversLoading: false,
    backups: null,
    backupsLoading: false,
    storage: null,
    storageDraft: null,
    schedules: [],
    consoleLevel: 'all',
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
  function fmtDateTime(ts) {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '—';
    return `${fmtDate(ts)} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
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
  let modalIdSeq = 0;
  function openModal({ title, subtitle, body, wide, actions = [], onClose }) {
    const prevFocus = document.activeElement;
    const titleId = `modal-title-${++modalIdSeq}`;
    const backdrop = el('div', { class: 'modal-backdrop' });
    const modal = el('div', { class: `modal${wide ? ' wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' });
    const head = el('div', { class: 'modal-head' });
    const headText = el('div', {}, el('h3', { id: titleId }, title));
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

    const getFocusable = () => Array.from(modal.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter((n) => (n.offsetParent !== null || n === document.activeElement) && !n.matches(':disabled'));

    const close = () => {
      if (!backdrop.isConnected) return;
      backdrop.remove();
      document.removeEventListener('keydown', onKey);
      if (typeof hideMcTooltip === 'function') { try { hideMcTooltip(); } catch { /* ignore */ } }
      if (prevFocus && typeof prevFocus.focus === 'function') { try { prevFocus.focus(); } catch { /* ignore */ } }
      if (onClose) { try { onClose(); } catch { /* ignore */ } }
    };
    const onKey = (e) => {
      // Only handle keyboard events for the topmost open modal backdrop
      const allModals = document.querySelectorAll('.modal-backdrop');
      if (allModals.length && allModals[allModals.length - 1] !== backdrop) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key === 'Tab') {
        const items = getFocusable();
        if (!items.length) { e.preventDefault(); modal.focus(); return; }
        const first = items[0];
        const last = items[items.length - 1];
        if (!modal.contains(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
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
    requestAnimationFrame(() => {
      if (!backdrop.isConnected) return;
      const allModals = document.querySelectorAll('.modal-backdrop');
      if (allModals.length && allModals[allModals.length - 1] !== backdrop) return;
      const items = getFocusable();
      const bodyInput = Array.from(bodyEl.querySelectorAll('input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])'))
        .find((n) => n.offsetParent !== null && !n.matches(':disabled'));
      if (bodyInput) { try { bodyInput.focus(); } catch { /* ignore */ } }
      else if (items.length) { try { items[0].focus(); } catch { /* ignore */ } }
      else { try { modal.focus(); } catch { /* ignore */ } }
    });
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
  function activeStorageKey() {
    return `obs_active_server_${location.port || 'default'}`;
  }

  function isRemoteSelected() {
    return Boolean(state.activeServerId && state.currentPairId && state.activeServerId !== state.currentPairId);
  }

  function isHubPath(p) {
    return p === '/api/session' || p === '/api/login' || p === '/api/logout' ||
      p === '/api/servers' || p.startsWith('/api/servers/') || p.startsWith('/api/fleet/');
  }

  function scopePath(p) {
    if (!p || !p.startsWith('/api/')) return p;
    if (isHubPath(p) || !isRemoteSelected()) return p;
    return `/api/fleet/${encodeURIComponent(state.activeServerId)}${p}`;
  }

  function activeServerRecord() {
    const list = (state.servers && Array.isArray(state.servers.servers)) ? state.servers.servers : [];
    return list.find((s) => s.pairId === state.activeServerId) || list.find((s) => s.isCurrent) || null;
  }

  function currentConnState() {
    if (!isRemoteSelected()) return 'local';
    const rec = activeServerRecord();
    if (rec && !rec.running) return 'offline';
    return state.remoteAuthNeeded ? 'auth_required' : 'connected';
  }

  async function api(method, path, body) {
    const finalPath = scopePath(path);
    const isFleetCall = finalPath.startsWith('/api/fleet/');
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
      res = await fetch(finalPath, opts);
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
    if (res.status === 401 && data && data.fleetAuthRequired) {
      if (isFleetCall && isRemoteSelected()) {
        state.remoteAuthNeeded = true;
        state.activeConnState = 'auth_required';
        updateFleetAuthGate();
      }
      const err = new Error(data.error || 'Sign in to this server to manage it.');
      err.status = 401;
      err.fleetAuthRequired = true;
      throw err;
    }
    if (res.status === 401 && path !== '/api/login' && !isFleetCall) {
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
    if (state.sseRetryTimer) { clearTimeout(state.sseRetryTimer); state.sseRetryTimer = null; }
    if (state.sse) { try { state.sse.close(); } catch { /* ignore */ } state.sse = null; }
    if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; }
    if (state.clockTimer) { clearInterval(state.clockTimer); state.clockTimer = null; }
    for (const inst of Object.values(state.addonInstances || {})) {
      if (inst && typeof inst.destroy === 'function') { try { inst.destroy(); } catch { /* ignore */ } }
    }
    state.addonInstances = {};
    state.connected = false;
  }

  function closeAllModals() {
    for (const bd of document.querySelectorAll('.modal-backdrop')) {
      bd.remove();
    }
    if (typeof hideMcTooltip === 'function') { try { hideMcTooltip(); } catch { /* ignore */ } }
  }

  function showLogin(message = '') {
    closeAllModals();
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

  function loadScriptOnce(src) {
    return new Promise((resolve) => {
      if (document.querySelector(`script[data-addon-src="${CSS.escape(src)}"]`)) return resolve(true);
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.dataset.addonSrc = src;
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.head.append(s);
    });
  }

  async function initAddonsForActiveServer() {
    // Load addon list from whichever server is currently selected.
    let list = state.localAddons;
    if (isRemoteSelected()) {
      try {
        const data = await api('GET', '/api/addons');
        list = (data && Array.isArray(data.addons)) ? data.addons : [];
      } catch {
        list = [];
      }
    }
    state.addons = list;
    for (const a of list) {
      if (a.enabled && a.clientScript) {
        const file = a.clientScript.split('/').pop();
        const src = isRemoteSelected()
          ? `/api/fleet/${encodeURIComponent(state.activeServerId)}/addon-asset/${encodeURIComponent(a.id)}/${encodeURIComponent(file)}`
          : a.clientScript;
        await loadScriptOnce(src);
      }
    }
    if (state.view === 'network') loadNetworkView();
    if (state.view === 'settings' && state.settingsTab === 'addons') renderSettingsAddons();
  }

  function closeMobileSidebar() {
    const sb = $('#sidebar');
    const bd = $('#sidebar-backdrop');
    const btnEl = $('#mobile-menu-btn');
    if (sb) sb.classList.remove('open');
    if (bd) bd.classList.add('hidden');
    if (btnEl) btnEl.setAttribute('aria-expanded', 'false');
  }

  function updateServerContextChrome() {
    syncBrowserFavicon();
    const rec = activeServerRecord();
    const sel = $('#fleet-server-select');
    const dot = $('#fleet-server-dot');
    const meta = $('#fleet-server-meta');
    const connPill = $('#fleet-conn-pill');
    const navLabel = $('#nav-server-label');
    const pill = $('#active-server-pill');
    const verBadge = $('#panel-ver-badge');

    if (verBadge) verBadge.textContent = `v${String(state.panelVersion || '3.0.0').replace(/^v/, '').replace(/\.0$/, '')}`;

    const servers = (state.servers && Array.isArray(state.servers.servers)) ? state.servers.servers : [];
    if (sel) {
      sel.replaceChildren();
      if (!servers.length) {
        sel.append(el('option', { value: state.currentPairId || '' }, state.currentPairId || 'This server'));
      } else {
        for (const s of servers) {
          const tag = s.mc && s.mc.online ? ` · ${s.mc.playersOnline}/${s.mc.playersMax}` : (s.running ? ' · up' : ' · off');
          sel.append(el('option', { value: s.pairId }, `${s.displayName || s.pairId}${tag}`));
        }
      }
      if (state.activeServerId && [...sel.options].some((o) => o.value === state.activeServerId)) {
        sel.value = state.activeServerId;
      }
    }

    const conn = currentConnState();
    state.activeConnState = conn;
    const name = (rec && (rec.displayName || rec.defaultName || rec.pairId)) || state.activeServerId || 'Server';
    const isRemote = isRemoteSelected();
    const isRunning = rec ? rec.running : true;
    const mcOnline = rec && rec.mc && rec.mc.online;
    if (dot) dot.className = `status-dot ${mcOnline ? 'state-running' : isRunning ? (conn === 'auth_required' ? 'state-starting' : 'state-starting') : 'state-stopped'}`;
    if (connPill) {
      connPill.className = `conn-mini ${conn}`;
      connPill.textContent = conn === 'local' ? 'Local' : conn === 'connected' ? (rec && rec.sso ? 'SSO' : 'Linked') : conn === 'auth_required' ? 'Locked' : 'Off';
    }
    if (meta) {
      if (conn === 'offline') meta.textContent = 'Container stopped';
      else if (conn === 'auth_required') meta.textContent = 'Password required';
      else if (isRemote) meta.textContent = rec && rec.sso ? 'Remote · SSO linked' : 'Remote · connected';
      else meta.textContent = mcOnline ? `Online · ${rec.mc.playersOnline}/${rec.mc.playersMax}` : 'Hub server · ready';
    }
    if (navLabel) navLabel.textContent = name.length > 22 ? `${name.slice(0, 21)}…` : name;
    if (pill) {
      const showPill = state.view !== 'servers';
      pill.classList.toggle('hidden', !showPill);
      pill.textContent = isRemote ? `Remote: ${name}` : name;
      pill.className = `badge ${showPill ? '' : 'hidden '}${isRemote ? 'badge-accent' : 'badge-info'}`;
    }
    const tbActions = $('.topbar-actions');
    if (tbActions) tbActions.classList.toggle('hidden', state.view === 'servers');

    // Update topbar power controls when viewing a locked or offline remote server.
    if (conn === 'auth_required' || conn === 'offline') {
      const gs = $('#global-status');
      const gst = $('#global-status-text');
      if (gs) gs.className = `status-pill ${conn === 'offline' ? 'state-stopped' : 'state-starting'}`;
      if (gst) gst.textContent = conn === 'offline' ? 'Offline' : 'Locked';
      for (const id of ['#btn-start', '#btn-restart', '#btn-stop']) {
        const b = $(id);
        if (b) { b.disabled = true; b.title = conn === 'offline' ? 'Start the container from Fleet' : 'Connect to this server first'; }
      }
    }
  }

  function updateFleetAuthGate() {
    const conn = currentConnState();
    const isServerView = state.view !== 'servers';
    const needAuth = isServerView && conn === 'auth_required';
    const needOffline = isServerView && conn === 'offline';
    const authGate = $('#fleet-auth-gate');
    const offGate = $('#fleet-offline-gate');
    if (authGate) authGate.classList.toggle('hidden', !needAuth);
    if (offGate) offGate.classList.toggle('hidden', !needOffline);
    for (const section of $$('.view')) {
      if (needAuth || needOffline) section.classList.add('hidden');
      else section.classList.toggle('hidden', section.id !== `view-${state.view}`);
    }
    const rec = activeServerRecord();
    if (needAuth) {
      const title = $('#fleet-auth-title');
      const sub = $('#fleet-auth-sub');
      const meta = $('#fleet-auth-meta');
      const openBtn = $('#fleet-auth-open');
      const url = rec ? serverPanelUrl(rec) : null;
      if (title) title.textContent = `Connect to ${(rec && rec.displayName) || state.activeServerId}`;
      if (sub) sub.textContent = 'Enter that server’s password to manage it right here.';
      if (meta) {
        const parts = [];
        if (rec && rec.panelPort) parts.push(`Panel :${rec.panelPort}`);
        if (rec && rec.gamePort) parts.push(`Game :${rec.gamePort}`);
        if (rec && rec.mc && rec.mc.online) parts.push(`${rec.mc.playersOnline}/${rec.mc.playersMax} players`);
        meta.textContent = parts.join(' · ');
        meta.classList.toggle('hidden', parts.length === 0);
      }
      if (openBtn) {
        if (url) { openBtn.href = url; openBtn.classList.remove('hidden'); }
        else openBtn.classList.add('hidden');
      }
      const pass = $('#fleet-auth-pass');
      if (pass) pass.value = '';
      const err = $('#fleet-auth-error');
      if (err) err.classList.add('hidden');
    }
    if (needOffline) {
      const title = $('#fleet-offline-title');
      const sub = $('#fleet-offline-sub');
      if (title) title.textContent = `${(rec && rec.displayName) || state.activeServerId} is stopped`;
      if (sub) sub.textContent = 'Start the container to manage console, players, mods, and settings.';
    }
    updateServerContextChrome();
  }

  function resetServerScopedState() {
    for (const inst of Object.values(state.addonInstances || {})) {
      if (inst && typeof inst.destroy === 'function') { try { inst.destroy(); } catch { /* ignore */ } }
    }
    state.addonInstances = {};
    state.status = null;
    state.system = null;
    state.install = null;
    state.logs = [];
    state.players = [];
    state.playersData = null;
    state.mods = null;
    state.modsUpdates = null;
    state.config = null;
    state.backups = null;
    state.snapshots = null;
    state.metrics = null;
    state.networkInfo = null;
    state.settingsSummary = null;
    state.storage = null;
    state.storageDraft = null;
    state.schedules = [];
    state.modsInited = false;
    state.modsLoaded = false;
    state.modsRestartNeeded = false;
    state.modUpdatesQueue = [];
    state.cfgRestartRequired = false;
    state.lastPlayersLoadAt = 0;
    state.modsCheckingUpdates = false;
    state.backupsLoading = false;
    state.snapshotsLoading = false;
    sseBackoffMs = 3000;
    if (state.sseRetryTimer) { clearTimeout(state.sseRetryTimer); state.sseRetryTimer = null; }
    const storageForm = $('#storage-settings-form'); if (storageForm) storageForm.replaceChildren();
    state.cmdHistory = [];
    state.cmdIdx = -1;
    state.job = null;
    state.dismissedJobId = null;
    state.activity = [];
    state.serverBusy = false;
    state.consoleFilter = '';
    state.consoleCleared = false;
    state.consoleLevel = 'all';
    state.modUpdatesBatch = 0;
    if (state.version) {
      state.version.optionsSeq = (state.version.optionsSeq || 0) + 1;
      state.version.options = [];
      state.version.selectedMc = '';
    }
    if (state.search) {
      state.search.seq = (state.search.seq || 0) + 1;
      state.search.hits = [];
      state.search.total = 0;
      state.search.loading = false;
    }
    if (typeof assetMetaCache !== 'undefined') assetMetaCache = null;
    if (typeof dynamicAdvTreeCache !== 'undefined') dynamicAdvTreeCache = null;
    if (typeof consoleAcData !== 'undefined') consoleAcData = null;
    const cfgRaw = $('#cfg-raw'); if (cfgRaw) cfgRaw.value = '';
    for (const sel of ['#console-filter', '#cfg-filter', '#files-filter', '#mod-search-input']) {
      const n = $(sel);
      if (n) n.value = '';
    }
    // Clear Files editor state so editing on Server A cannot overwrite Server B on switch!
    if (typeof filesState !== 'undefined') {
      filesState.dir = '';
      filesState.entries = [];
      filesState.activePath = null;
      filesState.lang = 'text';
      filesState.editable = false;
      filesState.original = '';
      filesState.dirty = false;
      const ta = $('#files-textarea'); if (ta) { ta.value = ''; ta.readOnly = true; }
      const hi = $('#files-highlight'); if (hi) hi.innerHTML = '';
      const gut = $('#files-gutter'); if (gut) gut.textContent = '';
      const tree = $('#files-tree'); if (tree) tree.replaceChildren();
      const errBar = $('#files-error-bar'); if (errBar) { errBar.textContent = ''; errBar.classList.add('hidden'); }
      const nm = $('#files-active-name'); if (nm) nm.textContent = 'Select a config file';
      for (const hid of ['#files-format-btn', '#files-revert-btn', '#files-save-btn', '#files-dirty-dot', '#files-lang-badge']) {
        const node = $(hid); if (node) node.classList.add('hidden');
      }
      const wrap = $('#files-editor-wrap'); if (wrap) wrap.classList.add('hidden');
      const emp = $('#files-empty'); if (emp) emp.classList.remove('hidden');
    }
    if (typeof updateFloatingSaveBar === 'function') updateFloatingSaveBar();
    if (state.sse) { try { state.sse.close(); } catch { /* ignore */ } state.sse = null; }
  }

  async function selectServer(pairId, targetView = null, force = false) {
    if (!pairId) return;
    const changing = pairId !== state.activeServerId;
    if (changing && !force && ((typeof isConfigDirty === 'function' && isConfigDirty()) || (typeof isFilesDirty === 'function' && isFilesDirty()))) {
      confirmDialog({
        title: 'Discard unsaved edits?',
        message: 'You have unsaved changes on the current server. Switching servers will discard them.',
        confirmLabel: 'Switch & discard',
        confirmClass: 'btn-danger-soft',
        onConfirm: () => selectServer(pairId, targetView, true),
      });
      return;
    }
    const seq = ++state.switchSeq;
    state.activeServerId = pairId;
    try { localStorage.setItem(activeStorageKey(), pairId); } catch { /* ignore */ }
    if (changing) {
      closeAllModals();
      resetServerScopedState();
      state.remoteAuthNeeded = false;
    }

    const rec = activeServerRecord();
    if (isRemoteSelected()) {
      if (rec && !rec.running) {
        state.remoteAuthNeeded = false;
        state.activeConnState = 'offline';
      } else {
        try {
          const res = await fetch(`/api/fleet/${encodeURIComponent(pairId)}/session`, { credentials: 'same-origin' });
          if (seq !== state.switchSeq) return;
          const st = await res.json().catch(() => null);
          state.remoteAuthNeeded = !(st && st.connected);
          state.activeConnState = st && st.connectionState ? st.connectionState : (state.remoteAuthNeeded ? 'auth_required' : 'connected');
          if (st && Array.isArray(st.addons) && st.addons.length) state.addons = st.addons;
        } catch {
          if (seq !== state.switchSeq) return;
          state.remoteAuthNeeded = true;
          state.activeConnState = 'auth_required';
        }
      }
    } else {
      state.remoteAuthNeeded = false;
      state.activeConnState = 'local';
      state.addons = state.localAddons;
    }

    updateServerContextChrome();
    if (targetView) setView(targetView);
    else updateFleetAuthGate();

    if (state.activeConnState === 'local' || state.activeConnState === 'connected') {
      await initAddonsForActiveServer();
      if (seq !== state.switchSeq) return;
      connectEvents();
      refreshStatus();
      if (state.view && state.view !== 'servers') setView(state.view);
    }
  }

  function startApp(session) {
    state.user = session.username || 'admin';
    state.csrf = session.csrf || '';
    state.currentPairId = session.serverId || session.currentPairId || 'local';
    state.localAddons = Array.isArray(session.addons) ? session.addons : [];
    state.addons = state.localAddons;
    state.fleetKeyEnabled = Boolean(session.fleetKeyEnabled);
    state.panelVersion = session.panelVersion || '3.0.0';
    let savedServer = null;
    try { savedServer = localStorage.getItem(activeStorageKey()); } catch { /* ignore */ }
    state.activeServerId = savedServer || state.currentPairId;
    state.remoteAuthNeeded = false;
    state.activeConnState = isRemoteSelected() ? 'auth_required' : 'local';
    state.sessionExpiredAt = 0;
    $('#login-view').classList.add('hidden');
    $('#app').classList.remove('hidden');
    hydrateIcons(document);
    initModLoaderSelects();
    updateServerContextChrome();
    if (!applyHashRoute()) setView('servers', { fromHistory: true, force: true });
    loadServers().then(async () => {
      const list = (state.servers && state.servers.servers) || [];
      if (state.activeServerId && !list.some((s) => s.pairId === state.activeServerId)) {
        state.activeServerId = state.currentPairId;
        try { localStorage.setItem(activeStorageKey(), state.activeServerId); } catch { /* ignore */ }
      }
      if (isRemoteSelected()) {
        const rec = activeServerRecord();
        if (rec && !rec.running) {
          state.activeConnState = 'offline';
          state.remoteAuthNeeded = false;
        } else {
          const res = await fetch(`/api/fleet/${encodeURIComponent(state.activeServerId)}/session`, { credentials: 'same-origin' }).catch(() => null);
          const st = res ? await res.json().catch(() => null) : null;
          state.remoteAuthNeeded = !(st && st.connected);
          state.activeConnState = st && st.connectionState ? st.connectionState : (state.remoteAuthNeeded ? 'auth_required' : 'connected');
        }
      } else {
        state.remoteAuthNeeded = false;
        state.activeConnState = 'local';
      }
      updateServerContextChrome();
      await initAddonsForActiveServer();
      if (state.activeConnState === 'local' || state.activeConnState === 'connected') {
        connectEvents();
        refreshStatus();
        if (state.view && state.view !== 'servers') {
          setView(state.view, { fromHistory: true, force: true });
        }
      }
      updateFleetAuthGate();
    }).catch(() => {
      state.activeServerId = state.currentPairId;
      state.activeConnState = 'local';
      initAddonsForActiveServer().catch(() => {});
      connectEvents();
      refreshStatus();
    });
    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = setInterval(() => {
      if (document.hidden) return;
      if (state.view === 'servers') loadServers();
      else if (state.activeConnState === 'local' || state.activeConnState === 'connected') refreshStatus();
    }, 10000);
    if (state.clockTimer) clearInterval(state.clockTimer);
    state.clockTimer = setInterval(() => {
      if (!document.hidden) tickClock();
    }, 1000);
    pushActivity('Connected to Obsidian Panel.', 'info');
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
      startApp(data);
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

  let sseBackoffMs = 3000;
  function connectEvents() {
    if (state.sseRetryTimer) { clearTimeout(state.sseRetryTimer); state.sseRetryTimer = null; }
    if (state.sse) { try { state.sse.close(); } catch { /* ignore */ } state.sse = null; }
    if (typeof EventSource === 'undefined') return;
    if (state.activeConnState === 'offline' || (isRemoteSelected() && state.remoteAuthNeeded)) return;
    const es = new EventSource(scopePath('/api/events'), { withCredentials: true });
    state.sse = es;
    es.onopen = () => { sseBackoffMs = 3000; setConnected(true); };
    es.onerror = () => {
      if (state.sse !== es) return;
      setConnected(false);
      if (es.readyState === EventSource.CLOSED && state.user && !state.remoteAuthNeeded && state.activeConnState !== 'offline') {
        const wait = sseBackoffMs;
        sseBackoffMs = Math.min(30000, sseBackoffMs * 2);
        state.sseRetryTimer = setTimeout(async () => {
          state.sseRetryTimer = null;
          if (!state.user || state.sse !== es || state.remoteAuthNeeded || state.activeConnState === 'offline') return;
          try {
            const sRes = await fetch('/api/session', { credentials: 'same-origin' });
            if (sRes.status === 401) { handleSessionExpired(); return; }
          } catch { /* offline; retry SSE */ }
          if (state.user && state.sse === es && !state.remoteAuthNeeded && state.activeConnState !== 'offline') connectEvents();
        }, wait);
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
      case 'whitelist':
        if (!state.settingsSummary) state.settingsSummary = {};
        state.settingsSummary['white-list'] = ev.enabled ? 'true' : 'false';
        if (state.config && state.config.properties) {
          state.config.properties['white-list'] = ev.enabled ? 'true' : 'false';
          if (state.config.draft && state.config.draft['white-list'] !== undefined) {
            state.config.draft['white-list'] = ev.enabled ? 'true' : 'false';
          }
        }
        renderPlayersView();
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

  function syntaxHighlightLogText(raw) {
    const line = String(raw == null ? '' : raw);
    const frag = document.createDocumentFragment();
    // Split standard MC log prefix: [12:34:56] [Server thread/INFO]: message
    const m = line.match(/^(\[\d{2}:\d{2}:\d{2}(?:\.\d+)?\])\s+(\[[^\]]+\])\s*:?\s*(.*)$/);
    if (m) {
      frag.append(el('span', { class: 'syn-ts' }, m[1] + ' '));
      const tag = m[2];
      const tagCls = /ERROR|FATAL/i.test(tag) ? 'syn-lvl-err' : /WARN/i.test(tag) ? 'syn-lvl-warn' : /DEBUG/i.test(tag) ? 'syn-lvl-dbg' : 'syn-lvl-info';
      frag.append(el('span', { class: `syn-tag ${tagCls}` }, tag + ': '));
      appendHighlightedBody(frag, m[3]);
      return frag;
    }
    appendHighlightedBody(frag, line);
    return frag;
  }

  function appendHighlightedBody(frag, body) {
    // Highlight chat speakers, player join/leave, coordinates, and quoted strings
    const re = /(<[A-Za-z0-9_]{1,16}>|"[^"]{1,80}"|(?:\b-?\d+(?:\.\d+)?,\s*-?\d+(?:\.\d+)?,\s*-?\d+(?:\.\d+)?\b)|\b(?:joined the game|left the game|Done \([^)]+\)!)\b|\b[A-Za-z0-9_]{3,16}(?=\s+(?:joined|left|was|fell|drowned|burned|blew|hit|tried|went|shot|slain)\b))/g;
    let last = 0;
    let match;
    while ((match = re.exec(body)) !== null) {
      if (match.index > last) frag.append(document.createTextNode(body.slice(last, match.index)));
      const tok = match[0];
      let cls = 'syn-str';
      if (tok.startsWith('<')) cls = 'syn-player';
      else if (tok.startsWith('"')) cls = 'syn-str';
      else if (/^Done \(/.test(tok) || tok === 'joined the game') cls = 'syn-ok';
      else if (tok === 'left the game') cls = 'syn-warn';
      else if (/^-?\d/.test(tok)) cls = 'syn-coord';
      else cls = 'syn-player';
      if (cls === 'syn-player') {
        const cleanName = tok.replace(/[<>]/g, '').trim();
        const link = el('span', { class: 'syn-player is-clickable', title: `Inspect player ${cleanName}` }, tok);
        link.addEventListener('click', (e) => {
          e.stopPropagation();
          const list = (state.playersData && state.playersData.players) || [];
          const hit = list.find((p) => String(p.name || '').toLowerCase() === cleanName.toLowerCase());
          if (hit && hit.uuid) openPlayerDetail(hit.uuid);
          else { setView('players'); loadPlayers(); }
        });
        frag.append(link);
      } else {
        frag.append(el('span', { class: cls }, tok));
      }
      last = match.index + tok.length;
    }
    if (last < body.length) frag.append(document.createTextNode(body.slice(last)));
  }

  function buildLogLine(entry, mini) {
    const textSpan = el('span', { class: 'log-text' });
    textSpan.append(syntaxHighlightLogText(entry.line));
    const lineEl = el('div', { class: `log-line ${logEntryClass(entry)}` },
      el('span', { class: 'log-time' }, fmtTime(entry.t || Date.now())),
      textSpan
    );
    if (!mini) applyFilterToLine(lineEl, state.consoleFilter);
    return lineEl;
  }

  let consoleAcData = null;
  let consoleAcIdx = 0;
  async function loadConsoleAutocomplete() {
    try {
      consoleAcData = await api('GET', '/api/console/autocomplete');
    } catch { /* ignore */ }
  }
  function getConsoleSuggestions(raw) {
    // Strip leading slash and normalize duplicate spaces (never break cursor spacing)
    const stripped = String(raw || '').replace(/^\/+/, '');
    const endsWithSpace = /\s$/.test(stripped) && stripped.trim().length > 0;
    const normalized = stripped.trim().replace(/\s+/g, ' ');
    const parts = normalized ? normalized.split(' ') : [];
    const cmds = (consoleAcData && consoleAcData.commands) || ['help', 'list', 'say', 'tp', 'gamemode', 'give', 'op', 'deop', 'whitelist', 'kick', 'ban', 'pardon', 'time', 'weather', 'gamerule', 'difficulty', 'save-all', 'stop', 'tps', 'tick', 'execute'];
    const playersList = [...new Set([...(state.players || []), ...((consoleAcData && consoleAcData.players) || [])])];
    const gamerules = (consoleAcData && consoleAcData.gamerules) || ['keepInventory', 'doDaylightCycle', 'doWeatherCycle', 'mobGriefing', 'pvp'];
    const dims = (consoleAcData && consoleAcData.dimensions) || ['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end'];

    if (!parts.length || (parts.length === 1 && !endsWithSpace)) {
      const q = (parts[0] || '').toLowerCase();
      return cmds
        .filter((c) => c.toLowerCase().startsWith(q))
        .slice(0, 12)
        .map((c) => ({ label: c, insert: c, kind: 'cmd', trailingSpace: true }));
    }
    const cmd = parts[0].toLowerCase();
    const cur = endsWithSpace ? '' : parts[parts.length - 1].toLowerCase();
    const argPos = endsWithSpace ? parts.length : parts.length - 1;
    let pool = [];
    let kind = 'arg';
    let trailingSpace = false;
    const prevTok = (parts[argPos - 1] || '').toLowerCase();
    const playerArg1 = new Set(['tp', 'teleport', 'op', 'deop', 'kick', 'ban', 'pardon', 'give', 'effect', 'clear', 'xp', 'experience', 'kill', 'msg', 'tell', 'w', 'whisper']);
    if (cmd === 'gamemode' && argPos === 1) { pool = ['survival', 'creative', 'adventure', 'spectator']; kind = 'mode'; trailingSpace = true; }
    else if (cmd === 'gamemode' && argPos === 2) { pool = playersList; kind = 'player'; }
    else if (cmd === 'tick' && argPos === 1) { pool = ['query', 'rate', 'freeze', 'unfreeze', 'step', 'sprint']; kind = 'arg'; }
    else if (cmd === 'weather' && argPos === 1) { pool = ['clear', 'rain', 'thunder']; kind = 'arg'; }
    else if (cmd === 'time' && argPos === 1) { pool = ['set', 'add', 'query']; kind = 'arg'; trailingSpace = true; }
    else if (cmd === 'time' && argPos === 2 && prevTok === 'set') { pool = ['day', 'noon', 'night', 'midnight']; kind = 'arg'; }
    else if (cmd === 'difficulty' && argPos === 1) { pool = ['peaceful', 'easy', 'normal', 'hard']; kind = 'arg'; }
    else if (cmd === 'whitelist' && argPos === 1) { pool = ['on', 'off', 'add', 'remove', 'list', 'reload']; kind = 'arg'; trailingSpace = true; }
    else if (cmd === 'whitelist' && argPos === 2 && (prevTok === 'add' || prevTok === 'remove')) { pool = playersList; kind = 'player'; }
    else if (cmd === 'gamerule' && argPos === 1) { pool = gamerules; kind = 'rule'; trailingSpace = true; }
    else if (cmd === 'gamerule' && argPos === 2) { pool = ['true', 'false']; kind = 'bool'; }
    else if (cmd === 'execute' && argPos === 1) { pool = ['in', 'as', 'at', 'run']; kind = 'arg'; trailingSpace = true; }
    else if (cmd === 'execute' && prevTok === 'in') { pool = dims; kind = 'dim'; trailingSpace = true; }
    else if (cmd === 'execute' && (prevTok === 'as' || prevTok === 'at')) { pool = playersList; kind = 'player'; trailingSpace = true; }
    else if (argPos === 1 && playerArg1.has(cmd)) { pool = playersList; kind = 'player'; trailingSpace = cmd !== 'op' && cmd !== 'deop' && cmd !== 'pardon'; }
    else if ((cmd === 'tp' || cmd === 'teleport') && argPos === 2) { pool = playersList; kind = 'player'; }
    else { return []; }

    const baseParts = endsWithSpace ? parts : parts.slice(0, -1);
    const basePrefix = baseParts.length ? baseParts.join(' ') + ' ' : '';
    return pool
      .filter((p) => p.toLowerCase().startsWith(cur))
      .slice(0, 12)
      .map((p) => ({
        label: p,
        insert: basePrefix + p,
        kind,
        trailingSpace,
      }));
  }

  function commonPrefix(strings) {
    if (!strings.length) return '';
    let prefix = strings[0];
    for (let i = 1; i < strings.length; i++) {
      let j = 0;
      while (j < prefix.length && j < strings[i].length && prefix[j].toLowerCase() === strings[i][j].toLowerCase()) j++;
      prefix = prefix.slice(0, j);
      if (!prefix) break;
    }
    return prefix;
  }

  let consoleAcListOpen = false;
  function updateConsoleGhost(raw, items) {
    const ghost = $('#console-ghost');
    if (!ghost) return;
    const val = String(raw || '');
    if (!val || !items || !items.length) {
      ghost.textContent = '';
      return;
    }
    const cleanVal = val.replace(/^\/+/, '');
    const pick = items[Math.max(0, Math.min(consoleAcIdx, items.length - 1))];
    if (!pick) { ghost.textContent = ''; return; }
    const normPick = pick.insert;
    if (normPick.toLowerCase().startsWith(cleanVal.trimStart().toLowerCase()) && normPick.length > cleanVal.length) {
      const lead = val.startsWith('/') ? '/' : '';
      ghost.textContent = lead + normPick;
    } else if (/\s$/.test(val) && pick.label) {
      ghost.textContent = val + pick.label;
    } else {
      ghost.textContent = '';
    }
  }

  function renderConsoleAutocomplete(forceOpenList = false) {
    const inp = $('#console-input');
    const box = $('#console-autocomplete');
    if (!inp || !box) return;
    if (document.activeElement !== inp || !inp.value.trim()) {
      consoleAcListOpen = false;
      updateConsoleGhost('', []);
      box.classList.add('hidden');
      box.replaceChildren();
      return;
    }
    const items = getConsoleSuggestions(inp.value);
    if (!items.length) {
      consoleAcListOpen = false;
      updateConsoleGhost('', []);
      box.classList.add('hidden');
      box.replaceChildren();
      return;
    }
    consoleAcIdx = Math.max(0, Math.min(consoleAcIdx, items.length - 1));
    updateConsoleGhost(inp.value, items);
    if (forceOpenList) consoleAcListOpen = true;
    // Don't block console output while just typing — show dropdown only when Tab requests list!
    if (!consoleAcListOpen) {
      box.classList.add('hidden');
      return;
    }
    box.replaceChildren();
    items.forEach((it, idx) => {
      const row = el('div', { class: `ac-item${idx === consoleAcIdx ? ' active' : ''}`, role: 'option' },
        el('span', { class: 'ac-label' }, it.label),
        el('span', { class: `ac-kind kind-${it.kind}` }, it.kind)
      );
      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        inp.value = it.insert + (it.trailingSpace ? ' ' : '');
        consoleAcListOpen = false;
        box.classList.add('hidden');
        updateConsoleGhost('', []);
        inp.focus();
      });
      box.append(row);
    });
    box.classList.remove('hidden');
  }

  function applyFilterToLine(lineEl, filter) {
    const level = state.consoleLevel || 'all';
    const levelOk = level === 'all' || lineEl.classList.contains(level);
    const text = (lineEl.querySelector('.log-text')?.textContent || '').toLowerCase();
    const textOk = !filter || text.includes(filter);
    lineEl.classList.toggle('hidden', !levelOk || (Boolean(filter) && !textOk));
    lineEl.classList.toggle('match', Boolean(filter && textOk && levelOk));
    lineEl.classList.remove('dimmed');
  }

  function scrollLogsToBottom(target = 'both') {
    const run = () => {
      if (target === 'both' || target === 'mini') {
        const mini = $('#ov-console-mini');
        if (mini) mini.scrollTop = mini.scrollHeight;
      }
      if (target === 'both' || target === 'full') {
        const out = $('#console-output');
        if (out) out.scrollTop = out.scrollHeight;
      }
    };
    run();
    requestAnimationFrame(run);
  }

  function renderAllLogs() {
    const mini = $('#ov-console-mini');
    if (mini) {
      mini.replaceChildren();
      const recent = state.logs.slice(-80);
      if (!recent.length) mini.append(el('div', { class: 'mini-empty' }, 'Console output will appear here when the server starts.'));
      for (const entry of recent) mini.append(buildLogLine(entry, true));
    }
    const out = $('#console-output');
    if (out) {
      out.replaceChildren();
      const lines = state.logs.slice(-2000);
      if (!lines.length) out.append(el('div', { class: 'mini-empty' }, 'No console output yet. Start the server or clear any active filter.'));
      for (const entry of lines) out.append(buildLogLine(entry, false));
    }
    scrollLogsToBottom('both');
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
      const empty = out.querySelector('.mini-empty');
      if (empty) empty.remove();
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
      if (lineEl.classList.contains('mini-empty')) continue;
      applyFilterToLine(lineEl, state.consoleFilter);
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
        'white-list': s.properties && s.properties['white-list'],
        motd: s.properties && s.properties.motd != null ? String(s.properties.motd) : '',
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
    const netInfo = state.networkInfo || {};
    const port = netInfo.hostPort || (state.settingsSummary && state.settingsSummary.serverPort) || 25565;
    if (address) {
      address.textContent = `${location.hostname || 'localhost'}:${port}`;
    }
    const netBind = $('#ov-net-bind');
    if (netBind) {
      const bindIp = netInfo.serverIp || (state.settingsSummary && state.settingsSummary.serverIp) || '0.0.0.0';
      const srvPort = netInfo.serverPort || (state.settingsSummary && state.settingsSummary.serverPort) || 25565;
      netBind.textContent = `${bindIp}:${srvPort}${Number(port) !== Number(srvPort) ? ` → host :${port}` : ''}`;
    }
    const netInternal = $('#ov-net-internal');
    if (netInternal) {
      const currentSrv = state.servers && Array.isArray(state.servers.servers)
        ? state.servers.servers.find((x) => x.pairId === state.activeServerId)
        : null;
      netInternal.textContent = netInfo.internalIp || (currentSrv && currentSrv.internalIp) || '—';
    }
    const playitBadge = $('#ov-net-playit-badge');
    if (playitBadge) {
      playitBadge.classList.toggle('hidden', !(netInfo.playitInstalled || hasAddon('playit')));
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
    const rec = activeServerRecord();
    const mcName = $('#ov-mc-name');
    if (mcName) {
      mcName.textContent = (rec && (rec.displayName || rec.defaultName)) || state.activeServerId || 'Minecraft Server';
    }
    const mcPlayers = $('#ov-mc-players');
    if (mcPlayers) {
      mcPlayers.textContent = `${(state.players || []).length}/${state.maxPlayers || 20}`;
    }
    const mcPingWrap = $('#ov-mc-ping');
    if (mcPingWrap) {
      const livePing = rec && rec.mc && rec.mc.online ? rec.mc : (st === 'running' ? { online: true } : null);
      const pingKey = `${state.activeServerId}:${st}:${livePing && livePing.online ? (livePing.latencyMs ?? 'on') : 'off'}`;
      if (mcPingWrap.dataset.pingKey !== pingKey) {
        mcPingWrap.dataset.pingKey = pingKey;
        mcPingWrap.replaceChildren(renderMcPingBars(livePing, st === 'running' || st === 'starting'));
      }
    }
    const mcIconWrap = $('#ov-mc-icon');
    if (mcIconWrap) {
      const iconKey = `${state.activeServerId || ''}:${state.serverIconVersion || 0}`;
      if (mcIconWrap.dataset.iconKey !== iconKey) {
        mcIconWrap.dataset.iconKey = iconKey;
        const img = el('img', { src: scopePath(`/api/assets/server-icon?v=${state.serverIconVersion || 0}`), alt: '', draggable: 'false' });
        img.addEventListener('error', () => { mcIconWrap.innerHTML = DEFAULT_GRASS_ICON_SVG; }, { once: true });
        mcIconWrap.replaceChildren(img);
      }
    }
    const mcMotdEl = $('#ov-mc-motd');
    if (mcMotdEl) {
      const rawMotd = getCurrentMotd();
      if (mcMotdEl.dataset.motdRaw !== rawMotd) {
        mcMotdEl.dataset.motdRaw = rawMotd;
        mcMotdEl.replaceChildren(renderMcMotd(rawMotd || 'A Minecraft Server'));
      }
    }
    updateUptime();
  }

  function updateUptime() {
    const srv = state.status && state.status.server;
    const isUp = Boolean(srv && srv.alive && srv.startedAt);
    const formatted = isUp ? fmtDuration(Date.now() - srv.startedAt) : '—';
    const topWrap = $('#global-uptime');
    const topOut = $('#global-uptime-text');
    if (topWrap) topWrap.classList.toggle('hidden', !isUp);
    if (topOut) topOut.textContent = formatted;
    const out = $('#ov-uptime');
    if (out) out.textContent = formatted;
  }

  async function loadOverviewNetworkInfo() {
    try {
      state.networkInfo = await api('GET', '/api/network/info');
      renderHero();
    } catch { /* optional */ }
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
    const dl = sys.diskLimit || {};
    const disk = sys.disk || {};
    const hasLimit = Number(dl.maxServerBytes) > 0;
    const diskUsed = hasLimit ? (dl.serverBytes || 0) : (dl.serverBytes || disk.usedBytes || 0);
    const diskTotal = hasLimit ? dl.maxServerBytes : (disk.totalBytes || 0);
    setText('#ov-disk-used', fmtBytes(diskUsed));
    setText('#ov-disk-total', hasLimit ? `/ ${fmtBytes(diskTotal)} limit` : (diskTotal ? `/ ${fmtBytes(diskTotal)} vol` : ''));
    const diskBar = $('#ov-disk-bar');
    if (diskBar) {
      const pct = diskTotal ? (diskUsed / diskTotal) * 100 : 0;
      diskBar.style.width = `${clampPct(pct)}%`;
      diskBar.classList.toggle('bar-danger', hasLimit && pct >= 100);
      diskBar.classList.toggle('bar-warn', hasLimit && pct >= 80 && pct < 100);
      const track = diskBar.parentElement;
      if (track) {
        track.classList.toggle('has-disk-limit', hasLimit);
        track.classList.toggle('is-over-limit', hasLimit && pct >= 100);
      }
      let warn = $('#ov-disk-warn');
      if (hasLimit && pct >= 80) {
        if (!warn && track && track.parentElement) {
          warn = el('div', { id: 'ov-disk-warn', class: 'disk-limit-warn' });
          track.parentElement.append(warn);
        }
        if (warn) {
          warn.classList.toggle('is-over', pct >= 100);
          warn.textContent = pct >= 100
            ? `Over limit by ${fmtBytes(diskUsed - diskTotal)} — visual warning only`
            : `Near disk limit (${Math.round(pct)}%)`;
        }
      } else if (warn) {
        warn.remove();
      }
    }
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
      loadSnapshots().catch(() => {});
      if (state.view === 'version') loadVersionView().catch(() => {});
    }
    if (job.type === 'snapshot' || job.type === 'snapshot-restore') {
      if (notify && job.status === 'done') {
        const r = job.result || {};
        if (job.type === 'snapshot-restore') {
          toast(`Restored snapshot ${r.restored || ''}${r.startError ? ` (server not restarted: ${r.startError})` : ''}`, 'success', 7000);
        } else {
          toast(`Snapshot ready${r.id ? `: ${r.id}` : ''}`, 'success', 5000);
        }
      }
      loadSnapshots().catch(() => {});
      loadMods().catch(() => {});
      if (state.view === 'backups') loadBackups().catch(() => {});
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
    initModCategoryFilters();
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
      const curLoader = modLoaderForInstall(state.install);
      const loaderMismatch = Boolean(curLoader && Array.isArray(mod.loaders) && mod.loaders.length && !mod.loaders.includes(curLoader));
      const meta = el('div', { class: 'installed-meta' });
      if (mod.versionNumber) meta.append(el('span', { class: 'badge badge-muted' }, `v${mod.versionNumber}`));
      if (mod.projectId) meta.append(el('span', { class: 'badge badge-info' }, 'Modrinth'));
      if (loaderMismatch) meta.append(el('span', { class: 'badge badge-warn', title: `Built for: ${mod.loaders.join(', ')}` }, `For ${mod.loaders.join('/')}`));
      meta.append(el('span', { class: 'badge badge-muted' }, fmtBytes(mod.size)));
      if (!mod.enabled) meta.append(el('span', { class: 'badge badge-warn' }, 'Disabled'));
      if (update) {
        meta.append(el('span', { class: 'badge badge-accent' }, update.latestVersionNumber ? `Update v${update.latestVersionNumber}` : 'Update available'));
      }
      const actions = el('div', { class: 'installed-actions' },
        update ? btn('Update', 'btn btn-primary btn-sm', { icon: 'download', disabled: jobRunning(), onClick: () => startModUpdate(update) }) : null,
        btn('Swap', 'btn btn-secondary btn-sm', { icon: 'restart', disabled: jobRunning(), title: 'Change version or swap for another mod', onClick: () => openSwapModModal(mod) }),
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

  async function populateModMcSelect() {
    const sel = $('#mod-mc');
    if (!sel || sel.tagName !== 'SELECT') return;
    const current = (state.install && state.install.mcVersion) || '';
    const prev = sel.value || current;
    if (!state.version.mcList) {
      try {
        const data = await api('GET', '/api/versions/vanilla');
        state.version.mcList = (data && Array.isArray(data.versions)) ? data.versions : [];
      } catch { /* fallback below */ }
    }
    const list = (state.version.mcList || []).filter((v) => v.type === 'release').map((v) => v.id);
    if (current && !list.includes(current)) list.unshift(current);
    sel.replaceChildren(el('option', { value: '' }, 'Any MC version'));
    for (const v of list.slice(0, 60)) {
      sel.append(el('option', { value: v }, v === current ? `${v} (server)` : v));
    }
    if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
    else if (current && [...sel.options].some((o) => o.value === current)) sel.value = current;
  }

  const MOD_CATEGORIES = [
    ['optimization', 'Optimization'],
    ['utility', 'Utility'],
    ['technology', 'Technology'],
    ['magic', 'Magic'],
    ['adventure', 'Adventure'],
    ['worldgen', 'Worldgen'],
    ['storage', 'Storage'],
    ['mobs', 'Mobs'],
    ['food', 'Food'],
    ['decoration', 'Decoration'],
    ['economy', 'Economy'],
    ['management', 'Management'],
    ['library', 'Library'],
    ['equipment', 'Equipment'],
    ['transportation', 'Transportation'],
    ['game-mechanics', 'Game Mechanics'],
    ['cursed', 'Cursed'],
    ['minigame', 'Minigame'],
    ['social', 'Social'],
  ];

  function initModCategoryFilters() {
    const wrap = $('#mod-category-checks');
    if (!wrap || wrap.children.length) return;
    if (!Array.isArray(state.search.categories)) state.search.categories = [];
    for (const [slug, label] of MOD_CATEGORIES) {
      const cb = el('input', { type: 'checkbox', value: slug });
      cb.checked = state.search.categories.includes(slug);
      cb.addEventListener('change', () => {
        const set = new Set(state.search.categories || []);
        if (cb.checked) set.add(slug); else set.delete(slug);
        state.search.categories = [...set];
        updateModFilterBadge();
        runModSearch(true);
      });
      wrap.append(el('label', { class: 'mod-cat-chip' }, cb, el('span', {}, label)));
    }
    updateModFilterBadge();
  }

  function modActiveFilterItems() {
    const S = state.search;
    const items = [];
    for (const slug of (S.categories || [])) {
      const found = MOD_CATEGORIES.find(([k]) => k === slug);
      items.push({
        label: found ? found[1] : slug,
        onRemove: () => {
          S.categories = (S.categories || []).filter((x) => x !== slug);
          const cb = $(`#mod-category-checks input[value="${CSS.escape(slug)}"]`);
          if (cb) cb.checked = false;
          updateModFilterBadge();
          runModSearch(true);
        },
      });
    }
    if (S.serverSide && S.serverSide !== 'compatible') {
      items.push({
        label: S.serverSide === 'required' ? 'Server required' : 'Incl. client-only',
        onRemove: () => {
          S.serverSide = 'compatible';
          const s = $('#mod-server-side'); if (s) s.value = 'compatible';
          updateModFilterBadge();
          runModSearch(true);
        },
      });
    }
    if (S.environment) {
      items.push({
        label: S.environment === 'server_only' ? 'Server only' : 'Client & Server',
        onRemove: () => {
          S.environment = '';
          const s = $('#mod-environment'); if (s) s.value = '';
          updateModFilterBadge();
          runModSearch(true);
        },
      });
    }
    if (Number(S.minDownloads) > 0) {
      items.push({
        label: `${Number(S.minDownloads).toLocaleString()}+ downloads`,
        onRemove: () => {
          S.minDownloads = 0;
          const s = $('#mod-min-downloads'); if (s) s.value = '0';
          updateModFilterBadge();
          runModSearch(true);
        },
      });
    }
    if (S.license) {
      items.push({
        label: `License: ${S.license}`,
        onRemove: () => {
          S.license = '';
          const s = $('#mod-license'); if (s) s.value = '';
          updateModFilterBadge();
          runModSearch(true);
        },
      });
    }
    if (S.openSource) {
      items.push({
        label: 'Open source',
        onRemove: () => {
          S.openSource = false;
          const cb = $('#mod-open-source'); if (cb) cb.checked = false;
          updateModFilterBadge();
          runModSearch(true);
        },
      });
    }
    return items;
  }

  function updateModFilterBadge() {
    const items = modActiveFilterItems();
    const count = items.length;
    const badge = $('#mod-filters-count');
    if (badge) {
      badge.textContent = String(count);
      badge.classList.toggle('hidden', count === 0);
    }
    const chipsWrap = $('#mod-active-chips');
    if (chipsWrap) {
      chipsWrap.replaceChildren();
      chipsWrap.classList.toggle('hidden', count === 0);
      for (const item of items) {
        const chip = el('span', { class: 'mod-active-chip' },
          el('span', {}, item.label),
          el('button', { type: 'button', class: 'mod-active-chip-x', 'aria-label': `Remove ${item.label}` }, '×')
        );
        chip.querySelector('button').addEventListener('click', item.onRemove);
        chipsWrap.append(chip);
      }
    }
  }

  let modScrollObserver = null;
  function setupModInfiniteScroll() {
    const wrap = $('#mod-load-more-wrap');
    if (!wrap || modScrollObserver || typeof IntersectionObserver === 'undefined') return;
    modScrollObserver = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      const S = state.search;
      if (state.view !== 'mods' || S.loading) return;
      if (S.offset + S.limit < S.total) {
        S.offset += S.limit;
        runModSearch(false, true);
      }
    }, { rootMargin: '200px' });
    modScrollObserver.observe(wrap);
  }

  async function runModSearch(resetOffset = false, append = false) {
    initModCategoryFilters();
    setupModInfiniteScroll();
    const loaderSel = $('#mod-loader');
    const mcInput = $('#mod-mc');
    const typeSel = $('#mod-type');
    const qInput = $('#mod-search-input');
    const sortSel = $('#mod-sort');
    const results = $('#mod-results');
    const empty = $('#mod-results-empty');
    if (!loaderSel || !results) return;
    const S = state.search;
    const projectType = (typeSel && typeSel.value) === 'modpack' ? 'modpack' : 'mod';
    const loader = loaderSel.value || 'fabric';
    const mc = (mcInput && mcInput.value ? mcInput.value : '').trim();
    const categories = Array.isArray(S.categories) ? S.categories : [];
    const q = (qInput && qInput.value ? qInput.value : '').trim();
    const sort = (sortSel && sortSel.value) || 'relevance';
    const serverSide = ($('#mod-server-side') && $('#mod-server-side').value) || 'compatible';
    const environment = ($('#mod-environment') && $('#mod-environment').value) || '';
    const minDownloads = Number(($('#mod-min-downloads') && $('#mod-min-downloads').value) || 0) || 0;
    const license = ($('#mod-license') && $('#mod-license').value) || '';
    const openSource = Boolean($('#mod-open-source') && $('#mod-open-source').checked);
    if (resetOffset) S.offset = 0;
    S.q = q; S.loader = loader; S.mc = mc; S.sort = sort; S.projectType = projectType;
    S.serverSide = serverSide; S.environment = environment; S.minDownloads = minDownloads;
    S.license = license; S.openSource = openSource;
    updateModFilterBadge();
    S.loading = true;
    S.seq = (S.seq || 0) + 1;
    const seq = S.seq;
    const requestedOffset = S.offset;
    updateModsContext();
    if (empty) empty.classList.add('hidden');
    if (!append) results.replaceChildren(...Array.from({ length: 6 }, () => el('div', { class: 'skeleton-card' })));
    const infoEl = $('#mod-results-info');
    if (infoEl && !append) infoEl.textContent = `Searching Modrinth ${projectType === 'modpack' ? 'modpacks' : (serverSide === 'all' ? 'mods' : 'server-compatible mods')}…`;
    updateModsPager();
    const params = new URLSearchParams({
      type: projectType,
      loader,
      sort,
      serverSide,
      limit: String(S.limit),
      offset: String(requestedOffset),
    });
    if (q) params.set('q', q);
    if (mc) params.set('mc', mc);
    if (categories.length) params.set('categories', categories.join(','));
    if (environment) params.set('environment', environment);
    if (minDownloads > 0) params.set('minDownloads', String(minDownloads));
    if (license) params.set('license', license);
    if (openSource) params.set('openSource', 'true');
    try {
      const data = await api('GET', `/api/modrinth/search?${params.toString()}`);
      if (S.seq !== seq) return;
      S.loading = false;
      S.total = Number(data && data.total) || 0;
      const newHits = data && Array.isArray(data.hits) ? data.hits : [];
      S.offset = requestedOffset;
      if (append) {
        const existingIds = new Set((S.hits || []).map((h) => h.projectId));
        S.hits = [...(S.hits || []), ...newHits.filter((h) => !existingIds.has(h.projectId))];
      } else {
        S.hits = newHits;
      }
      renderModResults();
      const lm = $('#mod-load-more-wrap');
      if (lm) lm.classList.toggle('hidden', S.offset + S.limit >= S.total || !S.hits.length);
    } catch (err) {
      if (S.seq !== seq) return;
      S.loading = false;
      if (!append) { S.hits = []; S.total = 0; results.replaceChildren(); }
      if (empty && !append) {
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
        if (h3) h3.textContent = S.projectType === 'modpack' ? 'No modpacks found' : 'No server-compatible mods found';
        if (p) p.textContent = 'Try a different search term or version filter.';
        empty.classList.remove('hidden');
      }
      if (infoEl) infoEl.textContent = 'No results';
      return;
    }
    if (empty) empty.classList.add('hidden');
    if (infoEl) {
      const from = S.offset + 1;
      const to = Math.min(S.offset + S.limit, S.total);
      const label = S.projectType === 'modpack' ? 'modpacks' : (S.serverSide === 'all' ? 'mods' : (S.serverSide === 'required' ? 'server-required mods' : 'server mods'));
      const filteredSuffix = Number(S.minDownloads) > 0 ? ` (page filtered: ${S.hits.length} match ${fmtNum(S.minDownloads)}+ dl)` : '';
      infoEl.textContent = `${from}–${to} of ${fmtNum(S.total)} ${label} · ${loaderLabel(S.loader)}${S.mc ? ` · MC ${S.mc}` : ''}${filteredSuffix}`;
    }
    for (const hit of S.hits) results.append(buildModCard(hit));
  }

  function buildModCard(hit) {
    const title = hit.title || hit.slug || hit.projectId || 'Unknown';
    const isPack = hit.projectType === 'modpack' || state.search.projectType === 'modpack';
    const top = el('div', { class: 'mod-card-top' },
      modIcon(hit.iconUrl, title),
      el('div', { class: 'mod-title-wrap' },
        el('div', { class: 'mod-title', title }, title),
        el('div', { class: 'mod-author' }, hit.author ? `by ${hit.author}` : '')
      )
    );
    const desc = el('div', { class: 'mod-desc', title: hit.description || '' }, hit.description || 'No description provided.');
    const tags = el('div', { class: 'mod-tags' });
    const SERVER_SIDE_LABELS = {
      required: ['Server required', 'tag-ok'],
      optional: ['Client & server', 'tag'],
      unsupported: ['Client only', 'tag-warn'],
    };
    if (isPack) tags.append(el('span', { class: 'tag tag-accent' }, 'Modpack'));
    else if (hit.serverSide) {
      const [lbl, cls] = SERVER_SIDE_LABELS[hit.serverSide] || [`Server: ${hit.serverSide}`, 'tag'];
      tags.append(el('span', { class: `tag ${cls}` }, lbl));
    }
    if (!isPack && hit.clientSide === 'unsupported') tags.append(el('span', { class: 'tag tag-accent' }, 'Server only'));
    for (const cat of (hit.categories || []).slice(0, 3)) {
      const found = MOD_CATEGORIES.find(([slug]) => slug === cat);
      tags.append(el('span', { class: 'tag' }, found ? found[1] : String(cat)));
    }
    for (const v of (hit.versions || []).slice(0, 2)) tags.append(el('span', { class: 'tag' }, `MC ${v}`));
    const foot = el('div', { class: 'mod-card-foot' },
      el('div', { class: 'mod-stats' }, `${fmtNum(hit.downloads)} downloads`),
      el('div', { class: 'mod-actions' },
        isPack
          ? btn('Install Pack', 'btn btn-primary btn-sm', { icon: 'download', onClick: () => openModpackInstallModal(hit) })
          : btn('Install', 'btn btn-primary btn-sm', { icon: 'download', onClick: () => installModFromHit(hit) }),
        btn('Versions', 'btn btn-secondary btn-sm', { onClick: () => openProjectVersions(hit) })
      )
    );
    return el('div', { class: 'mod-card' }, top, desc, tags, foot);
  }

  function openModpackInstallModal(hit, versionId) {
    const snapCheck = el('input', { type: 'checkbox', checked: true });
    const modeClean = el('input', { type: 'radio', name: 'mp-mode', value: 'clean', checked: true });
    const modeMerge = el('input', { type: 'radio', name: 'mp-mode', value: 'merge' });
    const body = el('div', { class: 'stack-sm' },
      el('p', { style: 'margin:0;color:var(--text);font-size:13px' },
        `Install "${hit.title || hit.slug}"? Everything downloads and stages first while your server runs, then the server stops safely, swaps files, and restarts.`),
      el('label', { class: 'check-inline' }, snapCheck, el('span', {}, 'Take a software snapshot first (recommended)')),
      el('div', { class: 'mp-mode-box' },
        el('label', { class: 'mp-radio' }, modeClean, el('div', {}, el('strong', {}, 'Clean swap'), el('span', {}, 'Replace existing mods/ with the modpack mods (safest)'))),
        el('label', { class: 'mp-radio' }, modeMerge, el('div', {}, el('strong', {}, 'Merge mods'), el('span', {}, 'Keep existing mods and add the modpack files on top')))
      )
    );
    openModal({
      title: `Install modpack: ${hit.title || 'Modpack'}`,
      subtitle: 'Staged download → Stop server → Atomic swap → Start',
      body,
      actions: [
        { label: 'Cancel', class: 'btn btn-ghost' },
        {
          label: 'Stage & Install',
          class: 'btn btn-primary',
          icon: 'download',
          onClick: async () => {
            const mode = modeMerge.checked ? 'merge' : 'clean';
            const loaderSel = $('#mod-loader');
            const mcSel = $('#mod-mc');
            const payload = {
              projectId: hit.projectId || hit.id,
              versionId: versionId || undefined,
              loader: (loaderSel && loaderSel.value) || undefined,
              mc: (mcSel && mcSel.value) || undefined,
              mode,
              saveSnapshot: snapCheck.checked,
            };
            const res = await api('POST', '/api/modrinth/modpack/install', payload);
            if (res && res.job) handleJobUpdate(res.job);
            toast(`Staging modpack ${hit.title || ''}…`, 'info', 3500);
          },
        },
      ],
    });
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

  function openSwapModModal(mod) {
    const install = state.install || {};
    const defaultLoader = modLoaderForInstall(install) || (Array.isArray(mod.loaders) && mod.loaders[0]) || 'fabric';
    const defaultMc = install.mcVersion || '';
    const name = mod.title || mod.baseName || mod.filename;
    const loaderSel = el('select', { class: 'select select-sm' });
    for (const l of ['fabric', 'forge', 'neoforge', 'quilt']) loaderSel.append(el('option', { value: l }, loaderLabel(l)));
    loaderSel.value = defaultLoader;
    const mcInput = el('input', { class: 'input input-sm input-mc', type: 'text', value: defaultMc, placeholder: 'MC version', spellcheck: 'false' });
    const searchInput = el('input', { class: 'input input-sm', type: 'search', placeholder: 'Search Modrinth for a replacement mod…', spellcheck: 'false' });
    const listBox = el('div', { class: 'version-list' });
    const body = el('div', { class: 'swap-modal-body' },
      el('div', { class: 'swap-toolbar' }, searchInput, loaderSel, mcInput,
        btn('Search', 'btn btn-secondary btn-sm', { icon: 'search', onClick: () => runSearch() })
      ),
      listBox
    );
    const modal = openModal({
      title: `Swap “${name}”`,
      subtitle: `Replaces ${mod.filename} once the new version finishes downloading.`,
      body,
      wide: true,
      actions: [{ label: 'Close', class: 'btn btn-ghost' }],
    });
    const doSwap = async (projectId, versionId, title) => {
      if (jobRunning()) { toast('Another operation is already in progress', 'warn'); return; }
      try {
        const res = await api('POST', '/api/modrinth/install', {
          projectId,
          versionId: versionId || undefined,
          loader: loaderSel.value,
          mcVersion: mcInput.value.trim() || defaultMc,
          replaceFilename: mod.filename,
        });
        if (res && res.job) handleJobUpdate(res.job);
        modal.close();
        toast(`Swapping ${name} → ${title}…`, 'info', 3500);
      } catch (err) {
        reportError(err, 'Could not swap mod');
      }
    };
    const loadSameModVersions = async () => {
      if (!mod.projectId) {
        listBox.replaceChildren(el('p', { class: 'inline-hint' }, 'This file was not matched to a Modrinth project yet. Search above to pick a replacement mod.'));
        return;
      }
      listBox.replaceChildren(el('p', { class: 'inline-hint' }, 'Loading available versions…'));
      try {
        const params = new URLSearchParams({ loader: loaderSel.value });
        if (mcInput.value.trim()) params.set('mc', mcInput.value.trim());
        const data = await api('GET', `/api/modrinth/project/${encodeURIComponent(mod.projectId)}/versions?${params}`);
        const versions = (data && data.versions) || [];
        listBox.replaceChildren();
        if (!versions.length) {
          listBox.append(el('p', { class: 'inline-hint' }, `No ${loaderLabel(loaderSel.value)} versions found for ${name}. Try clearing the MC version or searching another mod.`));
          return;
        }
        for (const v of versions.slice(0, 30)) {
          const isCurrent = mod.versionId && v.id === mod.versionId;
          listBox.append(el('div', { class: 'version-row' },
            el('div', { class: 'version-row-main' },
              el('div', { class: 'version-row-name' }, v.name || v.versionNumber || v.id),
              el('div', { class: 'version-row-sub' }, [v.versionNumber, v.versionType, (v.gameVersions || []).slice(0, 3).join(', ')].filter(Boolean).join(' · '))
            ),
            isCurrent
              ? el('span', { class: 'badge badge-success' }, 'Installed')
              : btn('Use version', 'btn btn-primary btn-sm', { icon: 'download', onClick: () => doSwap(mod.projectId, v.id, `${name} ${v.versionNumber || ''}`.trim()) })
          ));
        }
      } catch (err) {
        listBox.replaceChildren(el('p', { class: 'form-error' }, err.message || 'Could not load versions'));
      }
    };
    const runSearch = async () => {
      const q = searchInput.value.trim();
      if (!q) { loadSameModVersions(); return; }
      listBox.replaceChildren(el('p', { class: 'inline-hint' }, 'Searching Modrinth…'));
      try {
        const params = new URLSearchParams({ q, loader: loaderSel.value, limit: '15' });
        if (mcInput.value.trim()) params.set('mc', mcInput.value.trim());
        const data = await api('GET', `/api/modrinth/search?${params}`);
        const hits = (data && data.hits) || [];
        listBox.replaceChildren();
        if (!hits.length) {
          listBox.append(el('p', { class: 'inline-hint' }, 'No matching mods found.'));
          return;
        }
        for (const hit of hits) {
          listBox.append(el('div', { class: 'version-row' },
            el('div', { class: 'installed-main' },
              modIcon(hit.iconUrl, hit.title),
              el('div', { class: 'version-row-main' },
                el('div', { class: 'version-row-name' }, hit.title),
                el('div', { class: 'version-row-sub' }, hit.description || '')
              )
            ),
            btn('Swap to this', 'btn btn-primary btn-sm', { icon: 'restart', onClick: () => doSwap(hit.projectId, null, hit.title) })
          ));
        }
      } catch (err) {
        listBox.replaceChildren(el('p', { class: 'form-error' }, err.message || 'Search failed'));
      }
    };
    searchInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runSearch(); } });
    loaderSel.addEventListener('change', () => (searchInput.value.trim() ? runSearch() : loadSameModVersions()));
    loadSameModVersions();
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
    const clearWrap = $('#ver-clear-mods-wrap');
    const clearBox = $('#ver-clear-mods');
    const curLoader = modLoaderForInstall(state.install) || String((state.install && state.install.loader) || '').toLowerCase();
    const switching = Boolean(curLoader && curLoader !== 'unknown' && curLoader !== active);
    if (clearWrap) clearWrap.classList.toggle('hidden', !switching);
    if (!switching && clearBox) clearBox.checked = false;
  }

  async function loadSnapshots() {
    if (state.snapshotsLoading) return;
    const swSeq = state.switchSeq;
    state.snapshotsLoading = true;
    try {
      const data = await api('GET', '/api/snapshots');
      if (swSeq !== state.switchSeq) return;
      state.snapshots = data;
      renderSnapshots();
    } catch (err) {
      if (swSeq === state.switchSeq && state.view === 'version') reportError(err, 'Failed to load server snapshots');
    } finally {
      if (swSeq === state.switchSeq) state.snapshotsLoading = false;
    }
  }

  async function openSnapshotBrowser(kind, id, titleText) {
    let curPath = '';
    const crumb = el('div', { class: 'snap-crumb mono' });
    const listWrap = el('div', { class: 'snap-file-list' });
    const statusLine = el('div', { class: 'inline-hint', style: 'margin:0' }, 'Loading snapshot tree…');

    async function loadDir(p) {
      curPath = p || '';
      crumb.replaceChildren(
        btn('/', 'btn btn-ghost btn-sm', { onClick: () => loadDir('') })
      );
      if (curPath) {
        const parts = curPath.split('/');
        let acc = '';
        for (const part of parts) {
          acc = acc ? `${acc}/${part}` : part;
          const target = acc;
          crumb.append(el('span', { class: 'crumb-sep' }, '/'), btn(part, 'btn btn-ghost btn-sm', { onClick: () => loadDir(target) }));
        }
      }
      statusLine.textContent = 'Reading restic index…';
      listWrap.replaceChildren();
      try {
        const data = await api('GET', `/api/${kind}/${encodeURIComponent(id)}/files?path=${encodeURIComponent(curPath)}`);
        const entries = Array.isArray(data.entries) ? data.entries : [];
        statusLine.textContent = `${entries.length} item${entries.length === 1 ? '' : 's'}${curPath ? ` in /${curPath}` : ' at root'}`;
        if (!entries.length) {
          listWrap.append(el('p', { class: 'inline-hint' }, 'Folder is empty.'));
          return;
        }
        for (const ent of entries) {
          const row = el('div', { class: 'snap-file-row' });
          if (ent.type === 'dir') {
            row.append(
              el('button', { class: 'snap-file-name is-dir', type: 'button', onClick: () => loadDir(ent.path) }, `📁 ${ent.name}`),
              el('span', { class: 'snap-file-meta' }, 'Folder')
            );
          } else {
            const dlUrl = scopePath(`/api/${kind}/${encodeURIComponent(id)}/file-download?path=${encodeURIComponent(ent.path)}`);
            const dl = el('a', { class: 'btn btn-ghost btn-sm', href: dlUrl, download: ent.name }, 'Download');
            const rst = btn('Restore file', 'btn btn-secondary btn-sm', {
              onClick: async () => {
                try {
                  const res = await api('POST', `/api/${kind}/${encodeURIComponent(id)}/file-restore`, { path: ent.path });
                  if (res && res.undoAvailable) {
                    toast(`Restored ${ent.name} — undo copy saved`, 'success', 5500);
                    statusLine.replaceChildren(
                      el('span', {}, `Restored /${ent.path} · `),
                      btn('Undo restore', 'btn btn-ghost btn-sm', { onClick: async () => {
                        await api('POST', '/api/files/undo', { path: ent.path });
                        toast(`Reverted ${ent.name} to previous version`, 'info');
                        statusLine.textContent = `Undid restore of /${ent.path}`;
                      } })
                    );
                  } else {
                    toast(`Restored ${ent.name}`, 'success');
                    statusLine.textContent = `Restored /${ent.path}`;
                  }
                } catch (err) {
                  reportError(err, 'Could not restore file');
                }
              },
            });
            row.append(
              el('span', { class: 'snap-file-name mono' }, ent.name),
              el('span', { class: 'snap-file-meta' }, fmtBytes(ent.size || 0)),
              el('div', { class: 'snap-file-actions' }, dl, rst)
            );
          }
          listWrap.append(row);
        }
      } catch (err) {
        statusLine.textContent = err.message || 'Could not browse snapshot';
      }
    }

    openModal({
      title: `Snapshot Browser · ${titleText}`,
      subtitle: 'Download or selectively restore individual files (creates an automatic undo copy)',
      body: el('div', { class: 'stack-sm' }, crumb, statusLine, listWrap),
      actions: [{ label: 'Close', class: 'btn btn-primary' }],
    });
    loadDir('');
  }

  function renderSnapshots() {
    const list = $('#snapshots-list');
    const empty = $('#snapshots-empty');
    const badge = $('#snapshots-summary-badge');
    if (!list) return;
    const S = state.snapshots;
    const items = S && Array.isArray(S.snapshots) ? S.snapshots : [];
    if (badge) badge.textContent = `${items.length} snapshot${items.length === 1 ? '' : 's'}${S && S.totalBytes ? ` · ${fmtBytes(S.totalBytes)}` : ''}`;
    list.replaceChildren();
    if (empty) empty.classList.toggle('hidden', items.length > 0);
    for (const snap of items) {
      const title = el('div', { class: 'backup-title' },
        el('span', { class: 'badge badge-accent' }, snap.loader ? loaderLabel(snap.loader) : 'Snapshot'),
        snap.mcVersion ? el('span', { class: 'badge badge-info' }, `MC ${snap.mcVersion}`) : null,
        el('strong', {}, snap.label || snap.id),
        snap.auto ? el('span', { class: 'badge badge-muted' }, 'Auto') : null
      );
      const meta = el('div', { class: 'backup-meta' },
        el('span', {}, fmtDateTime(snap.createdAt)),
        el('span', {}, snap.engine === 'restic' ? `+${fmtBytes(snap.sizeBytes)} delta${snap.originalBytes ? ` (${fmtBytes(snap.originalBytes)} full)` : ''}` : fmtBytes(snap.sizeBytes)),
        snap.engine === 'legacy' ? el('span', { class: 'badge badge-warn' }, 'Legacy .tar.gz') : null,
        snap.modCount ? el('span', {}, `${snap.modCount} mod${snap.modCount === 1 ? '' : 's'}`) : null,
        snap.pluginCount ? el('span', {}, `${snap.pluginCount} plugin${snap.pluginCount === 1 ? '' : 's'}`) : null,
        snap.loaderVersion ? el('span', {}, `Loader ${snap.loaderVersion}`) : null
      );
      const dlExt = snap.engine === 'restic' ? 'zip' : 'tar.gz';
      const dlLabel = snap.engine === 'restic' ? 'Download ZIP' : 'Download .tar.gz';
      const dl = el('a', { class: 'btn btn-secondary btn-sm', href: scopePath(`/api/snapshots/${encodeURIComponent(snap.id)}/download`), download: `${snap.id}.${dlExt}` }, dlLabel);
      dl.prepend(el('span', { class: 'btn-icon', html: iconHtml('download') }));
      const actions = el('div', { class: 'backup-actions' },
        snap.engine === 'restic' ? btn('Browse files', 'btn btn-ghost btn-sm', {
          icon: 'folder',
          onClick: () => openSnapshotBrowser('snapshots', snap.id, snap.label || snap.id),
        }) : null,
        dl,
        btn('Restore / Switch', 'btn btn-primary btn-sm', {
          icon: 'restart',
          disabled: jobRunning(),
          onClick: () => confirmDialog({
            title: `Switch to snapshot ${snap.label || snap.id}?`,
            message: `This replaces your server JARs, loader, mods, plugins and configs with ${snap.loader ? loaderLabel(snap.loader) : 'this snapshot'}${snap.mcVersion ? ` ${snap.mcVersion}` : ''}. Your world and player data are kept untouched. A safety snapshot is saved first.`,
            confirmLabel: 'Restore snapshot',
            confirmClass: 'btn-primary',
            onConfirm: async () => {
              const res = await api('POST', `/api/snapshots/${encodeURIComponent(snap.id)}/restore`, {});
              if (res && res.job) handleJobUpdate(res.job);
              toast('Restoring server snapshot…', 'info', 3000);
            },
          }),
        }),
        btn('Delete', 'btn btn-danger-soft btn-sm', {
          icon: 'trash',
          onClick: () => confirmDialog({
            title: 'Delete this snapshot?',
            message: `${snap.label || snap.id} (${fmtBytes(snap.sizeBytes)}) will be permanently removed. World backups are unaffected.`,
            confirmLabel: 'Delete snapshot',
            confirmClass: 'btn-danger',
            onConfirm: async () => {
              await api('DELETE', `/api/snapshots/${encodeURIComponent(snap.id)}`);
              toast('Snapshot deleted', 'success');
              await loadSnapshots();
            },
          }),
        })
      );
      list.append(el('div', { class: 'backup-item' },
        el('div', { class: 'backup-info' }, title, meta, el('code', { class: 'backup-id' }, snap.id)),
        actions
      ));
    }
  }

  async function createSnapshot() {
    if (jobRunning()) { toast('Another operation is already in progress', 'warn'); return; }
    const labelInput = $('#snapshot-label');
    const label = labelInput ? labelInput.value.trim() : '';
    try {
      const res = await api('POST', '/api/snapshots', { label });
      if (res && res.job) handleJobUpdate(res.job);
      if (labelInput) labelInput.value = '';
      toast('Creating server software snapshot…', 'info', 3000);
    } catch (err) {
      reportError(err, 'Could not create snapshot');
    }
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
    const loaderKey = String(install.loader || '').toLowerCase();
    const loaderAccent = (LOADER_INFO[loaderKey] && LOADER_INFO[loaderKey].accent) || '#34d399';
    const loaderGlyph = ({ fabric: 'mods', forge: 'shield', neoforge: 'shield', paper: 'edit', vanilla: 'cube' })[loaderKey] || 'cube';
    if (badge) badge.classList.toggle('hidden', !install.inferred);
    const hero = el('div', { class: 'version-hero', style: `--loader-accent:${loaderAccent}` },
      el('div', { class: 'loader-logo', style: `color:${loaderAccent};border-color:${loaderAccent}44;background:${loaderAccent}18`, html: iconHtml(loaderGlyph) }),
      el('div', {},
        el('div', { class: 'version-hero-title' }, `${loaderLabel(install.loader)}${install.mcVersion ? ` · ${install.mcVersion}` : ''}`),
        el('div', { class: 'version-hero-sub' }, install.inferred ? 'Found in existing server files' : 'Installed from the panel')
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
    if (install.installedAt) add('Installed', new Date(install.installedAt).toLocaleString());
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
      stopServer: true, // Server always stops safely before swapping software
      startAfter: Boolean($('#ver-start-after') && $('#ver-start-after').checked),
      saveSnapshot: !$('#ver-save-snapshot') || Boolean($('#ver-save-snapshot').checked),
      clearMods: Boolean($('#ver-clear-mods') && $('#ver-clear-mods').checked),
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
    addRow('Pre-switch snapshot', body.saveSnapshot ? 'Saved automatically' : 'Skipped');
    if (body.clearMods) addRow('Mods folder', 'Cleared before install');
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
    const swSeq = state.switchSeq;
    try {
      const data = await api('GET', '/api/settings');
      if (swSeq !== state.switchSeq) return;
      applyConfigData(data);
      state.cfgRestartRequired = false;
      renderConfig();
      updateCfgRestartNote();
    } catch (err) {
      if (swSeq === state.switchSeq) reportError(err, 'Failed to load configuration');
    }
  }

  function buildCfgItem(field) {
    const key = field.key;
    const meta = field.meta || { key, label: key, type: 'string', control: 'text', description: '' };
    const rawValue = state.config.draft[key] != null ? state.config.draft[key] : (state.config.properties[key] || '');
    let str = String(rawValue);
    const update = (v, node) => {
      if (!state.config) return;
      state.config.draft[key] = v;
      const item = node && node.closest ? node.closest('.cfg-item') : null;
      if (item) item.classList.toggle('dirty', String(v) !== String(state.config.properties[key] || ''));
      updateFloatingSaveBar();
    };
    let input;
    const control = meta.control || 'text';
    if (control === 'toggle') {
      const cb = el('input', { type: 'checkbox', dataset: { key } });
      cb.checked = str === 'true';
      cb.addEventListener('change', (e) => update(cb.checked ? 'true' : 'false', cb));
      const sw = el('label', { class: 'cfg-switch' }, cb, el('span', { class: 'cfg-switch-track' }));
      return el('div', { class: 'cfg-item cfg-item-bool' },
        el('div', { class: 'cfg-label-wrap' },
          el('span', { class: 'cfg-label' }, meta.label || key),
          meta.restartRequired ? el('span', { class: 'badge badge-warn cfg-mini-badge' }, 'Restart') : null
        ),
        sw
      );
    } else if (key === 'motd') {
      const preview = el('div', { class: 'mc-srv-motd cfg-motd-box' }, renderMcMotd(str || 'A Minecraft Server'));
      const editBtn = btn('Edit MOTD', 'btn btn-secondary btn-sm', {
        icon: 'edit',
        onClick: () => openMotdEditor(str, (nextVal) => {
          update(nextVal, null);
          preview.replaceChildren(renderMcMotd(nextVal || 'A Minecraft Server'));
          str = nextVal;
        }),
      });
      const iconBtn = btn('Server Icon', 'btn btn-ghost btn-sm', { icon: 'upload', onClick: openServerIconEditor });
      return el('div', { class: 'cfg-item cfg-item-wide' },
        el('div', { class: 'cfg-item-head' },
          el('div', { class: 'cfg-label-wrap' }, el('span', { class: 'cfg-label' }, 'MOTD & Server Icon')),
          el('div', { class: 'inline-actions', style: 'margin:0' }, iconBtn, editBtn)
        ),
        preview
      );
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
    let datalistEl = null;
    if (meta.suggestions && Array.isArray(meta.suggestions) && input.tagName === 'INPUT') {
      const listId = `cfg-suggest-${key.replace(/[^A-Za-z0-9_-]/g, '-')}`;
      datalistEl = el('datalist', { id: listId });
      for (const s of meta.suggestions) datalistEl.append(el('option', { value: s }));
      input.setAttribute('list', listId);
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
      datalistEl,
      meta.description ? el('p', { class: 'cfg-desc' }, meta.description) : null,
      meta.min !== undefined || meta.max !== undefined ? el('p', { class: 'cfg-range' }, `Range: ${meta.min ?? '—'} – ${meta.max ?? '∞'}`) : null,
      meta.patternHint ? el('p', { class: 'cfg-range' }, meta.patternHint) : null,
    ];
    return el('div', { class: 'cfg-item' }, ...body);
  }

  const MC_COLORS = {
    '0': '#000000', '1': '#0000aa', '2': '#00aa00', '3': '#00aaaa',
    '4': '#aa0000', '5': '#aa00aa', '6': '#ffaa00', '7': '#aaaaaa',
    '8': '#555555', '9': '#5555ff', a: '#55ff55', b: '#55ffff',
    c: '#ff5555', d: '#ff55ff', e: '#ffff55', f: '#ffffff',
  };

  function renderMcMotd(raw) {
    const wrap = el('span', { class: 'mc-motd-render' });
    const text = String(raw || '').replace(/\\n/g, '\n');
    const lines = text.split(/\r?\n/).slice(0, 2);
    lines.forEach((line, li) => {
      if (li > 0) wrap.append(el('br'));
      let color = '#aaaaaa', bold = false, italic = false, under = false, strike = false, obf = false;
      let buf = '';
      const flush = () => {
        if (!buf) return;
        const styles = [`color:${color}`];
        if (bold) styles.push('font-weight:700');
        if (italic) styles.push('font-style:italic');
        const dec = [];
        if (under) dec.push('underline');
        if (strike) dec.push('line-through');
        if (dec.length) styles.push(`text-decoration:${dec.join(' ')}`);
        const sp = el('span', { class: obf ? 'mc-obf' : undefined, style: styles.join(';') }, buf);
        wrap.append(sp);
        buf = '';
      };
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if ((ch === '§' || ch === '&') && i + 1 < line.length) {
          const code = line[i + 1].toLowerCase();
          // Support &#RRGGBB hex codes
          if (ch === '&' && code === '#' && /^[0-9a-f]{6}$/i.test(line.slice(i + 2, i + 8))) {
            flush();
            color = '#' + line.slice(i + 2, i + 8);
            i += 7;
            continue;
          }
          // Support §x§R§R§G§G§B§B hex codes
          if (ch === '§' && code === 'x' && i + 13 < line.length) {
            const hexSeq = line.slice(i + 2, i + 14);
            const hm = hexSeq.match(/^§([0-9a-f])§([0-9a-f])§([0-9a-f])§([0-9a-f])§([0-9a-f])§([0-9a-f])$/i);
            if (hm) {
              flush();
              color = '#' + hm.slice(1).join('');
              i += 13;
              continue;
            }
          }
          if (MC_COLORS[code]) {
            flush(); color = MC_COLORS[code]; bold = false; italic = false; under = false; strike = false; obf = false; i++; continue;
          }
          if (code === 'l') { flush(); bold = true; i++; continue; }
          if (code === 'o') { flush(); italic = true; i++; continue; }
          if (code === 'n') { flush(); under = true; i++; continue; }
          if (code === 'm') { flush(); strike = true; i++; continue; }
          if (code === 'k') { flush(); obf = true; i++; continue; }
          if (code === 'r') { flush(); color = '#aaaaaa'; bold = false; italic = false; under = false; strike = false; obf = false; i++; continue; }
        }
        buf += ch;
      }
      flush();
    });
    return wrap;
  }

  function syncBrowserFavicon() {
    let link = document.querySelector('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.append(link);
    }
    if (!state.activeServerId) {
      link.type = 'image/svg+xml';
      link.href = '/favicon.svg';
      return;
    }
    const url = scopePath(`/api/assets/server-icon?v=${Date.now()}`);
    const probe = new Image();
    probe.onload = () => { link.type = 'image/png'; link.href = url; };
    probe.onerror = () => { link.type = 'image/svg+xml'; link.href = '/favicon.svg'; };
    probe.src = url;
  }

  function getCurrentMotd() {
    if (state.config && state.config.properties && state.config.properties.motd != null) {
      return String(state.config.properties.motd);
    }
    if (state.settingsSummary && state.settingsSummary.motd != null) {
      return String(state.settingsSummary.motd);
    }
    return '';
  }

  async function saveMotdDirect(nextVal) {
    const res = await api('PUT', '/api/settings', { properties: { motd: nextVal } });
    const savedProps = (res && res.properties) || {};
    const savedMotd = savedProps.motd != null ? String(savedProps.motd) : nextVal;
    if (!state.settingsSummary) state.settingsSummary = {};
    state.settingsSummary.motd = savedMotd;
    if (state.config && state.config.properties) {
      const wasDirty = isConfigDirty();
      const prevMotd = state.config.properties.motd;
      const prevDraft = state.config.draft && state.config.draft.motd;
      state.config.properties.motd = savedMotd;
      if (state.config.draft && (prevDraft === prevMotd || prevDraft == null)) {
        state.config.draft.motd = savedMotd;
      }
      if (!wasDirty && res.raw != null) state.config.raw = res.raw;
      if (state.view === 'settings') renderConfig();
    }
    if (res && res.restartRequired) state.cfgRestartRequired = true;
    renderHero();
    loadServers().catch(() => {});
    updateFloatingSaveBar();
    toast(res && res.restartRequired ? 'MOTD saved. Restart the server to update it in-game.' : 'MOTD saved.', 'success', 4500);
  }

  async function openOverviewMotdEditor() {
    if (!state.settingsSummary && !(state.config && state.config.properties)) {
      await ensureSettingsSummary();
    }
    openMotdEditor(getCurrentMotd(), saveMotdDirect, {
      saveLabel: 'Save MOTD',
      subtitle: 'Live Minecraft multiplayer server list preview — saves directly to server.properties',
    });
  }

  function openServerIconEditor(opts = {}) {
    const onUpdated = typeof opts.onUpdated === 'function' ? opts.onUpdated : null;
    let img = null;
    let zoom = 1;
    let rot = 0; // degrees (0, 90, 180, 270)
    let offX = 0;
    let offY = 0;
    let dragging = false;
    let dragX = 0, dragY = 0, startOffX = 0, startOffY = 0;

    const canvas = el('canvas', { width: '256', height: '256', class: 'icon-crop-canvas' });
    const preview = el('canvas', { width: '64', height: '64', class: 'icon-crop-preview' });
    const fileInput = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', class: 'hidden' });
    const zoomInput = el('input', { type: 'range', min: '1', max: '4', step: '0.02', value: '1', class: 'icon-crop-slider' });
    const statusText = el('span', { class: 'inline-hint', style: 'margin:0' }, 'Drop or choose any image, drag to frame, zoom & rotate.');

    const drawCrop = () => {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0a0e16';
      ctx.fillRect(0, 0, 256, 256);
      if (img) {
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const baseScale = Math.max(256 / iw, 256 / ih);
        const s = baseScale * zoom;
        ctx.save();
        ctx.translate(128 + offX, 128 + offY);
        ctx.rotate((rot * Math.PI) / 180);
        ctx.drawImage(img, -iw * s / 2, -ih * s / 2, iw * s, ih * s);
        ctx.restore();
      }
      // Subtle crop guide border
      ctx.strokeStyle = 'rgba(16,185,129,0.75)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, 254, 254);

      const pctx = preview.getContext('2d');
      pctx.imageSmoothingEnabled = true;
      pctx.imageSmoothingQuality = 'high';
      pctx.clearRect(0, 0, 64, 64);
      pctx.drawImage(canvas, 2, 2, 252, 252, 0, 0, 64, 64);
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (!img) return;
      dragging = true; dragX = e.clientX; dragY = e.clientY; startOffX = offX; startOffY = offY;
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      offX = startOffX + (e.clientX - dragX);
      offY = startOffY + (e.clientY - dragY);
      drawCrop();
    });
    canvas.addEventListener('pointerup', () => { dragging = false; });
    canvas.addEventListener('wheel', (e) => {
      if (!img) return;
      e.preventDefault();
      zoom = Math.max(1, Math.min(4, zoom + (e.deltaY < 0 ? 0.1 : -0.1)));
      zoomInput.value = String(zoom);
      drawCrop();
    }, { passive: false });
    zoomInput.addEventListener('input', () => { zoom = Number(zoomInput.value) || 1; drawCrop(); });

    const loadFile = (file) => {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const im = new Image();
        im.onload = () => { img = im; zoom = 1; rot = 0; offX = 0; offY = 0; zoomInput.value = '1'; statusText.textContent = `${file.name} (${im.naturalWidth}×${im.naturalHeight}) → 64×64 PNG`; drawCrop(); };
        im.src = reader.result;
      };
      reader.readAsDataURL(file);
    };
    fileInput.addEventListener('change', () => loadFile(fileInput.files && fileInput.files[0]));

    // Preload existing server icon so user can inspect or rotate it immediately (fallback cleanly if none set)
    const curImg = new Image();
    curImg.crossOrigin = 'anonymous';
    curImg.onload = () => { if (!img) { img = curImg; drawCrop(); } };
    curImg.onerror = () => { statusText.textContent = 'No custom server-icon.png yet — choose an image to crop to 64×64.'; };
    curImg.src = scopePath(`/api/assets/server-icon?v=${Date.now()}`);

    const tools = el('div', { class: 'icon-crop-tools' },
      btn('Choose image', 'btn btn-secondary btn-sm', { icon: 'upload', onClick: () => fileInput.click() }),
      btn('↺ 90°', 'btn btn-ghost btn-sm', { onClick: () => { rot = (rot + 270) % 360; drawCrop(); } }),
      btn('↻ 90°', 'btn btn-ghost btn-sm', { onClick: () => { rot = (rot + 90) % 360; drawCrop(); } }),
      btn('Reset', 'btn btn-ghost btn-sm', { onClick: () => { zoom = 1; rot = 0; offX = 0; offY = 0; zoomInput.value = '1'; drawCrop(); } })
    );

    const previewRow = el('div', { class: 'icon-crop-preview-row' },
      preview,
      el('div', {}, el('strong', { style: 'font-size:0.84rem' }, '64×64 live preview'), el('div', { class: 'inline-hint', style: 'margin:0' }, 'Used on Fleet list & browser tab favicon'))
    );

    const body = el('div', { class: 'icon-crop-wrap' },
      fileInput,
      canvas,
      el('label', { class: 'field' }, el('span', {}, 'Zoom'), zoomInput),
      tools,
      previewRow,
      statusText
    );
    drawCrop();

    openModal({
      title: 'Server Icon Editor',
      subtitle: 'Frame, zoom & rotate to crop exactly 64×64 PNG',
      body,
      actions: [
        {
          label: 'Remove custom icon',
          class: 'btn btn-danger-soft',
          onClick: async () => {
            await api('DELETE', '/api/assets/server-icon');
            state.serverIconVersion = Date.now();
            syncBrowserFavicon();
            renderHero();
            if (onUpdated) onUpdated();
            loadServers().catch(() => {});
            toast('Reverted to default server icon', 'success');
          },
        },
        { label: 'Cancel', class: 'btn btn-ghost' },
        {
          label: 'Save 64×64 Icon',
          class: 'btn btn-primary',
          icon: 'check',
          onClick: async () => {
            if (!img) throw new Error('Choose an image first');
            const dataUrl = preview.toDataURL('image/png');
            await api('POST', '/api/assets/server-icon', { dataUrl });
            state.serverIconVersion = Date.now();
            syncBrowserFavicon();
            renderHero();
            if (onUpdated) onUpdated();
            loadServers().catch(() => {});
            toast('Saved server-icon.png (restart MC to broadcast in-game)', 'success');
          },
        },
      ],
    });
  }

  function isConfigDirty() {
    if (!state.config || !state.config.properties) return false;
    const rawEl = $('#cfg-raw');
    if (rawEl && rawEl.value !== (state.config.raw || '')) return true;
    for (const key of state.config.entries || []) {
      const orig = String(state.config.properties[key] || '');
      const draft = state.config.draft && state.config.draft[key] != null ? String(state.config.draft[key]) : orig;
      if (draft !== orig) return true;
    }
    return false;
  }

  function isFilesDirty() {
    const ta = $('#files-textarea');
    return Boolean(filesState && filesState.activePath && filesState.editable && ta && ta.value !== filesState.original);
  }

  function updateFloatingSaveBar() {
    const bar = $('#floating-save-bar');
    const txt = $('#floating-save-text');
    if (!bar) return;
    const cfgDirty = isConfigDirty();
    const fileDirty = isFilesDirty();
    const show = cfgDirty || fileDirty;
    bar.classList.toggle('hidden', !show);
    if (!show || !txt) return;
    if (fileDirty && cfgDirty) txt.textContent = 'Unsaved config & file changes';
    else if (fileDirty) txt.textContent = `Unsaved changes in ${filesState.activePath}`;
    else txt.textContent = 'Unsaved server settings';
  }

  const MC_COLOR_META = [
    ['0', '#000000', 'Black'],
    ['1', '#0000aa', 'Dark Blue'],
    ['2', '#00aa00', 'Dark Green'],
    ['3', '#00aaaa', 'Dark Aqua'],
    ['4', '#aa0000', 'Dark Red'],
    ['5', '#aa00aa', 'Dark Purple'],
    ['6', '#ffaa00', 'Gold'],
    ['7', '#aaaaaa', 'Gray'],
    ['8', '#555555', 'Dark Gray'],
    ['9', '#5555ff', 'Blue'],
    ['a', '#55ff55', 'Green'],
    ['b', '#55ffff', 'Aqua'],
    ['c', '#ff5555', 'Red'],
    ['d', '#ff55ff', 'Light Purple'],
    ['e', '#ffff55', 'Yellow'],
    ['f', '#ffffff', 'White'],
  ];
  const HEX_TO_MC_CODE = Object.fromEntries(MC_COLOR_META.map(([code, hex]) => [hex.toLowerCase(), code]));
  const DEFAULT_MOTD_STYLE = { color: '#aaaaaa', bold: false, italic: false, under: false, strike: false, obf: false };

  function parseMotdLineToChars(rawLine) {
    const line = String(rawLine || '');
    const chars = [];
    let cur = { ...DEFAULT_MOTD_STYLE };
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if ((ch === '§' || ch === '&') && i + 1 < line.length) {
        const code = line[i + 1].toLowerCase();
        if (ch === '&' && code === '#' && /^[0-9a-f]{6}$/i.test(line.slice(i + 2, i + 8))) {
          cur = { ...DEFAULT_MOTD_STYLE, color: `#${line.slice(i + 2, i + 8).toLowerCase()}` };
          i += 7;
          continue;
        }
        if (ch === '§' && code === 'x' && i + 13 < line.length) {
          const hm = line.slice(i + 2, i + 14).match(/^§([0-9a-f])§([0-9a-f])§([0-9a-f])§([0-9a-f])§([0-9a-f])§([0-9a-f])$/i);
          if (hm) {
            cur = { ...DEFAULT_MOTD_STYLE, color: `#${hm.slice(1).join('').toLowerCase()}` };
            i += 13;
            continue;
          }
        }
        if (MC_COLORS[code]) {
          cur = { ...DEFAULT_MOTD_STYLE, color: MC_COLORS[code].toLowerCase() };
          i++;
          continue;
        }
        if (code === 'l') { cur = { ...cur, bold: true }; i++; continue; }
        if (code === 'o') { cur = { ...cur, italic: true }; i++; continue; }
        if (code === 'n') { cur = { ...cur, under: true }; i++; continue; }
        if (code === 'm') { cur = { ...cur, strike: true }; i++; continue; }
        if (code === 'k') { cur = { ...cur, obf: true }; i++; continue; }
        if (code === 'r') { cur = { ...DEFAULT_MOTD_STYLE }; i++; continue; }
      }
      chars.push({ ch, ...cur });
    }
    return chars;
  }

  function serializeCharsToMotdLine(chars) {
    if (!chars.length) return '';
    let out = '';
    let prev = { ...DEFAULT_MOTD_STYLE };
    let hasEmittedStyle = false;
    const emitColor = (hex) => {
      const h = String(hex || '#aaaaaa').toLowerCase();
      if (HEX_TO_MC_CODE[h]) out += `§${HEX_TO_MC_CODE[h]}`;
      else out += `&${h}`;
    };
    for (const c of chars) {
      const isPlainSpace = c.ch === ' ' && !c.under && !c.strike;
      if (isPlainSpace) {
        out += ' ';
        continue;
      }
      const color = String(c.color || '#aaaaaa').toLowerCase();
      const turnedOffFmt = (prev.bold && !c.bold) || (prev.italic && !c.italic) || (prev.under && !c.under) || (prev.strike && !c.strike) || (prev.obf && !c.obf);
      const colorChanged = color !== prev.color;
      if (colorChanged || turnedOffFmt || (!hasEmittedStyle && color !== DEFAULT_MOTD_STYLE.color)) {
        if (color === DEFAULT_MOTD_STYLE.color && !c.bold && !c.italic && !c.under && !c.strike && !c.obf) {
          out += '§r';
        } else {
          emitColor(color);
        }
        prev = { color, bold: false, italic: false, under: false, strike: false, obf: false };
        hasEmittedStyle = true;
      }
      if (c.bold && !prev.bold) { out += '§l'; prev.bold = true; hasEmittedStyle = true; }
      if (c.italic && !prev.italic) { out += '§o'; prev.italic = true; hasEmittedStyle = true; }
      if (c.under && !prev.under) { out += '§n'; prev.under = true; hasEmittedStyle = true; }
      if (c.strike && !prev.strike) { out += '§m'; prev.strike = true; hasEmittedStyle = true; }
      if (c.obf && !prev.obf) { out += '§k'; prev.obf = true; hasEmittedStyle = true; }
      out += c.ch;
    }
    return out;
  }

  function renderRichMotdLine(targetEl, chars) {
    targetEl.replaceChildren();
    if (!chars.length) return;
    let runStyle = null;
    let buf = '';
    const sameStyle = (a, b) => a && b
      && a.color === b.color && a.bold === b.bold && a.italic === b.italic
      && a.under === b.under && a.strike === b.strike && a.obf === b.obf;
    const flush = () => {
      if (!buf || !runStyle) return;
      const styles = [`color:${runStyle.color || '#aaaaaa'}`];
      if (runStyle.bold) styles.push('font-weight:700');
      if (runStyle.italic) styles.push('font-style:italic');
      const dec = [];
      if (runStyle.under) dec.push('underline');
      if (runStyle.strike) dec.push('line-through');
      if (dec.length) styles.push(`text-decoration:${dec.join(' ')}`);
      targetEl.append(el('span', { class: runStyle.obf ? 'mc-obf' : undefined, style: styles.join(';') }, buf));
      buf = '';
    };
    for (const c of chars) {
      if (!sameStyle(runStyle, c)) {
        flush();
        runStyle = c;
      }
      buf += c.ch;
    }
    flush();
  }

  function getSelectionInEditable(rootEl) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    if (!rootEl.contains(range.startContainer) || !rootEl.contains(range.endContainer)) return null;
    const countTo = (node, offset) => {
      const pre = document.createRange();
      pre.selectNodeContents(rootEl);
      pre.setEnd(node, offset);
      return pre.toString().length;
    };
    const a = countTo(range.startContainer, range.startOffset);
    const b = countTo(range.endContainer, range.endOffset);
    return { start: Math.min(a, b), end: Math.max(a, b) };
  }

  function setSelectionInEditable(rootEl, start, end = start) {
    const total = rootEl.textContent.length;
    const s = Math.max(0, Math.min(total, start));
    const e = Math.max(s, Math.min(total, end));
    const findPos = (idx) => {
      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
      let pos = 0;
      let node;
      let lastText = null;
      while ((node = walker.nextNode())) {
        const len = node.nodeValue.length;
        if (idx <= pos + len) return [node, idx - pos];
        pos += len;
        lastText = node;
      }
      if (lastText) return [lastText, lastText.nodeValue.length];
      return [rootEl, 0];
    };
    const range = document.createRange();
    const [sn, so] = findPos(s);
    const [en, eo] = findPos(e);
    range.setStart(sn, so);
    range.setEnd(en, eo);
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }

  function openMotdEditor(initialRaw, onSave, opts = {}) {
    const rawNormalized = String(initialRaw || '').replace(/\\n/g, '\n');
    const initParts = rawNormalized.split('\n');
    const MAX_VISIBLE = 72;
    const lines = [
      parseMotdLineToChars(initParts[0] || '').slice(0, MAX_VISIBLE),
      parseMotdLineToChars(initParts.slice(1).join(' ') || '').slice(0, MAX_VISIBLE),
    ];
    let brush = { ...(lines[0][lines[0].length - 1] || DEFAULT_MOTD_STYLE) };
    delete brush.ch;
    let activeLine = 0;
    let lastSel = { line: 0, start: lines[0].length, end: lines[0].length };
    let isComposing = false;
    const undoStack = [];
    let lastTypingPushAt = 0;

    const snapshot = () => ({
      lines: [lines[0].map((c) => ({ ...c })), lines[1].map((c) => ({ ...c }))],
      activeLine,
      lastSel: { ...lastSel },
    });
    const pushUndo = (coalesceTyping = false) => {
      const now = Date.now();
      if (coalesceTyping && now - lastTypingPushAt < 700 && undoStack.length) return;
      lastTypingPushAt = coalesceTyping ? now : 0;
      undoStack.push(snapshot());
      if (undoStack.length > 40) undoStack.shift();
      syncUndoBtn();
    };
    const getCombined = () => {
      const s1 = serializeCharsToMotdLine(lines[0]);
      const s2 = serializeCharsToMotdLine(lines[1]);
      return s2.length ? `${s1}\n${s2}` : s1;
    };

    const lineEls = [
      el('div', {
        class: 'motd-rich-line',
        contenteditable: 'true',
        role: 'textbox',
        'aria-label': 'MOTD Line 1',
        spellcheck: 'false',
        dataset: { line: '0', placeholder: 'Type line 1 (e.g. My Survival Server)' },
      }),
      el('div', {
        class: 'motd-rich-line',
        contenteditable: 'true',
        role: 'textbox',
        'aria-label': 'MOTD Line 2',
        spellcheck: 'false',
        dataset: { line: '1', placeholder: 'Type line 2 (optional)' },
      }),
    ];

    const rawBadge = el('code', { class: 'motd-raw-preview' });
    const rawLenBadge = el('span', { class: 'motd-char-count' });
    const selectionHint = el('span', { class: 'motd-sel-hint' }, 'Select text to style');
    const customColorInp = el('input', {
      type: 'color',
      value: brush.color || '#55ff55',
      class: 'motd-custom-color-inp',
      title: 'Custom hex color',
      'aria-label': 'Custom hex color',
    });
    const customSwatchDot = el('span', { class: 'motd-custom-dot', style: `background:${brush.color || '#55ff55'}` });
    const customHexLabel = el('span', { class: 'motd-custom-hex' }, (brush.color || '#55ff55').toUpperCase());

    const gradStart = el('input', { type: 'color', value: '#34d399', class: 'motd-hex-picker', title: 'Gradient start color', 'aria-label': 'Gradient start color' });
    const gradEnd = el('input', { type: 'color', value: '#38bdf8', class: 'motd-hex-picker', title: 'Gradient end color', 'aria-label': 'Gradient end color' });
    const gradBar = el('div', { class: 'motd-grad-bar' });
    const syncGradBar = () => {
      gradBar.style.background = `linear-gradient(90deg, ${gradStart.value}, ${gradEnd.value})`;
    };
    gradStart.addEventListener('input', syncGradBar);
    gradEnd.addEventListener('input', syncGradBar);
    syncGradBar();

    const swatchBtns = new Map();
    const fmtBtns = {};
    let undoBtn = null;
    const syncUndoBtn = () => { if (undoBtn) undoBtn.disabled = undoStack.length === 0; };

    const getEffectiveStyle = () => {
      const sel = getSelectionInEditable(lineEls[activeLine]) || (lastSel.line === activeLine ? lastSel : null);
      if (sel && sel.end > sel.start && lines[activeLine][sel.start]) {
        return { ...lines[activeLine][sel.start] };
      }
      if (sel && sel.start > 0 && lines[activeLine][sel.start - 1]) {
        return { ...brush };
      }
      return { ...brush };
    };

    const syncToolbarState = () => {
      const liveSel = getSelectionInEditable(lineEls[activeLine]);
      const sel = liveSel || (lastSel.line === activeLine ? lastSel : null);
      if (sel && sel.end > sel.start) {
        selectionHint.textContent = `${sel.end - sel.start} selected · Line ${activeLine + 1}`;
        selectionHint.classList.add('has-sel');
      } else {
        selectionHint.textContent = `Typing on Line ${activeLine + 1} · drag to select`;
        selectionHint.classList.remove('has-sel');
      }
      const st = getEffectiveStyle();
      const curHex = String(st.color || '#aaaaaa').toLowerCase();
      for (const [hex, b] of swatchBtns.entries()) {
        b.classList.toggle('active', hex === curHex);
      }
      customSwatchDot.style.background = curHex;
      customHexLabel.textContent = curHex.toUpperCase();
      if (/^#[0-9a-f]{6}$/i.test(curHex)) customColorInp.value = curHex;
      for (const key of ['bold', 'italic', 'under', 'strike', 'obf']) {
        if (fmtBtns[key]) fmtBtns[key].classList.toggle('active', Boolean(st[key]));
      }
      lineEls.forEach((le, i) => le.classList.toggle('is-active', i === activeLine));
    };

    const updateRawOutput = () => {
      const combined = getCombined();
      const rawStr = combined.replace(/\n/g, '\\n');
      rawBadge.textContent = rawStr || '(empty)';
      const len = combined.length;
      rawLenBadge.textContent = `${len} / 300`;
      rawLenBadge.classList.toggle('is-near', len >= 260);
    };

    const renderBothLines = () => {
      renderRichMotdLine(lineEls[0], lines[0]);
      renderRichMotdLine(lineEls[1], lines[1]);
      updateRawOutput();
      syncToolbarState();
    };

    const captureSelection = (idx) => {
      const sel = getSelectionInEditable(lineEls[idx]);
      if (!sel) return;
      activeLine = idx;
      lastSel = { line: idx, start: sel.start, end: sel.end };
      if (sel.start === sel.end && sel.start > 0 && lines[idx][sel.start - 1]) {
        const c = lines[idx][sel.start - 1];
        brush = { color: c.color, bold: c.bold, italic: c.italic, under: c.under, strike: c.strike, obf: c.obf };
      }
      syncToolbarState();
    };

    const applyRangeStyle = (fn) => {
      const liveSel = getSelectionInEditable(lineEls[activeLine]);
      const sel = liveSel || lastSel;
      const idx = sel ? sel.line : activeLine;
      const arr = lines[idx];
      if (sel && sel.end > sel.start && sel.start < arr.length) {
        const s = Math.max(0, sel.start);
        const e = Math.min(arr.length, sel.end);
        pushUndo(false);
        fn(arr.slice(s, e), s, e, arr);
        renderRichMotdLine(lineEls[idx], arr);
        lineEls[idx].focus();
        setSelectionInEditable(lineEls[idx], s, e);
        lastSel = { line: idx, start: s, end: e };
        activeLine = idx;
        updateRawOutput();
        syncToolbarState();
        return true;
      }
      return false;
    };

    const setColor = (hex) => {
      const cleanHex = String(hex || '#aaaaaa').toLowerCase();
      brush = { ...brush, color: cleanHex };
      const applied = applyRangeStyle((slice) => {
        for (const c of slice) c.color = cleanHex;
      });
      if (!applied) {
        syncToolbarState();
        lineEls[activeLine].focus();
      }
    };

    const toggleFmt = (key) => {
      const applied = applyRangeStyle((slice) => {
        const allOn = slice.every((c) => Boolean(c[key]));
        const nextVal = !allOn;
        for (const c of slice) c[key] = nextVal;
        brush = { ...brush, [key]: nextVal };
      });
      if (!applied) {
        brush = { ...brush, [key]: !brush[key] };
        syncToolbarState();
        lineEls[activeLine].focus();
      }
    };

    const applyGradientToSelection = () => {
      const liveSel = getSelectionInEditable(lineEls[activeLine]);
      const sel = liveSel || lastSel;
      const idx = sel ? sel.line : activeLine;
      const arr = lines[idx];
      if (!arr.length) return;
      const hasRange = sel && sel.end > sel.start && sel.start < arr.length;
      const s = hasRange ? Math.max(0, sel.start) : 0;
      const e = hasRange ? Math.min(arr.length, sel.end) : arr.length;
      const nonSpace = [];
      for (let i = s; i < e; i++) if (arr[i].ch !== ' ') nonSpace.push(i);
      if (!nonSpace.length) return;
      pushUndo(false);
      const h2r = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
      const r2h = (r, g, b) => '#' + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
      const [r1, g1, b1] = h2r(gradStart.value);
      const [r2, g2, b2] = h2r(gradEnd.value);
      nonSpace.forEach((charIdx, k) => {
        const t = nonSpace.length > 1 ? k / (nonSpace.length - 1) : 0;
        arr[charIdx].color = r2h(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
      });
      renderRichMotdLine(lineEls[idx], arr);
      lineEls[idx].focus();
      setSelectionInEditable(lineEls[idx], s, e);
      lastSel = { line: idx, start: s, end: e };
      activeLine = idx;
      updateRawOutput();
      syncToolbarState();
    };

    const clearFormatting = () => {
      const applied = applyRangeStyle((slice) => {
        for (const c of slice) Object.assign(c, DEFAULT_MOTD_STYLE);
        brush = { ...DEFAULT_MOTD_STYLE };
      });
      if (!applied) {
        const arr = lines[activeLine];
        if (!arr.length) return;
        pushUndo(false);
        for (const c of arr) Object.assign(c, DEFAULT_MOTD_STYLE);
        brush = { ...DEFAULT_MOTD_STYLE };
        renderRichMotdLine(lineEls[activeLine], arr);
        updateRawOutput();
        syncToolbarState();
      }
    };

    const centerActiveLine = () => {
      const arr = lines[activeLine];
      if (!arr.length) return;
      pushUndo(false);
      // Strip existing leading spaces
      while (arr.length && arr[0].ch === ' ') arr.shift();
      const charPx = (ch, bold) => {
        const narrow = 'il!.,:;|\'[]() ';
        const med = 'fktI{}*';
        const w = ch === ' ' ? 4 : narrow.includes(ch) ? 2 : med.includes(ch) ? 4 : 6;
        return w + (bold ? 1 : 0);
      };
      const textPx = arr.reduce((sum, c) => sum + charPx(c.ch, c.bold), 0);
      const targetPx = 270;
      const padSpaces = Math.max(0, Math.min(20, Math.floor((targetPx - textPx) / 2 / 4)));
      const lead = Array.from({ length: padSpaces }, () => ({ ch: ' ', ...DEFAULT_MOTD_STYLE }));
      lines[activeLine] = [...lead, ...arr].slice(0, MAX_VISIBLE);
      renderRichMotdLine(lineEls[activeLine], lines[activeLine]);
      updateRawOutput();
      syncToolbarState();
    };

    const doUndo = () => {
      const prev = undoStack.pop();
      if (!prev) return;
      lines[0] = prev.lines[0];
      lines[1] = prev.lines[1];
      activeLine = prev.activeLine;
      lastSel = prev.lastSel;
      renderBothLines();
      lineEls[activeLine].focus();
      setSelectionInEditable(lineEls[activeLine], lastSel.start, lastSel.end);
      syncUndoBtn();
    };

    const syncLineFromDom = (idx) => {
      const elNode = lineEls[idx];
      const sel = getSelectionInEditable(elNode);
      const rawText = (elNode.textContent || '').replace(/\r|\n/g, '');
      const capped = rawText.slice(0, MAX_VISIBLE);
      const oldChars = lines[idx];
      const oldText = oldChars.map((c) => c.ch).join('');
      if (capped === oldText && rawText.length === capped.length) {
        if (sel) lastSel = { line: idx, start: sel.start, end: sel.end };
        return;
      }
      pushUndo(true);
      let prefix = 0;
      while (prefix < oldText.length && prefix < capped.length && oldText[prefix] === capped[prefix]) prefix++;
      let suffix = 0;
      while (
        suffix < oldText.length - prefix &&
        suffix < capped.length - prefix &&
        oldText[oldText.length - 1 - suffix] === capped[capped.length - 1 - suffix]
      ) {
        suffix++;
      }
      const inserted = capped.slice(prefix, capped.length - suffix);
      const newChars = [
        ...oldChars.slice(0, prefix),
        ...Array.from(inserted, (ch) => ({ ch, ...brush })),
        ...oldChars.slice(oldChars.length - suffix),
      ];
      lines[idx] = newChars;
      renderRichMotdLine(elNode, newChars);
      const caret = Math.min(capped.length, sel ? sel.end : prefix + inserted.length);
      setSelectionInEditable(elNode, caret, caret);
      lastSel = { line: idx, start: caret, end: caret };
      updateRawOutput();
      syncToolbarState();
    };

    lineEls.forEach((le, idx) => {
      le.addEventListener('focus', () => {
        activeLine = idx;
        syncToolbarState();
      });
      le.addEventListener('pointerup', () => captureSelection(idx));
      le.addEventListener('keyup', () => captureSelection(idx));
      le.addEventListener('compositionstart', () => { isComposing = true; });
      le.addEventListener('compositionend', () => { isComposing = false; syncLineFromDom(idx); });
      le.addEventListener('input', () => { if (!isComposing) syncLineFromDom(idx); });
      le.addEventListener('paste', (e) => {
        e.preventDefault();
        const paste = (e.clipboardData && e.clipboardData.getData('text/plain') || '').replace(/[\r\n]+/g, ' ');
        if (!paste) return;
        const sel = getSelectionInEditable(le) || { start: lines[idx].length, end: lines[idx].length };
        pushUndo(false);
        const room = MAX_VISIBLE - (lines[idx].length - (sel.end - sel.start));
        const parsed = parseMotdLineToChars(paste).slice(0, Math.max(0, room));
        const plainPaste = !/[§&][0-9a-fk-or#]/i.test(paste);
        const toInsert = plainPaste ? parsed.map((c) => ({ ...c, ...brush })) : parsed;
        lines[idx] = [...lines[idx].slice(0, sel.start), ...toInsert, ...lines[idx].slice(sel.end)];
        renderRichMotdLine(le, lines[idx]);
        const nextPos = sel.start + toInsert.length;
        setSelectionInEditable(le, nextPos, nextPos);
        lastSel = { line: idx, start: nextPos, end: nextPos };
        updateRawOutput();
        syncToolbarState();
      });
      le.addEventListener('keydown', (e) => {
        const mod = e.ctrlKey || e.metaKey;
        if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); toggleFmt('bold'); return; }
        if (mod && e.key.toLowerCase() === 'i') { e.preventDefault(); toggleFmt('italic'); return; }
        if (mod && e.key.toLowerCase() === 'u') { e.preventDefault(); toggleFmt('under'); return; }
        if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); return; }
        if (e.key === 'Enter') {
          e.preventDefault();
          if (idx === 0) {
            activeLine = 1;
            lineEls[1].focus();
            setSelectionInEditable(lineEls[1], lines[1].length);
          }
          return;
        }
        if (e.key === 'Backspace' && idx === 1) {
          const sel = getSelectionInEditable(le);
          if (sel && sel.start === 0 && sel.end === 0) {
            e.preventDefault();
            activeLine = 0;
            lineEls[0].focus();
            setSelectionInEditable(lineEls[0], lines[0].length);
          }
        }
      });
    });

    // Keep toolbar selection badge live during keyboard/mouse selection inside the preview
    const keepDown = (e) => e.preventDefault();

    // Formatting toolbar (Word/Notion-style segmented buttons)
    const makeFmtBtn = (key, inner, title) => {
      const b = el('button', {
        class: 'motd-fmt-btn',
        type: 'button',
        title,
        'aria-label': title,
        onMouseDown: keepDown,
        onClick: () => toggleFmt(key),
      }, inner);
      fmtBtns[key] = b;
      return b;
    };

    undoBtn = el('button', {
      class: 'motd-action-chip',
      type: 'button',
      title: 'Undo (Ctrl+Z)',
      disabled: true,
      onMouseDown: keepDown,
      onClick: doUndo,
    }, '↶ Undo');

    const toolbarTop = el('div', { class: 'motd-toolbar-top' },
      el('div', { class: 'motd-fmt-group', role: 'group', 'aria-label': 'Text formatting' },
        makeFmtBtn('bold', el('strong', {}, 'B'), 'Bold (Ctrl+B)'),
        makeFmtBtn('italic', el('em', {}, 'I'), 'Italic (Ctrl+I)'),
        makeFmtBtn('under', el('span', { style: 'text-decoration:underline' }, 'U'), 'Underline (Ctrl+U)'),
        makeFmtBtn('strike', el('span', { style: 'text-decoration:line-through' }, 'S'), 'Strikethrough'),
        makeFmtBtn('obf', el('span', { class: 'mono', style: 'font-size:0.74rem' }, '§k'), 'Obfuscated / scrambled')
      ),
      el('div', { class: 'motd-toolbar-actions' },
        el('button', { class: 'motd-action-chip', type: 'button', title: 'Center active line', onMouseDown: keepDown, onClick: centerActiveLine }, '↔ Center'),
        el('button', { class: 'motd-action-chip', type: 'button', title: 'Clear formatting on selection or line', onMouseDown: keepDown, onClick: clearFormatting }, 'Clear format'),
        undoBtn
      ),
      selectionHint
    );

    // Palette row: 16 authentic Minecraft swatches + sleek custom hex picker
    const swatches = el('div', { class: 'motd-swatches-v2', role: 'group', 'aria-label': 'Minecraft colors' });
    for (const [code, hex, name] of MC_COLOR_META) {
      const b = el('button', {
        class: 'motd-swatch-v2',
        type: 'button',
        title: `${name} (§${code})`,
        'aria-label': `${name} color`,
        style: `background:${hex}`,
        onMouseDown: keepDown,
        onClick: () => setColor(hex),
      });
      swatchBtns.set(hex.toLowerCase(), b);
      swatches.append(b);
    }

    customColorInp.addEventListener('input', () => setColor(customColorInp.value));
    const customPickerPill = el('label', { class: 'motd-custom-pill', title: 'Pick any custom hex color (requires Paper/plugin)' },
      customColorInp,
      customSwatchDot,
      customHexLabel
    );

    // Gradient Studio
    const gradPresets = [
      ['#34d399', '#38bdf8', 'Emerald → Sky'],
      ['#fbbf24', '#fb7185', 'Sunset'],
      ['#a78bfa', '#ec4899', 'Amethyst'],
      ['#f97316', '#facc15', 'Solar'],
      ['#60a5fa', '#c084fc', 'Aurora'],
    ];
    const gradStudio = el('div', { class: 'motd-grad-studio' },
      el('div', { class: 'motd-grad-controls' },
        el('span', { class: 'motd-section-label' }, 'Gradient'),
        el('div', { class: 'motd-grad-pickers' },
          gradStart,
          gradBar,
          gradEnd
        ),
        el('div', { class: 'motd-grad-chips' },
          ...gradPresets.map(([c1, c2, lbl]) => el('button', {
            class: 'motd-grad-chip',
            type: 'button',
            title: lbl,
            'aria-label': `${lbl} gradient`,
            style: `background:linear-gradient(90deg, ${c1}, ${c2})`,
            onMouseDown: keepDown,
            onClick: () => {
              gradStart.value = c1;
              gradEnd.value = c2;
              syncGradBar();
              applyGradientToSelection();
            },
          }))
        ),
        btn('Apply Gradient', 'btn btn-secondary btn-sm motd-grad-apply', {
          onMouseDown: keepDown,
          onClick: applyGradientToSelection,
        })
      )
    );

    // Visual server-list style presets
    const presets = [
      { label: 'Skyblock', l1: '§b§lMinecraft Skyblock', l2: '§7Custom islands · §aPlay now!' },
      { label: 'Survival SMP', l1: '§a§lSurvival SMP §7— §fSeason 1', l2: '§7Explore, build & trade with friends' },
      { label: 'Clean Minimal', l1: '§f§lObsidian Realm', l2: '§8[§aOnline§8] §7Vanilla+ · Whitelisted' },
      { label: 'Cozy Modded', l1: '§6§l✦ §eCozy Modded §6§l✦', l2: '§bFabric §7· §fQuests & exploration' },
      { label: 'Maintenance', l1: '§e§lScheduled Maintenance', l2: '§7Updating mods — back online soon!' },
    ];
    const presetRow = el('div', { class: 'motd-presets-grid' },
      ...presets.map((p) => el('button', {
        class: 'motd-preset-card',
        type: 'button',
        onMouseDown: keepDown,
        onClick: () => {
          pushUndo(false);
          lines[0] = parseMotdLineToChars(p.l1).slice(0, MAX_VISIBLE);
          lines[1] = parseMotdLineToChars(p.l2).slice(0, MAX_VISIBLE);
          lastSel = { line: 0, start: lines[0].length, end: lines[0].length };
          renderBothLines();
        },
      },
        el('div', { class: 'motd-preset-preview' }, renderMcMotd(`${p.l1}\n${p.l2}`)),
        el('span', { class: 'motd-preset-name' }, p.label)
      ))
    );

    // Authentic Minecraft Java Edition Multiplayer Server List Hero Canvas
    const rec = activeServerRecord();
    const displayName = (rec && (rec.displayName || rec.defaultName)) || state.activeServerId || 'Minecraft Server';
    const srv = state.status && state.status.server;
    const isOnline = Boolean(srv && srv.state === 'running');
    const mockIconWrap = el('span', { class: 'mc-srv-icon motd-client-icon' });
    const loadMockIcon = () => {
      const img = el('img', { src: scopePath(`/api/assets/server-icon?v=${state.serverIconVersion || Date.now()}`), alt: '', draggable: 'false' });
      img.addEventListener('error', () => { mockIconWrap.innerHTML = DEFAULT_GRASS_ICON_SVG; }, { once: true });
      mockIconWrap.replaceChildren(img);
    };
    loadMockIcon();

    const changeIconBtn = btn('Change Icon', 'btn btn-secondary btn-sm', {
      icon: 'upload',
      onClick: () => openServerIconEditor({ onUpdated: loadMockIcon }),
    });
    const mockIconBtn = el('button', {
      class: 'ov-mc-icon-btn',
      type: 'button',
      title: 'Change server icon (64×64)',
      'aria-label': 'Change server icon',
      onClick: () => openServerIconEditor({ onUpdated: loadMockIcon }),
    }, mockIconWrap, el('span', { class: 'ov-mc-icon-hint', 'aria-hidden': 'true' }, 'Icon'));

    const mockPing = renderMcPingBars(
      rec && rec.mc && rec.mc.online ? rec.mc : (isOnline ? { online: true } : null),
      isOnline
    );

    const clientPreviewFrame = el('div', { class: 'motd-client-frame motd-client-editable' },
      el('div', { class: 'motd-client-bar' },
        el('div', { class: 'motd-client-bar-left' },
          el('span', { class: 'motd-live-dot', 'aria-hidden': 'true' }),
          el('span', { class: 'motd-client-label' }, 'Click any line below to type · highlight text to style')
        ),
        changeIconBtn
      ),
      el('div', { class: 'motd-client-row' },
        mockIconBtn,
        el('div', { class: 'mc-srv-body motd-client-body' },
          el('div', { class: 'mc-srv-head' },
            el('span', { class: 'motd-client-name' }, displayName),
            el('span', { class: 'mc-srv-right' },
              el('span', { class: 'mc-srv-players' }, `${(state.players || []).length}/${state.maxPlayers || 20}`),
              mockPing
            )
          ),
          el('div', { class: 'motd-rich-surface' }, lineEls[0], lineEls[1])
        )
      )
    );

    const rawDetails = el('details', { class: 'motd-raw-details' },
      el('summary', {},
        el('span', {}, 'Advanced · Raw Minecraft code'),
        rawLenBadge
      ),
      el('div', { class: 'motd-raw-details-body' },
        el('div', { class: 'motd-raw-wrap' },
          rawBadge,
          el('button', {
            class: 'icon-btn ov-copy-btn',
            type: 'button',
            style: 'margin-left:auto;flex:0 0 auto',
            title: 'Copy raw MOTD string',
            'aria-label': 'Copy raw MOTD string',
            html: iconHtml('copy'),
            onClick: () => copyText(getCombined().replace(/\n/g, '\\n')),
          })
        ),
        el('p', { class: 'inline-hint', style: 'margin:6px 0 0' }, 'Classic §0–§f colors work on every Minecraft server. Custom hex & gradients require Paper or a MOTD plugin.')
      )
    );

    const body = el('div', { class: 'motd-studio' },
      clientPreviewFrame,
      el('div', { class: 'motd-toolbar-card' },
        toolbarTop,
        el('div', { class: 'motd-palette-row' }, swatches, customPickerPill),
        gradStudio
      ),
      el('div', { class: 'motd-presets-section' },
        el('span', { class: 'motd-section-label' }, 'Quick styles'),
        presetRow
      ),
      rawDetails
    );
    renderBothLines();

    openModal({
      title: 'MOTD & Server Icon Editor',
      subtitle: opts.subtitle || 'Select text directly inside the preview to color, bold, or apply gradients',
      wide: true,
      body,
      actions: [
        { label: 'Cancel', class: 'btn btn-ghost' },
        {
          label: opts.saveLabel || 'Apply MOTD',
          class: 'btn btn-primary',
          icon: 'check',
          onClick: async () => {
            const val = getCombined();
            if (val.length > 300) {
              throw new Error('MOTD exceeds the 300-character server.properties limit — shorten text or use fewer hex gradient characters.');
            }
            if (typeof onSave === 'function') await onSave(val);
            updateFloatingSaveBar();
          },
        },
      ],
    });
    setTimeout(() => {
      if (lineEls[0].isConnected) {
        lineEls[0].focus();
        setSelectionInEditable(lineEls[0], lines[0].length);
      }
    }, 40);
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
    // Always prepend sleek Wake-on-Connect Sleep Proxy card when viewing all / network
    if (!filter && (cat === 'all' || cat === 'network')) {
      const sleepBox = el('div', { class: 'cfg-item cfg-item-wide sleep-cfg-card' },
        el('div', { class: 'cfg-item-head' },
          el('div', { class: 'cfg-label-wrap' },
            el('span', { class: 'cfg-label' }, 'Wake-on-Connect & Idle Auto-Stop'),
            el('span', { class: 'badge badge-info cfg-mini-badge', id: 'sleep-status-badge' }, 'Loading…')
          ),
          btn('Save sleep rules', 'btn btn-secondary btn-sm', { id: 'sleep-save-btn', onClick: async () => {
            const enabled = Boolean($('#sleep-enabled-cb')?.checked);
            const idleStopMinutes = Number($('#sleep-idle-min')?.value) || 0;
            const whitelistOnly = Boolean($('#sleep-wl-cb')?.checked);
            const motd = String($('#sleep-motd-in')?.value || '');
            const res = await api('PUT', '/api/sleep', { enabled, idleStopMinutes, whitelistOnly, motd });
            const b = $('#sleep-status-badge');
            if (b) b.textContent = res.active ? 'Listening' : (res.enabled ? 'Armed' : 'Off');
            toast('Wake-on-Connect settings saved', 'success');
          } })
        ),
        el('div', { class: 'sleep-cfg-row' },
          el('label', { class: 'check-inline' }, el('input', { type: 'checkbox', id: 'sleep-enabled-cb' }), el('span', {}, 'Listen while stopped & auto-wake on join')),
          el('label', { class: 'check-inline' }, el('input', { type: 'checkbox', id: 'sleep-wl-cb' }), el('span', {}, 'Whitelist/OP only wake')),
          el('label', { class: 'sleep-idle-field' }, el('span', {}, 'Auto-stop if empty (min, 0=off)'), el('input', { class: 'input input-sm', id: 'sleep-idle-min', type: 'number', min: '0', max: '1440', value: '0', style: 'width:76px' }))
        ),
        el('label', { class: 'field', style: 'margin-top:8px' },
          el('span', { style: 'font-size:0.74rem;color:var(--text-2)' }, 'Custom sleeping MOTD (uses server-icon.png automatically, supports § color codes)'),
          el('textarea', { class: 'input input-sm', id: 'sleep-motd-in', rows: '2', maxlength: '240', placeholder: '§e💤 Server is sleeping\n§7Join to wake it up!', style: 'resize:vertical;font-family:var(--mono);font-size:0.76rem' })
        )
      );
      grid.append(sleepBox);
      api('GET', '/api/sleep').then((s) => {
        if (!sleepBox.isConnected) return;
        const cb = $('#sleep-enabled-cb'); if (cb) cb.checked = Boolean(s.enabled);
        const wl = $('#sleep-wl-cb'); if (wl) wl.checked = Boolean(s.whitelistOnly);
        const mi = $('#sleep-idle-min'); if (mi) mi.value = String(s.idleStopMinutes || 0);
        const mo = $('#sleep-motd-in'); if (mo && s.motd) mo.value = s.motd;
        const b = $('#sleep-status-badge'); if (b) b.textContent = s.active ? 'Listening' : (s.enabled ? 'Armed' : 'Off');
      }).catch(() => {});
    }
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
      if (raw && raw.value === (state.config.raw || '')) raw.value = state.config.raw || '';
    }
    updateFloatingSaveBar();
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
        'white-list': nextProps['white-list'],
        motd: nextProps.motd != null ? String(nextProps.motd) : '',
      };
      state.maxPlayers = state.settingsSummary.maxPlayers;
      renderConfig();
      updateCfgRestartNote();
      renderHero();
      renderOverviewPlayers();
      toast(res.restartRequired ? 'Settings saved. Restart the server to apply them.' : 'Settings saved.', 'success', 5000);
      updateFloatingSaveBar();
      return true;
    } catch (err) {
      reportError(err, 'Could not save settings');
      return false;
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Players
  // ---------------------------------------------------------------------------
  async function loadPlayers() {
    const swSeq = state.switchSeq;
    try {
      state.lastPlayersLoadAt = Date.now();
      const data = await api('GET', '/api/players');
      if (swSeq !== state.switchSeq) return;
      state.playersData = data;
      if (Array.isArray(data.online)) state.players = data.online;
      if (Number(data.maxPlayers)) state.maxPlayers = Number(data.maxPlayers);
      if (typeof data.whitelistEnabled === 'boolean') {
        if (!state.settingsSummary) state.settingsSummary = {};
        state.settingsSummary['white-list'] = data.whitelistEnabled ? 'true' : 'false';
      }
      renderOverviewPlayers();
      renderHero();
      renderPlayersView();
    } catch (err) {
      if (swSeq === state.switchSeq && err.status !== 401) console.warn('[panel] players refresh failed:', err.message);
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
    const dirPlayers = (state.playersData && Array.isArray(state.playersData.players)) ? state.playersData.players : [];
    const byName = new Map();
    for (const p of dirPlayers) {
      if (p && p.name) byName.set(String(p.name).toLowerCase(), p);
    }
    for (const entry of list) {
      const name = String(entry.name || '');
      const known = byName.get(name.toLowerCase());
      const skinObj = { name, uuid: entry.uuid || (known && known.uuid) || null };
      const main = el('div', { class: 'player-row-main' },
        playerSkin(skinObj, 'sm'),
        el('span', { class: 'player-name', title: entry.reason ? `Reason: ${entry.reason}` : name }, name)
      );
      const actions = el('div', { class: 'player-row-actions' }, ...actionsBuilder(entry));
      box.append(el('div', { class: 'player-row' }, main, actions));
    }
  }

  function renderPlayersView() {
    const alive = isAlive();
    const pdata = state.playersData || { online: [], whitelist: [], ops: [], banned: [], players: [] };
    renderPlayerDirectory(pdata);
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
    // Highlight current whitelist switch state from server settings
    const wlOn = Boolean(state.settingsSummary && String(state.settingsSummary['white-list']).toLowerCase() === 'true');
    const wlBtnOn = $('#wl-btn-on');
    const wlBtnOff = $('#wl-btn-off');
    if (wlBtnOn) { wlBtnOn.classList.toggle('active', wlOn); wlBtnOn.disabled = !alive; }
    if (wlBtnOff) { wlBtnOff.classList.toggle('active', !wlOn); wlBtnOff.disabled = !alive; }
    for (const b of $$('#view-players [data-player-action]')) b.disabled = !alive;
  }

  async function playerAction(action, player) {
    try {
      const body = { action };
      if (player) body.player = player;
      const res = await api('POST', '/api/players/action', body);
      toast(`Sent: /${res && res.command ? res.command : action}`, 'success', 3200);
      setTimeout(() => { loadPlayers().catch(() => {}); }, 900);
      return true;
    } catch (err) {
      reportError(err, 'Player action failed');
      return false;
    }
  }

  function fmtCoord(n) {
    const v = Number(n);
    return Number.isFinite(v) ? String(Math.round(v * 10) / 10) : '—';
  }
  function resolveBiomeTitle(idRaw) {
    const raw = String(idRaw || '');
    const full = raw.includes(':') ? raw : `minecraft:${raw}`;
    const [ns, name] = full.split(':');
    const bm = assetMetaCache && assetMetaCache.biomes && assetMetaCache.biomes[full];
    if (bm && bm.title) return bm.title;
    const langTitle = assetMetaCache && assetMetaCache.lang && assetMetaCache.lang[`biome.${ns}.${name}`];
    return langTitle || prettyMcId(name);
  }
  function resolveStructureTitle(s) {
    if (!s) return 'Structure';
    const raw = String(s.id || s.type || '');
    const full = raw.includes(':') ? raw : `minecraft:${raw}`;
    const [ns, name] = full.split(':');
    const langTitle = assetMetaCache && assetMetaCache.lang && (assetMetaCache.lang[`structure.${ns}.${name}`] || assetMetaCache.lang[`structure.${name}`]);
    return langTitle || s.label || prettyMcId(name);
  }
  function dimLabel(dim) {
    const raw = String(dim || 'minecraft:overworld');
    const [ns, name] = raw.includes(':') ? raw.split(':') : ['minecraft', raw];
    const langTitle = assetMetaCache && assetMetaCache.lang && (assetMetaCache.lang[`dimension.${ns}.${name}`] || assetMetaCache.lang[`biome.${ns}.${name}`]);
    return langTitle || String(name).replace(/_/g, ' ') || 'overworld';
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
    const drawPixelFallback = () => {
      wrap.classList.add('fallback');
      const seedStr = String((p && (p.uuid || p.name)) || 'steve');
      let h = 2166136261;
      for (let i = 0; i < seedStr.length; i++) h = Math.imul(h ^ seedStr.charCodeAt(i), 16777619);
      const hue = Math.abs(h) % 360;
      const skinTones = ['#d8a984', '#c58c63', '#8d5524', '#e0b896', '#6b4226'];
      const skin = skinTones[Math.abs(h >>> 3) % skinTones.length];
      const hair = `hsl(${hue}, 38%, 28%)`;
      const eye = `hsl(${(hue + 140) % 360}, 65%, 42%)`;
      // Crisp 8x8 MC-style procedural head fallback
      wrap.innerHTML = `<svg viewBox="0 0 8 8" style="width:100%;height:100%;image-rendering:pixelated;display:block"><rect width="8" height="8" fill="${skin}"/><rect width="8" height="2" fill="${hair}"/><rect x="0" y="2" width="1" height="2" fill="${hair}"/><rect x="7" y="2" width="1" height="2" fill="${hair}"/><rect x="1" y="4" width="1" height="1" fill="#f8fafc"/><rect x="2" y="4" width="1" height="1" fill="${eye}"/><rect x="5" y="4" width="1" height="1" fill="${eye}"/><rect x="6" y="4" width="1" height="1" fill="#f8fafc"/><rect x="3" y="5" width="2" height="1" fill="#b07a57"/><rect x="2" y="6" width="4" height="1" fill="#7c4a32"/></svg>`;
    };
    if (p && (p.uuid || p.name)) {
      const qs = new URLSearchParams();
      if (p.uuid) qs.set('uuid', p.uuid);
      if (p.name) qs.set('name', p.name);
      const img = el('img', {
        src: scopePath(`/api/assets/player-head?${qs.toString()}`),
        alt: p.name || '',
        loading: 'lazy',
        referrerpolicy: 'no-referrer',
      });
      img.addEventListener('error', () => { img.remove(); drawPixelFallback(); }, { once: true });
      wrap.append(img);
    } else drawPixelFallback();
    return wrap;
  }

  function mcDrumSvg(state) {
    // Crisp 9x9 pixelated Minecraft hunger shank icon (full / half / empty)
    const meat = state === 'empty' ? '#231b16' : '#c97a3a';
    const hi = state === 'empty' ? '#3a2d25' : '#e6a564';
    const shade = state === 'full' ? '#8f4d20' : '#231b16';
    const bone = state === 'empty' ? '#574a42' : '#e5e7eb';
    return `<svg viewBox="0 0 9 9" width="13" height="13" style="image-rendering:pixelated;display:block" aria-hidden="true"><path d="M3 1h3v1h2v3H7v1H5v1H4V6H3V5H2V2h1z" fill="#090708"/><path d="M3 2h3v1h1v2H5v1H4V5H3z" fill="${meat}"/><path d="M3 2h2v1H3z" fill="${hi}"/><path d="M5 4h2v1H5z" fill="${shade}"/><path d="M1 6h2v2H1z" fill="${bone}"/></svg>`;
  }

  function mcHudSpriteEl(spriteKey, fallbackSvg) {
    const wrap = el('span', { class: 'mc-pip-svg' });
    const img = el('img', {
      src: scopePath(`/api/assets/hud?sprite=${encodeURIComponent(spriteKey)}`),
      alt: '',
      loading: 'lazy',
      draggable: 'false',
      class: 'mc-hud-img',
    });
    img.addEventListener('error', () => { img.remove(); wrap.innerHTML = fallbackSvg; }, { once: true });
    wrap.append(img);
    return wrap;
  }

  function renderMcHeartsBar(hp, maxHp = 20) {
    const cur = Math.max(0, Number(hp) || 0);
    const max = Math.max(2, Number(maxHp) || 20);
    const total = Math.min(10, Math.ceil(max / 2));
    const scale = max > 20 ? 20 / max : 1;
    const scaled = cur * scale;
    const row = el('div', { class: 'mc-vital-row hearts', title: `${Math.round(cur * 10) / 10} / ${max} HP` });
    for (let i = 0; i < total; i++) {
      const v = scaled - i * 2;
      const st = v >= 1.5 ? 'full' : v >= 0.5 ? 'half' : 'empty';
      row.append(mcHudSpriteEl(`heart_${st}`, mcHeartSvg(st)));
    }
    row.append(el('span', { class: 'mc-vital-num' }, String(Math.round(cur))));
    return row;
  }

  function renderMcHungerBar(food = 20) {
    const cur = Math.max(0, Math.min(20, Number(food) || 0));
    const row = el('div', { class: 'mc-vital-row hunger', title: `${cur} / 20 hunger` });
    for (let i = 0; i < 10; i++) {
      const v = cur - i * 2;
      const st = v >= 1.5 ? 'full' : v >= 0.5 ? 'half' : 'empty';
      row.append(mcHudSpriteEl(`food_${st}`, mcDrumSvg(st)));
    }
    row.append(el('span', { class: 'mc-vital-num' }, String(Math.round(cur))));
    return row;
  }

  function renderMcPingBars(mc, running) {
    let sprite = 'ping_off';
    let label = running ? 'Booting…' : 'Offline';
    if (mc && mc.online) {
      const ms = Number(mc.latencyMs);
      if (Number.isFinite(ms)) {
        label = `${ms} ms`;
        sprite = ms < 60 ? 'ping_5' : ms < 120 ? 'ping_4' : ms < 220 ? 'ping_3' : ms < 400 ? 'ping_2' : 'ping_1';
      } else {
        label = 'Online';
        sprite = 'ping_5';
      }
    }
    const wrap = el('span', { class: 'mc-ping-bars', title: label });
    const img = el('img', {
      src: scopePath(`/api/assets/hud?sprite=${encodeURIComponent(sprite)}`),
      alt: label,
      draggable: 'false',
      style: 'width:16px;height:12px;image-rendering:pixelated;display:block',
    });
    img.addEventListener('error', () => {
      img.remove();
      wrap.textContent = mc && mc.online ? '▮▮▮▮' : '✕';
      wrap.classList.add(mc && mc.online ? 'is-on' : 'is-off');
    }, { once: true });
    wrap.append(img);
    return wrap;
  }

  const DEFAULT_GRASS_ICON_SVG = `<svg viewBox="0 0 16 16" width="100%" height="100%" style="image-rendering:pixelated;display:block" aria-hidden="true"><rect width="16" height="16" fill="#7c5233"/><rect width="16" height="5" fill="#5da63f"/><rect x="0" y="5" width="3" height="2" fill="#5da63f"/><rect x="5" y="5" width="2" height="3" fill="#5da63f"/><rect x="10" y="5" width="3" height="2" fill="#5da63f"/><rect x="14" y="5" width="2" height="3" fill="#5da63f"/><rect x="2" y="0" width="4" height="2" fill="#79c452"/><rect x="9" y="1" width="3" height="2" fill="#4b8c31"/><rect x="3" y="9" width="2" height="2" fill="#633f25"/><rect x="11" y="11" width="3" height="2" fill="#926341"/><rect x="6" y="13" width="2" height="2" fill="#593821"/></svg>`;

  function renderServerIcon(s) {
    const wrap = el('div', { class: 'mc-srv-icon' });
    const showDefault = () => { wrap.innerHTML = DEFAULT_GRASS_ICON_SVG; };
    // 1. Prefer live SLP favicon from Minecraft ping (works even for unconnected siblings!)
    if (s.mc && typeof s.mc.favicon === 'string' && s.mc.favicon.startsWith('data:image/png;base64,')) {
      const img = el('img', { src: s.mc.favicon, alt: '', draggable: 'false' });
      img.addEventListener('error', showDefault, { once: true });
      wrap.append(img);
      return wrap;
    }
    // 2. Otherwise load server-icon.png directly from this server if reachable
    if (s.isCurrent || s.connectionState === 'connected') {
      const src = s.isCurrent ? '/api/assets/server-icon' : `/api/fleet/${encodeURIComponent(s.pairId)}/api/assets/server-icon`;
      const img = el('img', { src, alt: '', loading: 'lazy', draggable: 'false' });
      img.addEventListener('error', () => { img.remove(); showDefault(); }, { once: true });
      wrap.append(img);
      return wrap;
    }
    showDefault();
    return wrap;
  }

  function renderMcXpBar(level = 0, progress = 0) {
    const pct = Math.max(0, Math.min(100, Math.round((Number(progress) || 0) * 100)));
    const bgUrl = scopePath('/api/assets/hud?sprite=xp_bg');
    const fillUrl = scopePath('/api/assets/hud?sprite=xp_fill');
    return el('div', { class: 'mc-xp-wrap', title: `Level ${level} (${pct}%)` },
      el('div', { class: 'mc-xp-track', style: `background-image:url("${bgUrl}");background-size:100% 100%` },
        el('div', { class: 'mc-xp-fill', style: `width:${pct}%;background-image:url("${fillUrl}");background-size:${pct > 0 ? Math.round(10000 / pct) : 100}% 100%` })
      ),
      el('span', { class: 'mc-xp-lvl' }, String(level || 0))
    );
  }

  function renderPlayerDirectory(pdata) {
    const box = $('#players-directory');
    if (!box) return;
    const empty = $('#players-empty');
    const list = Array.isArray(pdata.players) ? pdata.players : [];
    const sub = $('#players-directory-sub');
    if (sub) sub.textContent = `${list.length} player${list.length === 1 ? '' : 's'} · ${(state.players || []).length} online`;
    box.replaceChildren();
    box.classList.toggle('hidden', list.length === 0);
    if (empty) empty.classList.toggle('hidden', list.length > 0);
    for (const p of list) {
      const clickable = Boolean(p.uuid);
      const card = el('div', {
        class: `player-card mc-player-card${p.online ? ' online' : ''}${p.banned ? ' is-banned' : ''}`,
        role: clickable ? 'button' : 'presentation',
        tabindex: clickable ? '0' : null,
        title: clickable ? 'Inspect player' : '',
      });
      if (clickable) {
        card.addEventListener('click', () => openPlayerDetail(p.uuid));
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPlayerDetail(p.uuid); }
        });
      }
      const statusDot = el('span', { class: `status-dot ${p.online ? 'state-running' : 'state-stopped'}`, title: p.online ? 'Online' : 'Offline' });
      const roleBadges = el('div', { class: 'player-card-badges' });
      if (p.op) roleBadges.append(el('span', { class: 'badge badge-warn' }, 'OP'));
      if (p.banned) roleBadges.append(el('span', { class: 'badge badge-danger' }, 'Banned'));
      if (p.hasData && p.gamemode) roleBadges.append(el('span', { class: 'badge badge-muted' }, p.gamemode.name));

      const head = el('div', { class: 'player-card-head' },
        el('div', { class: 'player-face-wrap' }, playerSkin(p, 'md'), statusDot),
        el('div', { class: 'player-card-id' },
          el('strong', {}, p.name || (p.uuid ? `${p.uuid.slice(0, 8)}…` : 'Unknown')),
          roleBadges
        )
      );

      const vitals = el('div', { class: 'mc-card-vitals' });
      if (p.hasData) {
        vitals.append(
          renderMcHeartsBar(p.health ?? 20, p.maxHealth ?? 20),
          renderMcHungerBar(p.foodLevel ?? 20),
          renderMcXpBar(p.xpLevel ?? 0, p.xpProgress ?? 0)
        );
      } else {
        vitals.append(el('div', { class: 'player-card-nodata' }, p.online ? 'Data saves on leave.' : 'No playerdata yet.'));
      }

      const foot = el('div', { class: 'player-card-foot' },
        el('span', {}, p.hasData ? dimLabel(p.dimension) : (p.lastSeen ? fmtDate(p.lastSeen) : 'Never seen')),
        clickable ? el('span', { class: 'player-card-open' }, 'Inspect →') : null
      );
      card.append(head, vitals, foot);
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

  // ---------- Minecraft-styled rendering helpers ----------
  const MC_ROMAN = [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];
  function toRoman(n) {
    let v = Math.max(1, Math.min(255, Math.round(Number(n) || 1)));
    let out = '';
    for (const [k, s] of MC_ROMAN) { while (v >= k) { out += s; v -= k; } }
    return out;
  }
  function prettyMcId(raw) {
    const s = String(raw || '').replace(/^minecraft:/, '');
    return s.split(/[/_]/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }
  function mcItemPalette(idRaw) {
    const id = String(idRaw || '').toLowerCase();
    if (id.includes('netherite')) return ['#4f4346', '#7b686c', '#2b2426'];
    if (id.includes('diamond')) return ['#2dd4bf', '#67e8f9', '#0e7490'];
    if (id.includes('golden') || id.includes('gold_') || id.includes('gold')) return ['#fbbf24', '#fef08a', '#b45309'];
    if (id.includes('iron') || id.includes('chainmail')) return ['#cbd5e1', '#f1f5f9', '#64748b'];
    if (id.includes('emerald')) return ['#10b981', '#6ee7b7', '#047857'];
    if (id.includes('copper')) return ['#ea580c', '#fdba74', '#9a3412'];
    if (id.includes('amethyst')) return ['#a855f7', '#e9d5ff', '#6b21a8'];
    if (id.includes('lapis')) return ['#2563eb', '#93c5fd', '#1e3a8a'];
    if (id.includes('redstone')) return ['#dc2626', '#fca5a5', '#7f1d1d'];
    if (id.includes('torch')) return ['#f59e0b', '#fef08a', '#78350f'];
    if (id.includes('ender') || id.includes('chorus') || id.includes('shulker')) return ['#14b8a6', '#99f6e4', '#115e59'];
    if (id.includes('blaze') || id.includes('lava') || id.includes('magma') || id.includes('fire')) return ['#f97316', '#fde047', '#9a3412'];
    if (id.includes('wooden') || id.includes('oak') || id.includes('spruce') || id.includes('birch') || id.includes('planks') || id.includes('log') || id.includes('stick') || id.includes('chest') || id.includes('crafting')) return ['#a16207', '#d9a066', '#5c3a14'];
    if (id.includes('stone') || id.includes('cobble') || id.includes('andesite') || id.includes('granite') || id.includes('diorite') || id.includes('deepslate')) return ['#94a3b8', '#cbd5e1', '#475569'];
    if (id.includes('obsidian')) return ['#3b0764', '#7e22ce', '#170528'];
    if (id.includes('grass') || id.includes('leaves') || id.includes('sapling') || id.includes('moss') || id.includes('cactus') || id.includes('melon') || id.includes('bamboo')) return ['#22c55e', '#86efac', '#15803d'];
    if (id.includes('apple') || id.includes('berry') || id.includes('berries') || id.includes('potion') || id.includes('beef') || id.includes('pork')) return ['#ef4444', '#fca5a5', '#991b1b'];
    if (id.includes('bread') || id.includes('wheat') || id.includes('carrot') || id.includes('potato') || id.includes('cookie')) return ['#d97706', '#fde68a', '#92400e'];
    if (id.includes('water') || id.includes('ice') || id.includes('prismarine')) return ['#38bdf8', '#bae6fd', '#0369a1'];
    if (id.includes('bone') || id.includes('egg') || id.includes('paper') || id.includes('sugar') || id.includes('quartz') || id.includes('wool') || id.includes('bed')) return ['#e2e8f0', '#ffffff', '#94a3b8'];
    return ['#64748b', '#94a3b8', '#334155'];
  }
  function mcItemSvg(idRaw) {
    const id = String(idRaw || '').toLowerCase();
    const [mid, hi, lo] = mcItemPalette(id);
    let shape = '';
    if (id.includes('sword')) shape = `<path d="M11 2h3v3h-1v2h-1v2h-1v2h-1v1H8v-1H7V9h1V8h1V6h1V4h1z" fill="${hi}"/><path d="M12 2h2v3h-1v2h-1v2h-1v2H9v-1h1V8h1V6h1z" fill="${mid}"/><path d="M3 10h6v2H7v3H5v-2H3z" fill="${lo}"/><path d="M2 13h2v2H2z" fill="#78350f"/>`;
    else if (id.includes('pickaxe')) shape = `<path d="M3 3h8v2H5v2H3zM9 3h4v4h-2V5H9z" fill="${hi}"/><path d="M5 5h6v2H5zM11 5h2v4h-2z" fill="${mid}"/><path d="M9 7h2v2H9zM7 9h2v2H7zM5 11h2v2H5zM3 13h2v2H3z" fill="#78350f"/>`;
    else if (id.includes('axe')) shape = `<path d="M6 2h6v5H9v2H7V7H6z" fill="${hi}"/><path d="M9 3h3v4H9z" fill="${mid}"/><path d="M6 7h2v3H6zM5 10h2v2H5zM4 12h2v3H4z" fill="#78350f"/>`;
    else if (id.includes('shovel')) shape = `<path d="M9 2h5v4h-2v2H9V6H8V4h1z" fill="${hi}"/><path d="M11 2h3v4h-2v1h-1z" fill="${mid}"/><path d="M7 8h2v2H7zM5 10h2v2H5zM3 12h2v3H3z" fill="#78350f"/>`;
    else if (id.includes('helmet')) shape = `<path d="M3 5h10v6h-2V8H5v3H3z" fill="${mid}"/><path d="M4 5h8v2H4z" fill="${hi}"/><path d="M3 10h2v2H3zm8 0h2v2h-2z" fill="${lo}"/>`;
    else if (id.includes('chestplate') || id.includes('elytra')) shape = `<path d="M2 3h4l1 2h2l1-2h4v4h-2v7H4V7H2z" fill="${mid}"/><path d="M4 4h2v2h4V4h2v3H4z" fill="${hi}"/><path d="M5 12h6v2H5z" fill="${lo}"/>`;
    else if (id.includes('leggings')) shape = `<path d="M3 2h10v5h-1v7H9V8H7v6H4V7H3z" fill="${mid}"/><path d="M3 2h10v2H3z" fill="${hi}"/><path d="M4 12h3v2H4zm5 0h3v2H9z" fill="${lo}"/>`;
    else if (id.includes('boots')) shape = `<path d="M2 5h4v6h1v3H1v-3h1zm8 0h4v6h1v3H9v-3h1z" fill="${mid}"/><path d="M2 5h4v2H2zm8 0h4v2h-4z" fill="${hi}"/><path d="M1 12h6v2H1zm8 0h6v2H9z" fill="${lo}"/>`;
    else if (id.includes('shield')) shape = `<path d="M3 2h10v8l-5 4-5-4z" fill="${mid}"/><path d="M4 3h8v6l-4 3-4-3z" fill="#78350f"/><path d="M5 4h6v4l-3 2.3L5 8z" fill="${hi}"/>`;
    else if (id.includes('bow') || id.includes('crossbow')) shape = `<path d="M11 2h2v3h-1v6h1v3h-2v-2h-1V4h1z" fill="#78350f"/><path d="M6 3h5v2H6zm-1 2h2v6H5zm1 6h5v2H6z" fill="${hi}"/><path d="M3 7h10v2H3z" fill="#cbd5e1"/>`;
    else if (id.includes('torch')) shape = `<path d="M7 6h2v8H7z" fill="#78350f"/><path d="M6 2h4v4H6z" fill="${mid}"/><path d="M7 3h2v2H7z" fill="${hi}"/>`;
    else if (id.includes('potion') || id.includes('bottle')) shape = `<path d="M6 2h4v2H6zM7 4h2v2H7z" fill="#92400e"/><path d="M4 6h8l1 2v5l-2 1H5l-2-1V8z" fill="#e2e8f0" opacity="0.5"/><path d="M4 8h8v5l-1 1H5l-1-1z" fill="${mid}"/><path d="M5 8h3v3H5z" fill="${hi}" opacity="0.75"/>`;
    else if (id.includes('book')) shape = `<path d="M3 2h9l1 1v10l-1 1H3z" fill="${lo}"/><path d="M4 3h8v9H4z" fill="${mid}"/><path d="M4 11h8v2H4z" fill="#f8fafc"/><path d="M6 5h4v2H6z" fill="${hi}"/>`;
    else if (id.includes('apple') || id.includes('pearl') || id.includes('eye') || id.includes('ball') || id.includes('berry') || id.includes('berries')) shape = `<circle cx="8" cy="9" r="5" fill="${mid}"/><circle cx="6.5" cy="7.5" r="2" fill="${hi}" opacity="0.8"/><path d="M7 2h2v3H7z" fill="#78350f"/>`;
    else if (id.includes('diamond') || id.includes('emerald') || id.includes('ingot') || id.includes('quartz') || id.includes('shard')) shape = `<path d="M8 2 14 7 8 14 2 7z" fill="${mid}"/><path d="M8 2 12 7 8 8 4 7z" fill="${hi}"/><path d="M8 8 12 7 8 14z" fill="${lo}"/>`;
    else if (id.includes('food') || id.includes('bread') || id.includes('steak') || id.includes('beef') || id.includes('pork') || id.includes('chicken') || id.includes('mutton') || id.includes('fish') || id.includes('cookie')) shape = `<path d="M2 7h12v4l-2 2H4l-2-2z" fill="${mid}"/><path d="M3 5h10l1 2H2z" fill="${hi}"/><path d="M3 10h10v2H3z" fill="${lo}"/>`;
    else if (id.includes('bucket')) shape = `<path d="M3 5h10l-1 9H4z" fill="#94a3b8"/><path d="M4 5h8v3H4z" fill="${mid}"/><path d="M5 6h6v1H5z" fill="${hi}"/>`;
    else shape = `<path d="M8 1 14 4.5v7L8 15 2 11.5v-7z" fill="${mid}"/><path d="M8 1 14 4.5 8 8 2 4.5z" fill="${hi}"/><path d="M8 8 14 4.5v7L8 15z" fill="${lo}"/>`;
    return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${shape}</svg>`;
  }

  function mcHeartSvg(kind) {
    // kind: 'full' | 'half' | 'empty' | 'gold'
    const outline = '<path d="M2 3h2V2h2v1h2V2h2v1h2v3h-1v1h-1v1H9v1H8v1H7V9H6V8H5V7H4V6H3V5H2z" fill="#090d14"/>';
    if (kind === 'empty') return `<svg viewBox="0 0 14 12" shape-rendering="crispEdges">${outline}<path d="M3 4h2V3h1v1h2V3h1v1h2v2h-1v1H9v1H8v1H6V8H5V7H4V6H3z" fill="#2d3748"/></svg>`;
    if (kind === 'gold') return `<svg viewBox="0 0 14 12" shape-rendering="crispEdges">${outline}<path d="M3 4h2V3h1v1h2V3h1v1h2v2h-1v1H9v1H8v1H6V8H5V7H4V6H3z" fill="#f59e0b"/><path d="M4 4h2v2H4z" fill="#fef08a"/></svg>`;
    if (kind === 'half') return `<svg viewBox="0 0 14 12" shape-rendering="crispEdges">${outline}<path d="M3 4h2V3h1v1h2V3h1v1h2v2h-1v1H9v1H8v1H6V8H5V7H4V6H3z" fill="#2d3748"/><path d="M3 4h2V3h1v1h1v5H6V8H5V7H4V6H3z" fill="#ef4444"/><path d="M4 4h2v2H4z" fill="#fca5a5"/></svg>`;
    return `<svg viewBox="0 0 14 12" shape-rendering="crispEdges">${outline}<path d="M3 4h2V3h1v1h2V3h1v1h2v2h-1v1H9v1H8v1H6V8H5V7H4V6H3z" fill="#ef4444"/><path d="M4 4h2v2H4z" fill="#fca5a5"/></svg>`;
  }

  function mcFoodSvg(kind) {
    // kind: 'full' | 'half' | 'empty'
    const fill = kind === 'empty' ? '#2d3748' : '#b45309';
    const hi = kind === 'empty' ? '#475569' : '#f59e0b';
    const bone = '#e2e8f0';
    return `<svg viewBox="0 0 14 14" shape-rendering="crispEdges"><path d="M2 10h2v2H2zm2-2h2v2H4z" fill="${bone}"/><path d="M5 3h5v2h2v4h-2v1H7V8H5z" fill="${kind === 'half' ? '#2d3748' : fill}"/>${kind === 'half' ? `<path d="M5 3h3v5H5z" fill="${fill}"/>` : ''}<path d="M6 4h3v2H6z" fill="${kind === 'empty' ? '#334155' : hi}"/></svg>`;
  }

  function buildMcVitalsBars(detail) {
    const hp = Number(detail.health?.value ?? 0);
    const maxHp = Math.max(1, Number(detail.health?.max ?? 20));
    const abs = Math.max(0, Number(detail.health?.absorption ?? 0));
    const food = Math.max(0, Math.min(20, Number(detail.hunger?.foodLevel ?? 0)));
    const xpLvl = Math.max(0, Number(detail.xp?.level ?? 0));
    const xpPct = clampPct((Number(detail.xp?.progress ?? 0)) * 100);

    const hearts = el('div', { class: 'mc-hearts', title: `Health: ${hp} / ${maxHp}${abs ? ` (+${abs} absorption)` : ''}` });
    const totalIcons = Math.min(10, Math.ceil(Math.min(maxHp, 20) / 2));
    const displayHp = maxHp > 20 ? (hp / maxHp) * 20 : hp;
    for (let i = 0; i < totalIcons; i++) {
      const rem = displayHp - i * 2;
      const k = rem >= 1.5 ? 'full' : rem >= 0.5 ? 'half' : 'empty';
      hearts.append(mcHudSpriteEl(`heart_${k}`, mcHeartSvg(k)));
    }
    const goldCount = Math.min(5, Math.ceil(abs / 2));
    for (let i = 0; i < goldCount; i++) hearts.append(el('span', { class: 'mc-pip gold', html: mcHeartSvg('gold') }));
    hearts.append(el('span', { class: 'mc-vital-num' }, `${hp}/${maxHp}${abs ? ` +${abs}` : ''}`));

    const hunger = el('div', { class: 'mc-hunger', title: `Hunger: ${food} / 20 · Sat ${detail.hunger?.saturation ?? 0}` });
    for (let i = 0; i < 10; i++) {
      const rem = food - i * 2;
      const k = rem >= 2 ? 'full' : rem === 1 ? 'half' : 'empty';
      hunger.append(mcHudSpriteEl(`food_${k}`, mcFoodSvg(k)));
    }
    hunger.append(el('span', { class: 'mc-vital-num' }, `${food}/20`));

    const xpBar = el('div', { class: 'mc-xp-wrap', title: `XP Level ${xpLvl} (${Math.round(xpPct)}% · total ${detail.xp?.total ?? 0})` },
      el('div', { class: 'mc-xp-level' }, String(xpLvl)),
      el('div', { class: 'mc-xp-track' }, el('div', { class: 'mc-xp-fill', style: `width:${xpPct}%` }))
    );

    return el('div', { class: 'mc-vitals' }, hearts, hunger, xpBar);
  }

  let activeMcTooltip = null;
  function hideMcTooltip() {
    if (activeMcTooltip) { activeMcTooltip.remove(); activeMcTooltip = null; }
  }
  let assetMetaCache = null;
  async function ensureAssetMeta() {
    if (assetMetaCache) return assetMetaCache;
    try {
      const data = await api('GET', '/api/assets/meta');
      if (data && typeof data === 'object') { assetMetaCache = data; return data; }
    } catch { /* fallback to pretty IDs */ }
    return null;
  }
  function resolveLangItemName(fullId, rawId) {
    if (!assetMetaCache || !assetMetaCache.lang) return prettyMcId(rawId);
    const full = String(fullId || rawId || '');
    const [ns, name] = full.includes(':') ? full.split(':') : ['minecraft', full];
    const lang = assetMetaCache.lang;
    return lang[`item.${ns}.${name}`] || lang[`block.${ns}.${name}`] || prettyMcId(name);
  }
  function resolveLangItemDesc(fullId, rawId) {
    if (!assetMetaCache || !assetMetaCache.lang) return null;
    const full = String(fullId || rawId || '');
    const [ns, name] = full.includes(':') ? full.split(':') : ['minecraft', full];
    const lang = assetMetaCache.lang;
    return lang[`item.${ns}.${name}.desc`] || lang[`item.${ns}.${name}.description`] || lang[`block.${ns}.${name}.desc`] || lang[`tooltip.${ns}.${name}`] || null;
  }
  function resolveEnchantMeta(idRaw) {
    const raw = String(idRaw || '');
    const full = raw.includes(':') ? raw : `minecraft:${raw}`;
    const [ns, name] = full.split(':');
    const em = assetMetaCache && assetMetaCache.enchantments && assetMetaCache.enchantments[full];
    if (em) return em;
    const langTitle = assetMetaCache && assetMetaCache.lang && assetMetaCache.lang[`enchantment.${ns}.${name}`];
    return { id: full, title: langTitle || prettyMcId(name), maxLevel: 0, rarity: 'common' };
  }

  function showMcTooltip(item, slotLabel, anchorEl) {
    hideMcTooltip();
    if (!item) return;
    if (!assetMetaCache) ensureAssetMeta().catch(() => {});
    const tip = el('div', { class: 'mc-tooltip', role: 'tooltip' });
    const rarity = String(item.rarity || (item.enchantmentDetails?.length ? 'rare' : 'common')).toLowerCase();
    const displayName = item.name || resolveLangItemName(item.fullId, item.id);
    tip.append(el('div', { class: `mc-tip-name rarity-${rarity}${item.name ? ' italic' : ''}` }, displayName));
    if (item.potion) tip.append(el('div', { class: 'mc-tip-potion' }, prettyMcId(item.potion)));
    if (item.trim) tip.append(el('div', { class: 'mc-tip-trim' }, `Trim: ${prettyMcId(item.trim)}`));
    const enchs = Array.isArray(item.enchantmentDetails) && item.enchantmentDetails.length
      ? item.enchantmentDetails
      : (item.enchantments || []).map((str) => {
          const m = String(str).match(/^(.+?)\s+(\d+)$/);
          return m ? { id: m[1], level: Number(m[2]), stored: false } : { id: str, level: 1, stored: false };
        });
    for (const e of enchs) {
      const meta = resolveEnchantMeta(e.id);
      const showRoman = meta.maxLevel > 1 || e.level > 1;
      const lvlStr = showRoman ? ` ${toRoman(e.level)}` : '';
      tip.append(el('div', { class: `mc-tip-ench ench-${meta.rarity || 'common'}` }, `${meta.title}${lvlStr}${e.stored ? ' (stored)' : ''}`));
    }
    const autoDesc = resolveLangItemDesc(item.fullId, item.id);
    if (autoDesc) tip.append(el('div', { class: 'mc-tip-lore' }, autoDesc));
    if (Array.isArray(item.lore)) {
      for (const line of item.lore) tip.append(el('div', { class: 'mc-tip-lore' }, line));
    }
    if (item.unbreakable) tip.append(el('div', { class: 'mc-tip-unbreakable' }, 'Unbreakable'));
    else if (item.damage && item.maxDamage) {
      tip.append(el('div', { class: 'mc-tip-meta' }, `Durability: ${Math.max(0, item.maxDamage - item.damage)} / ${item.maxDamage}`));
    } else if (item.damage) {
      tip.append(el('div', { class: 'mc-tip-meta' }, `Damage taken: ${item.damage}`));
    }
    tip.append(el('div', { class: 'mc-tip-id' }, `${item.fullId || item.id}${item.count > 1 ? ` ×${item.count}` : ''}`));
    if (slotLabel) tip.append(el('div', { class: 'mc-tip-slot' }, slotLabel));
    document.body.append(tip);
    const rect = anchorEl.getBoundingClientRect();
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    let left = rect.right + 10;
    if (left + tw > window.innerWidth - 12) left = Math.max(12, rect.left - tw - 10);
    let top = rect.top + (rect.height - th) / 2;
    top = Math.max(12, Math.min(window.innerHeight - th - 12, top));
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
    activeMcTooltip = tip;
  }

  function mcRealIconEl(itemId, fallbackSvg) {
    const wrap = el('span', { class: 'mc-slot-icon' });
    const img = el('img', {
      class: 'mc-tex-img',
      src: scopePath(`/api/assets/texture?id=${encodeURIComponent(itemId)}`),
      alt: '',
      loading: 'lazy',
      draggable: 'false',
    });
    img.addEventListener('error', () => {
      img.remove();
      wrap.innerHTML = fallbackSvg || mcItemSvg(itemId);
    }, { once: true });
    wrap.append(img);
    return wrap;
  }

  function renderMcSlot(item, opts = {}) {
    const label = opts.label || '';
    const cls = ['mc-slot'];
    if (opts.selected) cls.push('selected');
    if (opts.emptyType) cls.push(`empty-${opts.emptyType}`);
    if (item) {
      cls.push('filled');
      if ((item.enchantmentDetails && item.enchantmentDetails.length) || (item.enchantments && item.enchantments.length)) {
        cls.push('enchanted');
      }
    }
    const slot = el('div', { class: cls.join(' '), tabindex: item ? '0' : undefined, 'aria-label': item ? `${item.name || prettyMcId(item.id)} ×${item.count}` : (label || 'Empty slot') });
    if (item) {
      slot.append(mcRealIconEl(item.fullId || item.id, mcItemSvg(item.id)));
      if (item.count > 1) slot.append(el('span', { class: 'mc-slot-count' }, String(item.count)));
      if (item.damage && item.maxDamage && !item.unbreakable) {
        const pct = Math.max(0, Math.min(100, ((item.maxDamage - item.damage) / item.maxDamage) * 100));
        const col = pct > 55 ? '#22c55e' : pct > 25 ? '#eab308' : '#ef4444';
        slot.append(el('div', { class: 'mc-slot-dur' }, el('div', { style: `width:${pct}%;background:${col}` })));
      }
      slot.addEventListener('mouseenter', () => showMcTooltip(item, label, slot));
      slot.addEventListener('mouseleave', hideMcTooltip);
      slot.addEventListener('focus', () => showMcTooltip(item, label, slot));
      slot.addEventListener('blur', hideMcTooltip);
      slot.addEventListener('click', (e) => { e.stopPropagation(); showMcTooltip(item, label, slot); });
    } else if (opts.placeholder) {
      slot.append(el('span', { class: 'mc-slot-ghost' }, opts.placeholder));
    }
    return slot;
  }

  function renderMcInventoryGui(detail) {
    const items = (detail.inventory && detail.inventory.items) || [];
    const bySlot = new Map();
    for (const it of items) if (it && Number.isInteger(it.slot)) bySlot.set(it.slot, it);
    const eq = (detail.inventory && detail.inventory.equipment) || {};
    const selectedSlot = Number(detail.inventory && detail.inventory.selectedSlot) || 0;

    // Inventory: [Armor col] [Player preview + offhand] [Compact live summary] (no dead 2x2 crafting grid!)
    const ARMOR_SIL = {
      head: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M3 5h10v6h-2V8H5v3H3V5Z"/></svg>',
      chest: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M2 3h4l1 2h2l1-2h4v4h-2v7H4V7H2V3Z"/></svg>',
      legs: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M3 2h10v5h-1v7H9V8H7v6H4V7H3V2Z"/></svg>',
      feet: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M2 6h4v5h1v3H1v-3h1V6Zm8 0h4v5h1v3H9v-3h1V6Z"/></svg>',
      offhand: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M3 2h10v7l-5 5-5-5V2Z"/></svg>',
    };
    const armorSlot = (it, label, type, silKey) => {
      const s = renderMcSlot(it, { label, emptyType: type });
      if (!it && !s.querySelector('.mc-slot-icon')) {
        s.append(el('span', { class: 'mc-slot-ghost mc-slot-silhouette', html: ARMOR_SIL[silKey] }));
      }
      return s;
    };
    const armorCol = el('div', { class: 'mc-armor-col' },
      armorSlot(eq.head || bySlot.get(103), 'Helmet', 'armor', 'head'),
      armorSlot(eq.chest || bySlot.get(102), 'Chestplate', 'armor', 'chest'),
      armorSlot(eq.legs || bySlot.get(101), 'Leggings', 'armor', 'legs'),
      armorSlot(eq.feet || bySlot.get(100), 'Boots', 'armor', 'feet')
    );
    const previewWrap = el('div', { class: 'mc-portrait-wrap' },
      el('div', { class: 'mc-player-preview' },
        playerSkin(detail, 'lg'),
        el('span', { class: 'mc-preview-dim' }, dimLabel(detail.dimension))
      ),
      el('div', { class: 'mc-offhand-anchor' },
        armorSlot(eq.offhand || bySlot.get(-106), 'Offhand', 'offhand', 'offhand')
      )
    );
    const invSummary = el('div', { class: 'mc-inv-summary' },
      el('div', { class: 'mc-inv-stat' }, el('span', {}, 'Position'),
        el('strong', { class: 'mono' }, detail.position ? `${fmtCoord(detail.position.x)}, ${fmtCoord(detail.position.y)}, ${fmtCoord(detail.position.z)}` : '—')),
      el('div', { class: 'mc-inv-stat' }, el('span', {}, 'Armor'),
        el('strong', {}, `${[eq.head || bySlot.get(103), eq.chest || bySlot.get(102), eq.legs || bySlot.get(101), eq.feet || bySlot.get(100)].filter(Boolean).length} / 4 equipped`)),
      el('div', { class: 'mc-inv-stat' }, el('span', {}, 'Selected'),
        el('strong', {}, `Hotbar slot ${selectedSlot + 1}`))
    );
    const upper = el('div', { class: 'mc-inv-top-exact' }, armorCol, previewWrap, invSummary);

    const mainGrid = el('div', { class: 'mc-grid-9' });
    for (let s = 9; s <= 35; s++) {
      mainGrid.append(renderMcSlot(bySlot.get(s), { label: `Inventory slot ${s - 8}` }));
    }
    const hotbar = el('div', { class: 'mc-grid-9 mc-hotbar-exact' });
    for (let s = 0; s <= 8; s++) {
      hotbar.append(renderMcSlot(bySlot.get(s), { label: `Hotbar ${s + 1}${s === selectedSlot ? ' (selected)' : ''}`, selected: s === selectedSlot }));
    }
    const invWindow = el('div', { class: 'mc-window mc-survival-window' },
      upper,
      mainGrid,
      hotbar
    );

    // Authentic Ender Chest: 3x9 chest window
    const enderItems = (detail.enderChest && detail.enderChest.items) || [];
    const eBySlot = new Map();
    for (const it of enderItems) if (it && Number.isInteger(it.slot)) eBySlot.set(it.slot, it);
    const enderGrid = el('div', { class: 'mc-grid-9' });
    for (let s = 0; s < 27; s++) {
      enderGrid.append(renderMcSlot(eBySlot.get(s), { label: `Ender Chest slot ${s + 1}` }));
    }
    const enderWindow = el('div', { class: 'mc-window ender' },
      el('div', { class: 'mc-window-head' }, el('strong', {}, 'Ender Chest'), el('span', { class: 'mc-ender-count' }, `${detail.enderChest?.count ?? 0} items`)),
      enderGrid
    );

    return el('div', { class: 'mc-inv-stack' }, invWindow, enderWindow);
  }

  function showAdvTooltip(info, anchorEl) {
    hideMcTooltip();
    const tip = el('div', { class: 'mc-tooltip mc-adv-tooltip', role: 'tooltip' });
    const frameLabel = info.frame === 'challenge' ? 'Challenge' : info.frame === 'goal' ? 'Goal' : 'Task';
    tip.append(el('div', { class: `mc-tip-name ${info.done ? (info.frame === 'challenge' ? 'rarity-epic' : 'rarity-uncommon') : ''}` }, info.title));
    if (info.description) tip.append(el('div', { class: 'mc-tip-lore' }, info.description));
    tip.append(el('div', { class: 'mc-tip-meta' }, `${frameLabel} · ${info.done ? 'Completed' : (info.criteriaDone > 0 ? `${info.criteriaDone} criteria done` : 'Locked / Incomplete')}`));
    if (info.completedAt) tip.append(el('div', { class: 'mc-tip-ench' }, `Earned: ${fmtDate(info.completedAt)}`));
    tip.append(el('div', { class: 'mc-tip-id' }, info.id));
    document.body.append(tip);
    const rect = anchorEl.getBoundingClientRect();
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    let left = rect.right + 10;
    if (left + tw > window.innerWidth - 12) left = Math.max(12, rect.left - tw - 10);
    let top = rect.top + (rect.height - th) / 2;
    top = Math.max(12, Math.min(window.innerHeight - th - 12, top));
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
    activeMcTooltip = tip;
  }

  let dynamicAdvTreeCache = null;
  async function fetchDynamicAdvancementsTree() {
    if (dynamicAdvTreeCache) return dynamicAdvTreeCache;
    try {
      const data = await api('GET', '/api/assets/advancements');
      if (data && Array.isArray(data.tabs) && data.tabs.length) {
        dynamicAdvTreeCache = data;
        return data;
      }
    } catch { /* fall back to static topology */ }
    return null;
  }

  function renderMcAdvancementsPane(detail) {
    const adv = detail.advancements;
    const box = el('div', { class: 'mc-adv-gui' });
    if (!adv || !adv.available) {
      box.append(el('div', { class: 'muted-empty' }, 'No advancements file found yet.'));
      return box;
    }
    const entries = Array.isArray(adv.entries) ? adv.entries : [];
    const byId = new Map();
    for (const e of entries) {
      byId.set(e.id, e);
      byId.set(`minecraft:${e.id}`, e);
      byId.set(String(e.id).replace(/^minecraft:/, ''), e);
    }

    const renderWithTree = (dyn) => {
      box.replaceChildren();
      const useDyn = Boolean(dyn && Array.isArray(dyn.tabs) && dyn.tabs.length);
      const knownTabs = useDyn
        ? dyn.tabs.map((t) => ({ ...t }))
        : ((window.MC_ADVANCEMENTS_DATA && window.MC_ADVANCEMENTS_DATA.tabs) || []).map((t) => ({ ...t }));
      const nodesSource = useDyn
        ? dyn.nodes
        : ((window.MC_ADVANCEMENTS_DATA && window.MC_ADVANCEMENTS_DATA.nodes) || {});

      if (!knownTabs.length) {
        box.append(el('div', { class: 'muted-empty' }, 'No advancement definitions found.'));
        return;
      }

      let activeTab = knownTabs[0].id;
      const tabBar = el('div', { class: 'mc-adv-tabs', role: 'tablist' });
      const frameHead = el('div', { class: 'mc-adv-frame-head' });
      const viewport = el('div', { class: 'mc-adv-viewport', tabindex: '0', 'aria-label': 'Advancements tree — drag to pan' });

      // Pan state shared across renders of the fixed viewport
      let panX = 0;
      let panY = 0;
      let canvasW = 600;
      let canvasH = 400;
      let currentCanvas = null;
      let isDragging = false;
      let dragStartX = 0;
      let dragStartY = 0;
      let dragOrigX = 0;
      let dragOrigY = 0;
      let dragMoved = false;
      let suppressClickUntil = 0;

      const clampPan = (x, y) => {
        const vw = viewport.clientWidth || 640;
        const vh = viewport.clientHeight || 390;
        const margin = 48;
        let nextX = x;
        let nextY = y;
        if (canvasW <= vw) {
          nextX = Math.max(-margin, Math.min(vw - canvasW + margin, x));
        } else {
          nextX = Math.max(vw - canvasW - margin, Math.min(margin, x));
        }
        if (canvasH <= vh) {
          nextY = Math.max(-margin, Math.min(vh - canvasH + margin, y));
        } else {
          nextY = Math.max(vh - canvasH - margin, Math.min(margin, y));
        }
        return [Math.round(nextX), Math.round(nextY)];
      };

      const applyPan = (x, y, clamp = true) => {
        const [nx, ny] = clamp ? clampPan(x, y) : [Math.round(x), Math.round(y)];
        panX = nx;
        panY = ny;
        if (currentCanvas) {
          currentCanvas.style.transform = `translate3d(${panX}px, ${panY}px, 0)`;
        }
        viewport.style.backgroundPosition = `0 0, ${panX}px ${panY}px`;
      };

      const resetView = () => {
        const vw = viewport.clientWidth || 640;
        const vh = viewport.clientHeight || 390;
        const initX = canvasW < vw ? Math.round((vw - canvasW) / 2) : 18;
        const initY = canvasH < vh ? Math.round((vh - canvasH) / 2) : 18;
        applyPan(initX, initY, false);
      };

      const ensureNodeVisible = (left, top, size = 42) => {
        const vw = viewport.clientWidth || 640;
        const vh = viewport.clientHeight || 390;
        const pad = 28;
        let nx = panX;
        let ny = panY;
        if (left + nx < pad) nx = pad - left;
        else if (left + size + nx > vw - pad) nx = vw - pad - (left + size);
        if (top + ny < pad) ny = pad - top;
        else if (top + size + ny > vh - pad) ny = vh - pad - (top + size);
        if (nx !== panX || ny !== panY) applyPan(nx, ny, true);
      };

      viewport.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        isDragging = true;
        dragMoved = false;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        dragOrigX = panX;
        dragOrigY = panY;
        viewport.classList.add('is-dragging');
        try { viewport.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      });
      viewport.addEventListener('pointermove', (e) => {
        if (!isDragging) return;
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        if (!dragMoved && Math.hypot(dx, dy) > 5) {
          dragMoved = true;
          hideMcTooltip();
        }
        if (dragMoved) {
          e.preventDefault();
          applyPan(dragOrigX + dx, dragOrigY + dy, true);
        }
      });
      const endDrag = (e) => {
        if (!isDragging) return;
        isDragging = false;
        viewport.classList.remove('is-dragging');
        if (dragMoved) suppressClickUntil = Date.now() + 180;
        try { viewport.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      };
      viewport.addEventListener('pointerup', endDrag);
      viewport.addEventListener('pointercancel', endDrag);

      const drawTab = () => {
        hideMcTooltip();
        const tabDef = knownTabs.find((t) => t.id === activeTab) || knownTabs[0];
        const bgTexMap = { stone: 'minecraft:stone', nether: 'minecraft:netherrack', end: 'minecraft:end_stone', adventure: 'minecraft:mossy_stone_bricks', husbandry: 'minecraft:oak_planks' };
        const bgBlockId = bgTexMap[tabDef.bg] || 'minecraft:stone';
        viewport.className = `mc-adv-viewport bg-${tabDef.bg || 'stone'}`;
        viewport.style.backgroundImage = `linear-gradient(rgba(8,12,20,0.68), rgba(8,12,20,0.72)), url("${scopePath(`/api/assets/texture?id=${encodeURIComponent(bgBlockId)}`)}")`;
        viewport.style.backgroundSize = 'auto, 48px 48px';
        viewport.style.imageRendering = 'pixelated';
        viewport.replaceChildren();
        for (const b of tabBar.children) b.classList.toggle('active', b.dataset.tab === activeTab);

        const STEP_X = 68;
        const STEP_Y = 58;
        const PAD_X = 34;
        const PAD_Y = 30;
        const NODE_SIZE = 42;

        const nodesToRender = [];
        const positioned = new Map();
        let maxCol = 5;
        let maxRow = 4;

        for (const [id, meta] of Object.entries(nodesSource)) {
          const belongs = useDyn ? (meta.tab === activeTab) : id.startsWith(`${activeTab}/`);
          if (!belongs) continue;
          const e = byId.get(id) || byId.get(meta.shortId);
          const node = {
            id,
            title: meta.title || prettyMcId(id.split('/').pop()),
            description: meta.description || '',
            parent: meta.parent,
            x: Number(meta.x) || 0,
            y: Number(meta.y) || 0,
            frame: meta.frame || 'task',
            icon: meta.icon || 'minecraft:book',
            done: Boolean(e && e.done),
            criteriaDone: e ? e.criteriaDone || 0 : 0,
            completedAt: e ? e.completedAt : null,
          };
          nodesToRender.push(node);
          positioned.set(id, node);
          if (node.x > maxCol) maxCol = node.x;
          if (node.y > maxRow) maxRow = node.y;
        }

        const tabDone = nodesToRender.filter((n) => n.done).length;
        const tabTotal = nodesToRender.length;
        const resetBtn = btn('Reset view', 'btn btn-ghost btn-sm mc-adv-reset-btn', {
          icon: 'refresh',
          title: 'Re-center advancement tree',
          onClick: resetView,
        });
        frameHead.replaceChildren(
          el('strong', {}, tabDef.label),
          el('span', { class: 'mc-adv-tab-stat' }, `${tabDone} / ${tabTotal} completed`),
          el('span', { class: 'mc-adv-controls' },
            el('span', { class: 'mc-adv-drag-hint' }, 'Drag to pan'),
            resetBtn
          )
        );

        canvasW = Math.ceil(PAD_X * 2 + (maxCol + 1) * STEP_X);
        canvasH = Math.ceil(PAD_Y * 2 + (maxRow + 1) * STEP_Y);
        const canvas = el('div', { class: 'mc-adv-canvas', style: `width:${canvasW}px;height:${canvasH}px;` });
        currentCanvas = canvas;

        const svgParts = [];
        for (const n of nodesToRender) {
          if (!n.parent || !positioned.has(n.parent)) continue;
          const p = positioned.get(n.parent);
          const x1 = PAD_X + p.x * STEP_X + NODE_SIZE / 2;
          const y1 = PAD_Y + p.y * STEP_Y + NODE_SIZE / 2;
          const x2 = PAD_X + n.x * STEP_X + NODE_SIZE / 2;
          const y2 = PAD_Y + n.y * STEP_Y + NODE_SIZE / 2;
          const midX = x1 + (x2 - x1) * 0.5;
          const stroke = n.done ? '#facc15' : '#475569';
          const d = `M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`;
          svgParts.push(`<path d="${d}" fill="none" stroke="#090d14" stroke-width="6" stroke-linecap="square" stroke-linejoin="miter"/>`);
          svgParts.push(`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="2.5" stroke-linecap="square" stroke-linejoin="miter"/>`);
        }
        if (svgParts.length) {
          canvas.append(el('div', { class: 'mc-adv-lines', html: `<svg viewBox="0 0 ${canvasW} ${canvasH}" width="${canvasW}" height="${canvasH}">${svgParts.join('')}</svg>` }));
        }

        for (const n of nodesToRender) {
          const left = PAD_X + n.x * STEP_X;
          const top = PAD_Y + n.y * STEP_Y;
          const iconEl = mcRealIconEl(n.icon, mcItemSvg(String(n.icon || '').replace(/^minecraft:/, '')));
          const nodeEl = el('div', {
            class: `mc-adv-node frame-${n.frame}${n.done ? ' done' : ''}`,
            style: `left:${left}px;top:${top}px;`,
            tabindex: '0',
            'aria-label': `${n.title} (${n.done ? 'Completed' : 'Incomplete'})`,
          }, iconEl);
          nodeEl.addEventListener('mouseenter', () => { if (!isDragging) showAdvTooltip(n, nodeEl); });
          nodeEl.addEventListener('mouseleave', hideMcTooltip);
          nodeEl.addEventListener('focus', () => {
            ensureNodeVisible(left, top, NODE_SIZE);
            showAdvTooltip(n, nodeEl);
          });
          nodeEl.addEventListener('blur', hideMcTooltip);
          nodeEl.addEventListener('click', (e) => {
            if (Date.now() < suppressClickUntil) return;
            e.stopPropagation();
            showAdvTooltip(n, nodeEl);
          });
          canvas.append(nodeEl);
        }
        viewport.append(canvas);
        resetView();
        requestAnimationFrame(() => { if (canvas.isConnected && viewport.clientWidth > 0) resetView(); });
      };

      for (const t of knownTabs) {
        const b = el('button', {
          class: `mc-adv-tab${t.id === activeTab ? ' active' : ''}`,
          type: 'button',
          dataset: { tab: t.id },
          title: t.label,
        },
          mcRealIconEl(t.icon, mcItemSvg(String(t.icon || '').replace(/^minecraft:/, ''))),
          el('span', { class: 'mc-adv-tab-label' }, t.label)
        );
        b.addEventListener('click', () => { activeTab = t.id; drawTab(); });
        tabBar.append(b);
      }

      const frame = el('div', { class: 'mc-adv-window' }, frameHead, viewport);
      box.append(tabBar, frame);
      drawTab();
    };

    renderWithTree(dynamicAdvTreeCache);
    if (!dynamicAdvTreeCache) {
      fetchDynamicAdvancementsTree().then((dyn) => {
        if (dyn && box.isConnected) renderWithTree(dyn);
      });
    }
    return box;
  }

  function renderMcStatsPane(detail) {
    const st = detail.stats;
    const box = el('div', { class: 'mc-stats-gui' });
    if (!st || !st.available) {
      box.append(el('div', { class: 'muted-empty' }, 'No stats file found yet.'));
      return box;
    }
    const cats = st.categories || {};
    const getMap = (name) => {
      const m = new Map();
      const cat = cats[name];
      if (cat && Array.isArray(cat.entries)) for (const e of cat.entries) m.set(e.id, e.value);
      return m;
    };
    const mined = getMap('mined');
    const crafted = getMap('crafted');
    const used = getMap('used');
    const broken = getMap('broken');
    const picked = getMap('picked_up');
    const dropped = getMap('dropped');
    const killed = getMap('killed');
    const killedBy = getMap('killed_by');

    // Authentic Minecraft Statistics 4 tabs: General | Items | Blocks | Mobs
    let tab = 'general';
    let query = '';
    let sortCol = 'primary';
    const tabBar = el('div', { class: 'mc-stats-tabs', role: 'tablist' });
    const searchInp = el('input', { class: 'input input-sm', type: 'search', placeholder: 'Filter entries…', spellcheck: 'false' });
    const content = el('div', { class: 'mc-stats-table-wrap' });

    const fmtCustomVal = (id, v) => {
      if (/_time|time_since/.test(id)) return fmtDuration((v / 20) * 1000);
      if (/_cm$/.test(id)) return v >= 100000 ? `${(v / 100000).toFixed(2)} km` : `${Math.round(v / 100)} m`;
      return fmtNum(v);
    };

    const draw = () => {
      content.replaceChildren();
      for (const b of tabBar.children) b.classList.toggle('active', b.dataset.tab === tab);
      const q = query.trim().toLowerCase();

      if (tab === 'general') {
        const customEntries = (cats.custom && cats.custom.entries) || [];
        const rows = q ? customEntries.filter((e) => e.id.toLowerCase().includes(q) || prettyMcId(e.id).toLowerCase().includes(q)) : customEntries;
        if (!rows.length) { content.append(el('div', { class: 'muted-empty' }, 'No general stats match.')); return; }
        const list = el('div', { class: 'mc-gen-stats' });
        for (const e of rows) {
          list.append(el('div', { class: 'mc-gen-row' },
            el('span', {}, prettyMcId(e.id)),
            el('strong', {}, fmtCustomVal(e.id, e.value))
          ));
        }
        content.append(list);
        return;
      }

      if (tab === 'mobs') {
        const ids = new Set([...killed.keys(), ...killedBy.keys()]);
        let rows = [...ids].map((id) => ({ id, killed: killed.get(id) || 0, killedBy: killedBy.get(id) || 0 }));
        if (q) rows = rows.filter((r) => r.id.toLowerCase().includes(q) || prettyMcId(r.id).toLowerCase().includes(q));
        rows.sort((a, b) => (sortCol === 'killedBy' ? b.killedBy - a.killedBy : b.killed - a.killed) || a.id.localeCompare(b.id));
        if (!rows.length) { content.append(el('div', { class: 'muted-empty' }, 'No mob stats yet.')); return; }
        const tbl = el('table', { class: 'mc-stat-table' });
        const thClick = (label, col) => {
          const th = el('th', { class: sortCol === col ? 'sorted' : '' }, label);
          th.addEventListener('click', () => { sortCol = col; draw(); });
          return th;
        };
        tbl.append(el('thead', {}, el('tr', {}, el('th', {}, 'Mob'), thClick('You Killed', 'primary'), thClick('Killed You', 'killedBy'))));
        const tbody = el('tbody');
        for (const r of rows.slice(0, 120)) {
          tbody.append(el('tr', {}, el('td', {}, prettyMcId(r.id)), el('td', { class: 'num' }, r.killed ? fmtNum(r.killed) : '—'), el('td', { class: 'num' }, r.killedBy ? fmtNum(r.killedBy) : '—')));
        }
        tbl.append(tbody);
        content.append(tbl);
        return;
      }

      // Items or Blocks matrix table
      const isBlocks = tab === 'blocks';
      const ids = isBlocks
        ? new Set([...mined.keys()])
        : new Set([...crafted.keys(), ...used.keys(), ...broken.keys(), ...picked.keys(), ...dropped.keys()]);
      let rows = [...ids].map((id) => ({
        id,
        a: isBlocks ? (mined.get(id) || 0) : (crafted.get(id) || 0),
        b: isBlocks ? (crafted.get(id) || 0) : (used.get(id) || 0),
        c: isBlocks ? (used.get(id) || 0) : (broken.get(id) || 0),
        d: isBlocks ? (picked.get(id) || 0) : (picked.get(id) || 0),
        e: isBlocks ? (dropped.get(id) || 0) : (dropped.get(id) || 0),
      }));
      if (q) rows = rows.filter((r) => r.id.toLowerCase().includes(q) || prettyMcId(r.id).toLowerCase().includes(q));
      const key = sortCol === 'b' ? 'b' : sortCol === 'c' ? 'c' : sortCol === 'd' ? 'd' : sortCol === 'e' ? 'e' : 'a';
      rows.sort((x, y) => y[key] - x[key] || x.id.localeCompare(y.id));
      if (!rows.length) { content.append(el('div', { class: 'muted-empty' }, `No ${tab} stats yet.`)); return; }
      const tbl = el('table', { class: 'mc-stat-table' });
      const thClick = (label, col) => {
        const th = el('th', { class: sortCol === col ? 'sorted' : '' }, label);
        th.addEventListener('click', () => { sortCol = col; draw(); });
        return th;
      };
      tbl.append(el('thead', {}, el('tr', {},
        el('th', {}, isBlocks ? 'Block' : 'Item'),
        thClick(isBlocks ? 'Mined' : 'Crafted', 'primary'),
        thClick(isBlocks ? 'Crafted' : 'Used', 'b'),
        thClick(isBlocks ? 'Used' : 'Broken', 'c'),
        thClick('Picked Up', 'd'),
        thClick('Dropped', 'e')
      )));
      const tbody = el('tbody');
      for (const r of rows.slice(0, 120)) {
        tbody.append(el('tr', {},
          el('td', { class: 'item-cell' }, el('span', { class: 'mini-mc-ico', html: mcItemSvg(r.id) }), prettyMcId(r.id)),
          el('td', { class: 'num' }, r.a ? fmtNum(r.a) : '—'),
          el('td', { class: 'num' }, r.b ? fmtNum(r.b) : '—'),
          el('td', { class: 'num' }, r.c ? fmtNum(r.c) : '—'),
          el('td', { class: 'num' }, r.d ? fmtNum(r.d) : '—'),
          el('td', { class: 'num' }, r.e ? fmtNum(r.e) : '—')
        ));
      }
      tbl.append(tbody);
      content.append(tbl);
    };

    for (const [id, label] of [['general', 'General'], ['items', 'Items'], ['blocks', 'Blocks'], ['mobs', 'Mobs']]) {
      const b = el('button', { class: `mc-stats-tab${id === tab ? ' active' : ''}`, type: 'button', dataset: { tab: id } }, label);
      b.addEventListener('click', () => { tab = id; sortCol = 'primary'; draw(); });
      tabBar.append(b);
    }
    searchInp.addEventListener('input', () => { query = searchInp.value; draw(); });
    box.append(el('div', { class: 'mc-stats-toolbar' }, tabBar, searchInp), content);
    draw();
    return box;
  }

  function renderPlayerDetailModal(modal, detail) {
    hideMcTooltip();
    const h3 = modal.root.querySelector('.modal-head h3');
    const sub = modal.root.querySelector('.modal-head p');
    if (h3) h3.textContent = 'Player Inspector';
    if (sub) sub.textContent = detail.uuid || '';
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

    // Sleek header with Minecraft vitals
    const heroMain = el('div', { class: 'pd-hero-main' },
      el('div', { class: 'pd-hero-name' },
        el('strong', {}, detail.name || 'Unknown player'),
        el('span', { class: `badge ${detail.online ? 'badge-success' : 'badge-muted'}` }, detail.online ? 'Online' : 'Offline'),
        detail.hasData && detail.gamemode ? el('span', { class: 'badge badge-info' }, prettyMcId(detail.gamemode.name)) : null
      ),
      el('div', { class: 'pd-hero-sub' }, `${detail.world && detail.world !== 'world' ? `${detail.world} · ` : ''}${detail.lastSeen ? `Last seen ${fmtDateTime(detail.lastSeen)}` : (detail.online ? 'In game' : 'Offline')}`),
      detail.hasData ? buildMcVitalsBars(detail) : null
    );
    wrap.append(el('div', { class: 'pd-hero mc' }, playerSkin(detail, 'lg'), heroMain));

    if (detail.effects && detail.effects.length) {
      const fx = el('div', { class: 'pd-tags' });
      for (const ef of detail.effects) {
        const secs = Math.round((Number(ef.duration) || 0) / 20);
        fx.append(el('span', { class: 'badge badge-accent' }, `${prettyMcId(ef.name)} ${toRoman(ef.amplifier + 1)}${secs > 0 ? ` · ${fmtDuration(secs * 1000)}` : ''}`));
      }
      wrap.append(fx);
    }
    if (detail.error) {
      wrap.append(el('div', { class: 'notice notice-warn' }, el('span', { class: 'notice-icon', html: iconHtml('warning') }), el('div', {}, el('strong', {}, 'Could not read playerdata'), el('p', {}, detail.error))));
    }

    // Tab bar
    const tabDefs = [];
    if (detail.hasData) {
      tabDefs.push(['inventory', 'Inventory']);
      const advTotalFromTree = dynamicAdvTreeCache && Array.isArray(dynamicAdvTreeCache.tabs)
        ? Object.keys(dynamicAdvTreeCache.nodes || {}).length
        : null;
      let advDoneFromTree = detail.advancements?.done ?? 0;
      if (advTotalFromTree && detail.advancements && Array.isArray(detail.advancements.entries)) {
        const byIdTab = new Map();
        for (const e of detail.advancements.entries) {
          byIdTab.set(e.id, e);
          byIdTab.set(`minecraft:${e.id}`, e);
          byIdTab.set(String(e.id).replace(/^minecraft:/, ''), e);
        }
        advDoneFromTree = 0;
        for (const [id, meta] of Object.entries(dynamicAdvTreeCache.nodes || {})) {
          const hit = byIdTab.get(id) || byIdTab.get(meta.shortId);
          if (hit && hit.done) advDoneFromTree++;
        }
      }
      const advLabel = detail.advancements?.available
        ? `Advancements (${advDoneFromTree}/${advTotalFromTree || detail.advancements.total})`
        : 'Advancements';
      tabDefs.push(['advancements', advLabel]);
      if (!dynamicAdvTreeCache && detail.advancements?.available) {
        fetchDynamicAdvancementsTree().then((dyn) => {
          if (!dyn || !modal.root.isConnected) return;
          const btnAdv = modal.root.querySelector('[data-tab="advancements"]');
          if (!btnAdv) return;
          const byIdTab = new Map();
          for (const e of detail.advancements.entries || []) {
            byIdTab.set(e.id, e);
            byIdTab.set(`minecraft:${e.id}`, e);
            byIdTab.set(String(e.id).replace(/^minecraft:/, ''), e);
          }
          let dCount = 0;
          const tCount = Object.keys(dyn.nodes || {}).length;
          for (const [id, meta] of Object.entries(dyn.nodes || {})) {
            const hit = byIdTab.get(id) || byIdTab.get(meta.shortId);
            if (hit && hit.done) dCount++;
          }
          btnAdv.textContent = `Advancements (${dCount}/${tCount})`;
        });
      }
      tabDefs.push(['stats', 'Statistics']);
    }
    tabDefs.push(['controls', 'Controls']);
    if (detail.hasData) tabDefs.push(['offline', 'Offline NBT']);

    let activeTab = modal._activeTab && tabDefs.some(([id]) => id === modal._activeTab) ? modal._activeTab : tabDefs[0][0];
    const tabBar = el('div', { class: 'subtabs pd-tabs', role: 'tablist' });
    const panes = {};
    const activate = (id) => {
      hideMcTooltip();
      activeTab = id;
      modal._activeTab = id;
      for (const b of tabBar.children) b.classList.toggle('active', b.dataset.tab === id);
      for (const [k, node] of Object.entries(panes)) node.classList.toggle('hidden', k !== id);
    };
    for (const [id, label] of tabDefs) {
      const b = el('button', { class: `subtab${id === activeTab ? ' active' : ''}`, type: 'button', dataset: { tab: id } }, label);
      b.addEventListener('click', () => activate(id));
      tabBar.append(b);
    }
    wrap.append(tabBar);

    const field = (label, control) => el('label', { class: 'pd-field' }, el('span', {}, label), control);
    const inp = (value, props = {}) => el('input', { class: 'input input-sm', value: value === undefined || value === null ? '' : String(value), ...props });

    if (detail.hasData) {
      panes.inventory = renderMcInventoryGui(detail);
      panes.advancements = renderMcAdvancementsPane(detail);
      panes.stats = renderMcStatsPane(detail);
    }

    // Controls pane (Minecraft-styled live actions)
    const cmdPane = el('div', { class: 'pd-controls-pane' });
    if (!canCommand) {
      cmdPane.append(el('div', { class: 'notice notice-warn' },
        el('span', { class: 'notice-icon', html: iconHtml('info') }),
        el('div', {}, el('strong', {}, !alive ? 'Server is offline' : 'Player name unavailable'), el('p', {}, !alive ? 'Start the server to use live controls (Heal, Hurt, Feed, Give, XP, Teleport). You can still edit saved data in the Offline NBT tab.' : 'A player name is required to run live commands.'))
      ));
    }
    const curGm = detail.gamemode?.name || 'survival';
    const qCard = (iconMarkup, title, subTxt, cls, action, extra = {}) => {
      const b = el('button', { class: `mc-action-btn ${cls}`, type: 'button', disabled: !canCommand },
        el('span', { class: 'mc-action-icon', html: iconMarkup }),
        el('div', { class: 'mc-action-text' }, el('strong', {}, title), el('span', {}, subTxt))
      );
      b.addEventListener('click', () => {
        const needsConfirm = ['kill', 'kick', 'ban', 'deop'].includes(action);
        if (!needsConfirm) return runPlayerCommand(modal, detail, action, extra);
        const msgMap = {
          ban: 'Blocks this player from rejoining until pardoned.',
          kick: 'Disconnects this player from the server.',
          kill: 'Instantly kills this player in-game.',
          deop: 'Removes operator privileges from this player.',
        };
        confirmDialog({
          title: `${title} ${detail.name || 'player'}?`,
          message: msgMap[action] || 'Proceed with this action?',
          confirmLabel: title,
          confirmClass: action === 'deop' ? 'btn-secondary' : 'btn-danger',
          onConfirm: () => runPlayerCommand(modal, detail, action, extra),
        });
      });
      return b;
    };
    if (lowerName) {
      const vitalsRow = el('div', { class: 'mc-action-grid compact' },
        qCard(mcHeartSvg('full'), 'Heal', 'Full HP', 'act-heal', 'heal'),
        qCard(mcHeartSvg('half'), 'Hurt (4)', '2 hearts', 'act-hurt', 'damage', { amount: 4 }),
        qCard(mcDrumSvg('full'), 'Feed', 'Full food', 'act-feed', 'feed'),
        qCard(iconHtml('refresh'), 'Cleanse', 'Clear buffs', 'act-fx', 'effect', { clear: true }),
        qCard(stroke('<path d="M18 6 6 18M6 6l12 12"/>'), 'Kill', 'Instant KO', 'act-danger', 'kill')
      );
      const modRow = el('div', { class: 'mc-action-grid compact' },
        qCard(iconHtml('shield'), opsSet.has(lowerName) ? 'Deop' : 'Make Op', opsSet.has(lowerName) ? 'Remove admin' : 'Grant admin', 'act-op', opsSet.has(lowerName) ? 'deop' : 'op'),
        qCard(iconHtml('check'), wlSet.has(lowerName) ? 'Unwhitelist' : 'Whitelist', wlSet.has(lowerName) ? 'Remove access' : 'Allow join', 'act-wl', wlSet.has(lowerName) ? 'whitelist-remove' : 'whitelist-add'),
        qCard(iconHtml('warning'), 'Kick', 'Disconnect', 'act-warn', 'kick'),
        qCard(stroke('<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>'), 'Ban', 'Block access', 'act-danger', 'ban')
      );
      cmdPane.append(
        el('div', { class: 'pd-section' },
          el('div', { class: 'pd-section-title' }, 'Vitals & Effects'),
          vitalsRow
        )
      );

      // One-click gamemode pill selector
      const gmIcons = {
        survival: stroke('<path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/>'),
        creative: stroke('<path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/>'),
        adventure: stroke('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>'),
        spectator: stroke('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
      };
      const gmBar = el('div', { class: 'mc-gm-pills' });
      for (const g of ['survival', 'creative', 'adventure', 'spectator']) {
        const b = el('button', {
          class: `mc-gm-pill${curGm === g ? ' active' : ''}`,
          type: 'button',
          disabled: !canCommand,
        },
          el('span', { class: 'mc-gm-ico', html: gmIcons[g] || '' }),
          el('span', {}, prettyMcId(g))
        );
        b.addEventListener('click', () => runPlayerCommand(modal, detail, 'gamemode', { value: g }));
        gmBar.append(b);
      }
      cmdPane.append(
        el('div', { class: 'pd-section' },
          el('div', { class: 'pd-section-title' }, 'Gamemode'),
          gmBar
        ),
        el('div', { class: 'pd-section' },
          el('div', { class: 'pd-section-title' }, 'Access & Moderation'),
          modRow
        )
      );
    }

    const cmds = el('div', { class: 'pd-cmd-grid' });
    const makeForm = (labelTxt, cmdHint, submitLabel, submitCls, onSubmit, ...kids) => {
      const submitBtn = el('button', { class: `btn ${submitCls} btn-sm`, type: 'submit', disabled: !canCommand }, submitLabel);
      return el('form', {
        class: 'pd-cmd-card',
        onSubmit: (e) => { e.preventDefault(); if (canCommand) onSubmit(); },
      },
        el('div', { class: 'pd-cmd-card-head' },
          el('span', { class: 'pd-cmd-card-title' }, labelTxt),
          el('code', { class: 'pd-cmd-tag' }, cmdHint)
        ),
        el('div', { class: 'pd-cmd-card-row' }, ...kids, submitBtn)
      );
    };
    const dmgAmt = inp(2, { type: 'number', min: '0.5', max: '1000', step: '0.5' });
    cmds.append(makeForm('Custom Damage', '/damage', 'Hurt', 'btn-danger-soft',
      () => runPlayerCommand(modal, detail, 'damage', { amount: Number(dmgAmt.value) }),
      field('HP', dmgAmt)));
    const xpAmt = inp(10, { type: 'number', min: '1', max: '100000' });
    const xpMode = el('select', { class: 'select select-sm' }, el('option', { value: 'add' }, 'Add'), el('option', { value: 'set' }, 'Set'));
    const xpUnit = el('select', { class: 'select select-sm' }, el('option', { value: 'levels' }, 'Levels'), el('option', { value: 'points' }, 'Points'));
    cmds.append(makeForm('Experience', '/xp', 'Apply', 'btn-success',
      () => runPlayerCommand(modal, detail, 'xp', { amount: Number(xpAmt.value), mode: xpMode.value, unit: xpUnit.value }),
      field('Amt', xpAmt), field('Mode', xpMode), field('Unit', xpUnit)));
    const tpx = inp(detail.position ? fmtCoord(detail.position.x) : 0, { type: 'number', step: '0.1' });
    const tpy = inp(detail.position ? fmtCoord(detail.position.y) : 64, { type: 'number', step: '0.1' });
    const tpz = inp(detail.position ? fmtCoord(detail.position.z) : 0, { type: 'number', step: '0.1' });
    cmds.append(makeForm('Teleport', '/tp', 'Go', 'btn-secondary',
      () => runPlayerCommand(modal, detail, 'teleport', { x: Number(tpx.value), y: Number(tpy.value), z: Number(tpz.value) }),
      field('X', tpx), field('Y', tpy), field('Z', tpz)));
    const giveItem = inp('minecraft:diamond', { type: 'text', placeholder: 'minecraft:diamond', spellcheck: 'false' });
    const giveCount = inp(1, { type: 'number', min: '1', max: '6400' });
    cmds.append(makeForm('Give Item', '/give', 'Give', 'btn-primary',
      () => runPlayerCommand(modal, detail, 'give', { item: giveItem.value.trim(), count: Number(giveCount.value) }),
      field('Item ID', giveItem), field('Qty', giveCount)));
    const efSel = el('select', { class: 'select select-sm' });
    for (const eName of ['speed', 'haste', 'strength', 'regeneration', 'resistance', 'fire_resistance', 'water_breathing', 'night_vision', 'invisibility', 'jump_boost', 'slow_falling', 'saturation', 'glowing', 'absorption']) {
      efSel.append(el('option', { value: `minecraft:${eName}` }, prettyMcId(eName)));
    }
    const efDur = inp(60, { type: 'number', min: '1', max: '1000000' });
    const efAmp = inp(0, { type: 'number', min: '0', max: '255' });
    cmds.append(makeForm('Status Effect', '/effect', 'Apply', 'btn-secondary',
      () => runPlayerCommand(modal, detail, 'effect', { effect: efSel.value, duration: Number(efDur.value), amplifier: Number(efAmp.value) }),
      field('Effect', efSel), field('Sec', efDur), field('Amp', efAmp)));
    cmdPane.append(
      el('div', { class: 'pd-section' },
        el('div', { class: 'pd-section-title' }, 'Commands'),
        cmds
      )
    );
    panes.controls = cmdPane;

    // Offline NBT editor pane
    if (detail.hasData) {
      const canEdit = detail.canEditNbt;
      const editPane = el('div', { class: 'pd-offline-pane' });
      editPane.append(el('p', { class: 'inline-hint', style: 'margin-top:0' }, canEdit
        ? 'Server is stopped — safe to edit NBT directly. A backup is saved automatically before every write.'
        : 'The server is running. Stop it before editing playerdata offline so online data cannot be overwritten.'));
      const form = el('form', { class: 'pd-edit-form' });
      const fs = el('fieldset', { class: 'pd-fieldset' });
      if (!canEdit) fs.disabled = true;
      const grid = el('div', { class: 'pd-edit-grid' });
      const eGm = el('select', { class: 'select' });
      for (const g of ['survival', 'creative', 'adventure', 'spectator']) eGm.append(el('option', { value: g }, prettyMcId(g)));
      eGm.value = ['survival', 'creative', 'adventure', 'spectator'].includes(curGm) ? curGm : 'survival';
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
        field('Food (0–20)', eFood), field('Saturation', eSat),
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
          if (res && res.detail) renderPlayerDetailModal(modal, res.detail);
          else await loadPlayerDetailModal(modal, detail.uuid, true);
          loadPlayers().catch(() => {});
        } catch (err) {
          reportError(err, 'Could not save playerdata');
        } finally {
          if (saveBtn.isConnected) saveBtn.disabled = false;
        }
      });
      editPane.append(form);
      if (Array.isArray(detail.backups) && detail.backups.length) {
        editPane.append(el('p', { class: 'inline-hint' }, `Safety copies saved: ${detail.backups.length} (latest ${detail.backups[0].at ? fmtDate(detail.backups[0].at) : detail.backups[0].name}).`));
      }
      panes.offline = editPane;
    }

    for (const [id, node] of Object.entries(panes)) {
      node.classList.toggle('hidden', id !== activeTab);
      wrap.append(node);
    }
    document.addEventListener('click', hideMcTooltip, { once: true });
  }

  // ---------------------------------------------------------------------------
  // Shared helpers (clipboard, sparklines, metrics, network addon, settings)
  // ---------------------------------------------------------------------------
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied', 'success', 1800);
    } catch {
      toast('Select and copy manually', 'warn');
    }
  }

  function hasAddon(id) {
    return Array.isArray(state.addons) && state.addons.some((a) => a.id === id && a.enabled);
  }

  function buildSparklineSvg(values, maxVal, color) {
    const W = 240;
    const H = 56;
    const pts = values.length >= 2 ? values : (values.length === 1 ? [values[0], values[0]] : [0, 0]);
    const cap = Math.max(1, maxVal || Math.max(...pts, 1));
    const step = W / Math.max(1, pts.length - 1);
    const coords = pts.map((v, i) => {
      const x = Math.round(i * step * 10) / 10;
      const y = Math.round((H - 4 - (Math.max(0, v) / cap) * (H - 10)) * 10) / 10;
      return `${x},${y}`;
    });
    const line = `M ${coords.join(' L ')}`;
    const area = `${line} L ${W},${H} L 0,${H} Z`;
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${area}" fill="${color}" opacity="0.16"/><path d="${line}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
  }

  async function loadOverviewMetrics(rangeArg) {
    try {
      const range = rangeArg || state.metricsRange || '1h';
      state.metricsRange = range;
      state.metrics = await api('GET', `/api/metrics?range=${encodeURIComponent(range)}`);
      for (const b of $$('#ov-chart-range [data-metrics-range]')) {
        b.classList.toggle('active', b.dataset.metricsRange === range);
      }
      renderOverviewCharts();
    } catch {
      /* optional */
    }
  }

  const CHART_SERIES_META = [
    { key: 'players', label: 'Players', color: '#34d399', unit: '', maxOf: (pts, stats) => Math.max(state.maxPlayers || 20, stats.peakPlayers || 1, 1), get: (p) => Number(p.players) || 0, fmt: (p) => `${p.players || 0} players` },
    { key: 'tps', label: 'TPS', color: '#fbbf24', unit: '', maxOf: () => 20, get: (p) => (typeof p.tps === 'number' ? p.tps : null), fmt: (p) => (typeof p.tps === 'number' ? `${p.tps.toFixed(1)} TPS` : '—') },
    { key: 'memPct', label: 'Memory', color: '#38bdf8', unit: '%', maxOf: () => 100, get: (p) => Number(p.memPct) || 0, fmt: (p) => `${(Number(p.memPct) || 0).toFixed(1)}% RAM` },
    { key: 'cpuPct', label: 'CPU', color: '#a78bfa', unit: '%', maxOf: () => 100, get: (p) => Number(p.cpuPct) || 0, fmt: (p) => `${(Number(p.cpuPct) || 0).toFixed(1)}% CPU` },
  ];

  function renderOverviewCharts() {
    const wrap = $('#ov-charts');
    const legendWrap = $('#ov-chart-legend');
    if (!wrap) return;
    if (!state.chartVisible) state.chartVisible = { players: true, tps: true, memPct: true, cpuPct: true };
    const M = state.metrics;
    const memLimitFallback = Number(state.system && state.system.memory && (state.system.memory.limitBytes || state.system.memory.totalBytes)) || 0;
    const rawPts = (M && Array.isArray(M.points) ? M.points : []).map((p) => {
      if ((!p.memPct || p.memPct <= 0) && p.memUsedBytes > 0 && memLimitFallback > 0) {
        return { ...p, memPct: Math.min(100, Math.round((p.memUsedBytes / memLimitFallback) * 1000) / 10) };
      }
      return p;
    });
    const stats = (M && M.stats) || {};

    if (legendWrap) {
      legendWrap.replaceChildren();
      for (const s of CHART_SERIES_META) {
        const active = state.chartVisible[s.key] !== false;
        const lastPt = [...rawPts].reverse().find((p) => s.get(p) !== null);
        const curText = lastPt ? s.fmt(lastPt).replace(' players', '').replace(' RAM', '').replace(' CPU', '').replace(' TPS', '') : '—';
        const pill = el('button', {
          class: `legend-pill${active ? ' active' : ''}`,
          type: 'button',
          onClick: () => {
            state.chartVisible[s.key] = !active;
            renderOverviewCharts();
          },
        },
          el('span', { class: 'legend-dot', style: `background:${s.color}` }),
          el('span', {}, s.label),
          el('strong', {}, curText)
        );
        legendWrap.append(pill);
      }
    }

    wrap.replaceChildren();
    const W = 900;
    const H = 200;
    const padL = 6;
    const padR = 6;
    const padT = 10;
    const padB = 10;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const pts = rawPts.length >= 2 ? rawPts : (rawPts.length === 1 ? [rawPts[0], { ...rawPts[0], t: rawPts[0].t + 60000 }] : []);
    if (!pts.length) {
      wrap.append(el('div', { class: 'chart-empty' },
        el('span', { class: 'mini-icon', html: iconHtml('overview') }),
        el('strong', {}, 'Waiting for telemetry'),
        el('span', {}, 'Samples are recorded every minute while the server is online.')
      ));
      return;
    }

    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('class', 'combined-chart-svg');
    svg.setAttribute('preserveAspectRatio', 'none');

    const defs = document.createElementNS(ns, 'defs');
    for (const s of CHART_SERIES_META) {
      if (s.key === 'tps') continue;
      const g = document.createElementNS(ns, 'linearGradient');
      g.setAttribute('id', `cg-${s.key}`);
      g.setAttribute('x1', '0'); g.setAttribute('x2', '0');
      g.setAttribute('y1', '0'); g.setAttribute('y2', '1');
      const st1 = document.createElementNS(ns, 'stop');
      st1.setAttribute('offset', '0%');
      st1.setAttribute('stop-color', s.color);
      st1.setAttribute('stop-opacity', '0.18');
      const st2 = document.createElementNS(ns, 'stop');
      st2.setAttribute('offset', '100%');
      st2.setAttribute('stop-color', s.color);
      st2.setAttribute('stop-opacity', '0');
      g.append(st1, st2);
      defs.append(g);
    }
    svg.append(defs);

    const gridSteps = [0, 25, 50, 75, 100];
    for (const pct of gridSteps) {
      const y = padT + plotH - (pct / 100) * plotH;
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', padL);
      line.setAttribute('x2', W - padR);
      line.setAttribute('y1', y);
      line.setAttribute('y2', y);
      line.setAttribute('stroke', 'rgba(255,255,255,0.07)');
      line.setAttribute('stroke-width', '1');
      line.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.append(line);
    }

    const baseLineY = padT + plotH;
    for (const s of CHART_SERIES_META) {
      if (state.chartVisible[s.key] === false) continue;
      const maxV = Math.max(1, s.maxOf(pts, stats));
      let d = '';
      let areaD = '';
      let segStartX = null;
      let lastX = null;
      let pen = false;
      const closeArea = () => {
        if (s.key !== 'tps' && segStartX !== null && lastX !== null) {
          areaD += `L${lastX.toFixed(1)},${baseLineY.toFixed(1)} L${segStartX.toFixed(1)},${baseLineY.toFixed(1)} Z `;
        }
        segStartX = null;
        lastX = null;
      };
      for (let i = 0; i < pts.length; i++) {
        const rawV = s.get(pts[i]);
        if (rawV === null || !Number.isFinite(rawV)) { closeArea(); pen = false; continue; }
        const x = padL + (i / Math.max(1, pts.length - 1)) * plotW;
        const norm = Math.max(0, Math.min(1, rawV / maxV));
        const y = padT + plotH - norm * plotH;
        if (!pen) segStartX = x;
        d += `${pen ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
        areaD += `${pen ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
        lastX = x;
        pen = true;
      }
      closeArea();
      if (!d) continue;
      if (areaD && s.key !== 'tps') {
        const area = document.createElementNS(ns, 'path');
        area.setAttribute('d', areaD.trim());
        area.setAttribute('fill', `url(#cg-${s.key})`);
        svg.append(area);
      }
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d.trim());
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', s.color);
      path.setAttribute('stroke-width', '2.2');
      path.setAttribute('stroke-linejoin', 'round');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.append(path);
    }

    const stage = el('div', { class: 'combined-chart-stage' });
    const guide = el('div', { class: 'chart-hover-line hidden' });
    const dotsLayer = el('div', { class: 'chart-hover-dots hidden' });
    const dotMap = new Map();
    for (const s of CHART_SERIES_META) {
      const dot = el('div', { class: 'chart-hover-dot hidden', style: `background:${s.color}` });
      dotMap.set(s.key, dot);
      dotsLayer.append(dot);
    }
    const tip = el('div', { class: 'combined-chart-tooltip hidden' });
    stage.append(svg, guide, dotsLayer, tip);

    stage.addEventListener('pointermove', (e) => {
      const rect = stage.getBoundingClientRect();
      if (!rect.width) return;
      const rel = ((e.clientX - rect.left) / rect.width);
      const frac = Math.max(0, Math.min(1, (rel * W - padL) / plotW));
      const idx = Math.round(frac * (pts.length - 1));
      const pt = pts[idx];
      const xPct = ((padL + (idx / Math.max(1, pts.length - 1)) * plotW) / W) * 100;
      guide.style.left = `${xPct}%`;
      guide.style.top = `${(padT / H) * 100}%`;
      guide.style.bottom = `${(padB / H) * 100}%`;
      guide.classList.remove('hidden');
      dotsLayer.classList.remove('hidden');

      for (const s of CHART_SERIES_META) {
        const dot = dotMap.get(s.key);
        const rawV = state.chartVisible[s.key] !== false ? s.get(pt) : null;
        if (rawV === null || !Number.isFinite(rawV)) {
          dot.classList.add('hidden');
          continue;
        }
        const maxV = Math.max(1, s.maxOf(pts, stats));
        const norm = Math.max(0, Math.min(1, rawV / maxV));
        const yPct = ((padT + plotH - norm * plotH) / H) * 100;
        dot.style.left = `${xPct}%`;
        dot.style.top = `${yPct}%`;
        dot.classList.remove('hidden');
      }

      tip.replaceChildren(
        el('div', { class: 'ctt-time' }, new Date(pt.t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })),
        ...CHART_SERIES_META.filter((s) => state.chartVisible[s.key] !== false).map((s) =>
          el('div', { class: 'ctt-row' },
            el('span', { class: 'legend-dot', style: `background:${s.color}` }),
            el('span', { class: 'ctt-lbl' }, s.label),
            el('strong', {}, s.fmt(pt))
          )
        )
      );
      if (xPct > 55) {
        tip.style.left = `${Math.max(4, xPct - 2)}%`;
        tip.style.transform = 'translateX(-100%)';
      } else {
        tip.style.left = `${Math.min(96, xPct + 2)}%`;
        tip.style.transform = 'none';
      }
      tip.classList.remove('hidden');
    });
    stage.addEventListener('pointerleave', () => {
      guide.classList.add('hidden');
      dotsLayer.classList.add('hidden');
      tip.classList.add('hidden');
    });

    const yAxis = el('div', { class: 'chart-y-axis', 'aria-hidden': 'true' },
      ...[100, 75, 50, 25, 0].map((pct) => el('span', {}, `${pct}%`))
    );
    const timeIdxs = [...new Set([0, Math.floor((pts.length - 1) / 2), pts.length - 1])];
    const xAxis = el('div', { class: 'chart-x-axis', 'aria-hidden': 'true' },
      ...timeIdxs.map((ti) => el('span', {}, new Date(pts[ti].t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })))
    );
    wrap.append(el('div', { class: 'combined-chart-grid' }, yAxis, stage), xAxis);
  }

  async function loadNetworkView() {
    const infoBox = $('#net-direct-info');
    const addonBadge = $('#net-addon-badge');
    const addonMount = $('#net-addon-mount');
    const noAddonCard = $('#net-no-addon-card');
    try {
      state.networkInfo = await api('GET', '/api/network/info');
    } catch {
      state.networkInfo = null;
    }
    const info = state.networkInfo || {};
    const port = info.hostPort || info.serverPort || 25565;
    const host = location.hostname || 'localhost';
    const addr = `${host}:${port}`;
    if (infoBox) {
      infoBox.replaceChildren(
        el('div', { class: 'info-row' }, el('span', { class: 'info-label' }, 'Game address'),
          el('span', { class: 'info-value mono' }, addr, ' ', btn('Copy', 'btn btn-ghost btn-sm', { icon: 'copy', onClick: () => copyText(addr) }))),
        el('div', { class: 'info-row' }, el('span', { class: 'info-label' }, 'Server port (container)'), el('span', { class: 'info-value mono' }, String(info.serverPort || 25565))),
        el('div', { class: 'info-row' }, el('span', { class: 'info-label' }, 'Exposed host port'), el('span', { class: 'info-value mono' }, String(port)))
      );
    }

    const playitEnabled = hasAddon('playit');
    if (addonBadge) {
      addonBadge.textContent = playitEnabled ? 'Playit addon active' : 'Port forwarding';
      addonBadge.className = `badge ${playitEnabled ? 'badge-success' : 'badge-muted'}`;
    }
    if (noAddonCard) noAddonCard.classList.toggle('hidden', playitEnabled);
    if (!addonMount) return;
    if (!playitEnabled) {
      if (state.addonInstances.playit && state.addonInstances.playit.destroy) {
        state.addonInstances.playit.destroy();
        delete state.addonInstances.playit;
      }
      addonMount.replaceChildren();
      return;
    }
    const addon = window.__OBS_ADDONS__ && window.__OBS_ADDONS__.playit;
    if (!addon) {
      addonMount.replaceChildren(el('div', { class: 'card glass' }, el('div', { class: 'muted-empty' }, 'Loading Playit.gg addon…')));
      return;
    }
    if (!state.addonInstances.playit) {
      state.addonInstances.playit = addon.mount(addonMount, {
        el, btn, api, openModal, confirmDialog, toast, reportError, iconHtml, fmtDate, copyText,
      });
    } else if (state.addonInstances.playit.refresh) {
      state.addonInstances.playit.refresh();
    }
  }

  function switchSettingsTab(tab) {
    if (tab === 'storage') {
      setView('backups');
      return;
    }
    const valid = ['server', 'schedules', 'addons'].includes(tab) ? tab : 'server';
    state.settingsTab = valid;
    if (state.view === 'settings') updateLocationHash('settings', valid);
    for (const b of $$('[data-settings-tab]')) b.classList.toggle('active', b.dataset.settingsTab === valid);
    for (const name of ['server', 'schedules', 'addons']) {
      const pane = $(`#settings-pane-${name}`);
      if (pane) pane.classList.toggle('hidden', name !== valid);
    }
    if (valid === 'server') {
      if (!isConfigDirty()) loadConfig();
    } else if (valid === 'schedules') loadSchedules();
    else renderSettingsAddons();
  }

  async function loadSchedules() {
    const swSeq = state.switchSeq;
    try {
      const res = await api('GET', '/api/schedules');
      if (swSeq !== state.switchSeq) return;
      state.schedules = (res && Array.isArray(res.tasks)) ? res.tasks : [];
      renderSchedules();
    } catch (err) {
      if (swSeq === state.switchSeq) reportError(err, 'Could not load scheduled tasks');
    }
  }

  function renderSchedules() {
    const list = $('#sched-list');
    if (!list) return;
    list.replaceChildren();
    const tasks = state.schedules || [];
    if (!tasks.length) {
      list.append(el('div', { class: 'empty-state' },
        el('h3', {}, 'No scheduled tasks yet'),
        el('p', {}, 'Add an automated restart (with optional wait-until-empty) or recurring console command.')
      ));
      return;
    }
    for (const t of tasks) {
      const when = t.mode === 'daily' ? `Daily at ${t.dailyTime}` : `Every ${t.intervalMinutes}m`;
      const meta = [when];
      if (t.type === 'restart' && t.waitUntilEmpty) meta.push('Waits until empty');
      if (t.waitingForEmpty) meta.push('Waiting for players to leave…');
      else if (t.enabled && t.nextRunAt) meta.push(`Next: ${fmtDateTime(t.nextRunAt)}`);
      if (t.lastResult) meta.push(t.lastResult);

      const toggle = el('input', { type: 'checkbox', checked: Boolean(t.enabled) });
      toggle.addEventListener('change', async () => {
        try {
          const res = await api('PUT', `/api/schedules/${encodeURIComponent(t.id)}`, { enabled: toggle.checked });
          state.schedules = res.tasks || [];
          renderSchedules();
        } catch (err) {
          toggle.checked = !toggle.checked;
          reportError(err, 'Could not update task');
        }
      });

      list.append(el('div', { class: `sched-row${t.waitingForEmpty ? ' is-waiting' : ''}` },
        el('div', { class: 'sched-main' },
          el('div', { class: 'sched-title-row' },
            el('span', { class: `badge ${t.type === 'restart' ? 'badge-warn' : 'badge-info'}` }, t.type === 'restart' ? 'Restart' : 'Command'),
            el('strong', {}, t.name),
            t.waitingForEmpty ? el('span', { class: 'badge badge-live' }, 'Waiting') : null
          ),
          t.type === 'command' ? el('div', { class: 'mono sched-cmd' }, `/${t.command}`) : null,
          el('div', { class: 'inline-hint', style: 'margin:3px 0 0' }, meta.join(' · '))
        ),
        el('div', { class: 'sched-actions' },
          el('label', { class: 'switch switch-sm', title: t.enabled ? 'Enabled' : 'Disabled' }, toggle, el('span', { class: 'switch-slider' })),
          btn('Run now', 'btn btn-secondary btn-sm', { onClick: async () => {
            try {
              const res = await api('POST', `/api/schedules/${encodeURIComponent(t.id)}/run`, {});
              state.schedules = res.tasks || [];
              renderSchedules();
              toast(res.result || 'Task triggered', res.ok ? 'success' : 'warn');
            } catch (err) { reportError(err, 'Could not run task'); }
          } }),
          btn('Edit', 'btn btn-ghost btn-sm', { onClick: () => openScheduleModal(t) }),
          btn('Delete', 'btn btn-danger-soft btn-sm', { onClick: async () => {
            try {
              const res = await api('DELETE', `/api/schedules/${encodeURIComponent(t.id)}`);
              state.schedules = res.tasks || [];
              renderSchedules();
              toast('Task deleted', 'info');
            } catch (err) { reportError(err, 'Could not delete task'); }
          } })
        )
      ));
    }
  }

  function openScheduleModal(existing = null) {
    const isEdit = Boolean(existing);
    const nameIn = el('input', { class: 'input', type: 'text', maxlength: '60', value: existing ? existing.name : '', placeholder: 'e.g. Nightly restart' });
    const typeSel = el('select', { class: 'select' },
      el('option', { value: 'restart' }, 'Restart server'),
      el('option', { value: 'command' }, 'Run console command')
    );
    typeSel.value = existing ? existing.type : 'restart';
    const modeSel = el('select', { class: 'select' },
      el('option', { value: 'daily' }, 'Daily at time'),
      el('option', { value: 'interval' }, 'Every N minutes')
    );
    modeSel.value = existing ? existing.mode : 'daily';
    const timeIn = el('input', { class: 'input', type: 'time', value: existing ? existing.dailyTime : '04:00' });
    const intIn = el('input', { class: 'input', type: 'number', min: '5', max: '10080', value: String(existing ? existing.intervalMinutes : 360) });
    const cmdIn = el('input', { class: 'input mono', type: 'text', maxlength: '300', value: existing ? existing.command : 'say Server check-in!', placeholder: 'say Hello players! or save-all' });
    const waitCb = el('input', { type: 'checkbox', checked: existing ? Boolean(existing.waitUntilEmpty) : true });
    const annCb = el('input', { type: 'checkbox', checked: existing ? Boolean(existing.announceRestart) : true });

    const cmdWrap = el('label', { class: 'field' }, el('span', {}, 'Console command'), cmdIn);
    const restartOpts = el('div', { class: 'stack-xs' },
      el('label', { class: 'check-inline' }, waitCb, el('span', {}, 'Wait until empty (delay restart while players are online)')),
      el('label', { class: 'check-inline' }, annCb, el('span', {}, 'Broadcast 10-second warning when players are online'))
    );
    const timeWrap = el('label', { class: 'field' }, el('span', {}, 'Time (24h container time)'), timeIn);
    const intWrap = el('label', { class: 'field' }, el('span', {}, 'Interval (minutes, min 5)'), intIn);

    const syncVis = () => {
      const isCmd = typeSel.value === 'command';
      cmdWrap.classList.toggle('hidden', !isCmd);
      restartOpts.classList.toggle('hidden', isCmd);
      timeWrap.classList.toggle('hidden', modeSel.value !== 'daily');
      intWrap.classList.toggle('hidden', modeSel.value !== 'interval');
    };
    typeSel.addEventListener('change', syncVis);
    modeSel.addEventListener('change', syncVis);
    syncVis();

    openModal({
      title: isEdit ? 'Edit Scheduled Task' : 'New Scheduled Task',
      subtitle: 'Runs automatically on this server while the panel is online',
      body: el('div', { class: 'stack-sm' },
        el('label', { class: 'field' }, el('span', {}, 'Task name'), nameIn),
        el('div', { class: 'form-grid' },
          el('label', { class: 'field' }, el('span', {}, 'Action'), typeSel),
          el('label', { class: 'field' }, el('span', {}, 'Schedule mode'), modeSel)
        ),
        timeWrap,
        intWrap,
        cmdWrap,
        restartOpts
      ),
      actions: [
        { label: 'Cancel', class: 'btn btn-ghost' },
        {
          label: isEdit ? 'Save task' : 'Create task',
          class: 'btn btn-primary',
          icon: 'check',
          onClick: async () => {
            const payload = {
              name: nameIn.value.trim(),
              type: typeSel.value,
              mode: modeSel.value,
              dailyTime: timeIn.value || '04:00',
              intervalMinutes: Number(intIn.value) || 360,
              command: cmdIn.value.trim(),
              waitUntilEmpty: waitCb.checked,
              announceRestart: annCb.checked,
              enabled: existing ? existing.enabled : true,
            };
            const res = isEdit
              ? await api('PUT', `/api/schedules/${encodeURIComponent(existing.id)}`, payload)
              : await api('POST', '/api/schedules', payload);
            state.schedules = res.tasks || [];
            renderSchedules();
            toast(isEdit ? 'Task updated' : 'Task created', 'success');
          },
        },
      ],
    });
  }

  function renderSettingsAddons() {
    const list = $('#settings-addons-list');
    const info = $('#settings-panel-info');
    if (list) {
      list.replaceChildren();
      const addons = Array.isArray(state.addons) ? state.addons : [];
      if (!addons.length) {
        list.append(el('div', { class: 'info-row' },
          el('span', { class: 'info-label' }, 'Playit.gg Tunnels'),
          el('span', { class: 'badge badge-muted' }, 'Not installed')
        ));
      } else {
        for (const a of addons) {
          list.append(el('div', { class: 'info-row' },
            el('div', {},
              el('strong', { style: 'font-size:0.86rem' }, `${a.name} v${a.version}`),
              el('div', { class: 'inline-hint', style: 'margin:2px 0 0' }, a.description)
            ),
            el('span', { class: `badge ${a.enabled ? 'badge-success' : 'badge-warn'}` }, a.enabled ? 'Active' : 'Disabled')
          ));
        }
      }
    }
    if (info) {
      info.replaceChildren(
        el('div', { class: 'info-row' }, el('span', { class: 'info-label' }, 'Panel version'), el('span', { class: 'info-value mono' }, `v${state.panelVersion || '3.0.0'}`)),
        el('div', { class: 'info-row' }, el('span', { class: 'info-label' }, 'Settings scope'), el('span', { class: 'info-value' }, 'Isolated per server')),
        el('div', { class: 'info-row' }, el('span', { class: 'info-label' }, 'Addons mode'), el('span', { class: 'info-value' }, hasAddon('playit') ? 'Playit.gg addon enabled' : 'Core (no tunnel addon)'))
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Multi-server management
  // ---------------------------------------------------------------------------
  function serverPanelUrl(s) {
    if (!s) return null;
    if (s.isCurrent) return location.origin;
    if (s.panelUrl) {
      try {
        const u = new URL(s.panelUrl, location.origin);
        if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
      } catch { /* ignore unsafe URL */ }
    }
    if (s.panelPort) {
      const proto = location.protocol === 'https:' ? 'https:' : 'http:';
      const host = location.hostname || 'localhost';
      return `${proto}//${host}:${s.panelPort}`;
    }
    return null;
  }

  async function loadServers() {
    if (state.serversLoading) return;
    state.serversLoading = true;
    try {
      const data = await api('GET', '/api/servers');
      state.servers = data;
      renderServersView();
    } catch (err) {
      state.servers = { dockerAvailable: false, servers: [], error: err.message || 'Could not load servers' };
      renderServersView();
      if (state.view === 'servers') reportError(err, 'Failed to load servers');
    } finally {
      state.serversLoading = false;
    }
  }

  function confirmRemoteServerAction(s, action) {
    const label = s.displayName || s.defaultName || s.pairId;
    const title = action === 'start' ? `Start ${label}?` : action === 'stop' ? `Stop ${label}?` : `Restart ${label}?`;
    const message = action === 'start'
      ? 'Starts this server container on demand.'
      : action === 'stop'
        ? 'Stops this server container and its paired playit agent cleanly.'
        : 'Restarts this server container briefly.';
    confirmDialog({
      title,
      message,
      confirmLabel: action === 'start' ? 'Start' : action === 'stop' ? 'Stop' : 'Restart',
      confirmClass: action === 'stop' ? 'btn-danger' : action === 'start' ? 'btn-success' : 'btn-secondary',
      onConfirm: async () => {
        const res = await api('POST', `/api/servers/${encodeURIComponent(s.pairId)}/${action}`, {});
        toast(res && res.ok ? `${label}: ${action} complete` : `${label}: ${action} requested`, 'success');
        await loadServers();
        if (s.pairId === state.activeServerId) {
          if (action === 'stop') { state.activeConnState = 'offline'; updateFleetAuthGate(); }
          else selectServer(s.pairId, state.view);
        }
      },
    });
  }

  function openCreateServerWizard() {
    const nameIn = el('input', { class: 'input', type: 'text', maxlength: '48', placeholder: 'e.g. Survival SMP' });
    const idIn = el('input', { class: 'input', type: 'text', maxlength: '40', placeholder: 'e.g. survival-smp' });
    nameIn.addEventListener('input', () => {
      if (!idIn.dataset.touched) idIn.value = nameIn.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    });
    idIn.addEventListener('input', () => { idIn.dataset.touched = '1'; });

    const srvList = (state.servers && Array.isArray(state.servers.servers)) ? state.servers.servers : [];
    const templateSel = el('select', { class: 'select' },
      el('option', { value: 'fresh' }, 'Fresh server (choose loader & MC version after)'),
      el('option', { value: 'clone', disabled: srvList.length === 0 }, srvList.length ? 'Clone from existing server' : 'Clone from existing server (none available)'),
      el('option', { value: 'modpack' }, 'Modrinth Modpack starter')
    );
    const cloneSel = el('select', { class: 'select hidden', disabled: srvList.length === 0 });
    for (const s of srvList) cloneSel.append(el('option', { value: s.pairId }, s.displayName || s.pairId));
    templateSel.addEventListener('change', () => { cloneSel.classList.toggle('hidden', templateSel.value !== 'clone'); });

    const memIn = el('input', { class: 'input', type: 'number', min: '1024', max: '32768', step: '512', value: '4096' });
    const cpuIn = el('input', { class: 'input', type: 'number', min: '0', max: '16', step: '0.5', value: '2' });
    const ramPresets = el('div', { class: 'dial-presets' },
      ...[2, 4, 6, 8].map((gb) => btn(`${gb} GB`, 'dial-preset-btn', { onClick: () => { memIn.value = String(gb * 1024); } }))
    );
    const pubCb = el('input', { type: 'checkbox', checked: true });
    const wakeCb = el('input', { type: 'checkbox', checked: true });

    const body = el('div', { class: 'stack-sm' },
      el('div', { class: 'form-grid' },
        el('label', { class: 'field' }, el('span', {}, 'Display name'), nameIn),
        el('label', { class: 'field' }, el('span', {}, 'Container / Server ID'), idIn)
      ),
      el('label', { class: 'field' }, el('span', {}, 'Starting template'), templateSel),
      cloneSel,
      ramPresets,
      el('div', { class: 'form-grid' },
        el('label', { class: 'field' }, el('span', {}, 'Memory limit (MB)'), memIn),
        el('label', { class: 'field' }, el('span', {}, 'CPU cores (0 = unlimited)'), cpuIn)
      ),
      el('label', { class: 'check-inline' }, pubCb, el('span', {}, 'Publish host ports automatically (MC & Panel)')),
      el('label', { class: 'check-inline' }, wakeCb, el('span', {}, 'Enable Wake-on-Connect sleep proxy by default'))
    );

    openModal({
      title: 'Create New Server',
      subtitle: 'Creates a new Minecraft server on this host',
      body,
      actions: [
        { label: 'Cancel', class: 'btn btn-ghost' },
        {
          label: 'Create Server',
          class: 'btn btn-primary',
          icon: 'plus',
          onClick: async () => {
            const pairId = idIn.value.trim();
            const name = nameIn.value.trim() || pairId;
            if (!pairId) throw new Error('Enter a valid server name/ID');
            if (templateSel.value === 'clone' && !cloneSel.value) throw new Error('Select a server to clone');
            const res = await api('POST', '/api/servers/create', {
              pairId,
              name,
              memoryMb: Number(memIn.value) || 4096,
              cpuCores: Number(cpuIn.value) || 0,
              publishPorts: pubCb.checked,
              wakeOnConnect: wakeCb.checked,
              cloneFrom: templateSel.value === 'clone' ? cloneSel.value : undefined,
            });
            toast(`Created ${res.displayName}${res.panelPort ? ` (Panel :${res.panelPort})` : ''}`, 'success', 5000);
            await loadServers();
            if (templateSel.value === 'modpack') {
              const typeSel = $('#mod-type');
              if (typeSel) typeSel.value = 'modpack';
              await selectServer(res.pairId, 'mods');
            }
          },
        },
      ],
    });
  }

  function confirmStopOtherServers() {
    const list = (state.servers && Array.isArray(state.servers.servers)) ? state.servers.servers : [];
    const count = list.filter((s) => !s.isCurrent && s.running).length;
    if (!count) return;
    confirmDialog({
      title: `Stop ${count} other server${count === 1 ? '' : 's'}?`,
      message: 'Stops all running sibling containers and their paired Playit agents. World data stays untouched.',
      confirmLabel: 'Stop others',
      confirmClass: 'btn-danger',
      onConfirm: async () => {
        const res = await api('POST', '/api/servers/stop-others', {});
        const n = (res && Array.isArray(res.stopped)) ? res.stopped.length : 0;
        toast(`Stopped ${n} server container${n === 1 ? '' : 's'}.`, 'success');
        if (isRemoteSelected()) {
          state.activeServerId = state.currentPairId;
          state.activeConnState = 'local';
          state.remoteAuthNeeded = false;
          try { localStorage.setItem(activeStorageKey(), state.currentPairId); } catch { /* ignore */ }
        }
        await loadServers();
      },
    });
  }

  function confirmCleanupOrphans() {
    const orphans = (state.servers && Array.isArray(state.servers.orphans)) ? state.servers.orphans : [];
    if (!orphans.length) return;
    confirmDialog({
      title: `Clean up ${orphans.length} leftover container${orphans.length === 1 ? '' : 's'}?`,
      message: 'Stops and removes orphaned Playit/helper containers whose parent server is stopped or removed. No world data is deleted.',
      confirmLabel: 'Clean up',
      confirmClass: 'btn-danger',
      onConfirm: async () => {
        const res = await api('POST', '/api/servers/cleanup', {});
        const n = (res && Array.isArray(res.removed)) ? res.removed.length : 0;
        toast(`Removed ${n} leftover container${n === 1 ? '' : 's'}.`, 'success');
        await loadServers();
      },
    });
  }

  function confirmRemoveContainer(s) {
    const label = s.displayName || s.defaultName || s.pairId;
    confirmDialog({
      title: `Remove container ${label}?`,
      message: 'Removes this stopped container and any paired helper container. Your world files and backups on disk are NOT deleted.',
      confirmLabel: 'Remove container',
      confirmClass: 'btn-danger',
      onConfirm: async () => {
        await api('DELETE', `/api/servers/${encodeURIComponent(s.pairId)}`);
        toast(`Removed container ${label}.`, 'success');
        if (state.activeServerId === s.pairId) {
          state.activeServerId = state.currentPairId;
          try { localStorage.setItem(activeStorageKey(), state.currentPairId); } catch { /* ignore */ }
        }
        await loadServers();
      },
    });
  }

  function openRenameServerModal(s) {
    const input = el('input', {
      class: 'input',
      type: 'text',
      maxlength: '60',
      value: s.customName ? (s.displayName || '') : '',
      placeholder: s.defaultName || s.pairId,
      spellcheck: 'false',
    });
    const saveName = async () => {
      const name = input.value.trim();
      await api('PUT', '/api/servers/names', { pairId: s.pairId, name });
      toast(name ? `Renamed to ${name}` : `Reset name to ${s.defaultName || s.pairId}`, 'success');
      await loadServers();
    };
    const body = el('div', { class: 'stack-sm' },
      el('label', { class: 'field' }, el('span', {}, 'Display name'), input),
      el('p', { class: 'inline-hint', style: 'margin-top:0' }, 'Leave blank to reset to the container default name.')
    );
    const modal = openModal({
      title: `Rename ${s.displayName || s.pairId}`,
      subtitle: `Server ID: ${s.pairId}`,
      body,
      actions: [
        { label: 'Cancel', class: 'btn btn-ghost' },
        { label: 'Save name', class: 'btn btn-primary', icon: 'check', onClick: saveName },
      ],
    });
    input.addEventListener('keydown', async (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        try {
          await saveName();
          if (modal && modal.close) modal.close();
        } catch (err) {
          reportError(err, 'Could not rename server');
        }
      }
    });
    setTimeout(() => input.focus(), 40);
  }

  function renderServersView() {
    const list = $('#servers-list');
    const empty = $('#servers-empty');
    const warning = $('#servers-warning');
    const warningText = $('#servers-warning-text');
    const badge = $('#servers-count-badge');
    const stopOthersBtn = $('#servers-stop-others');
    const capCard = $('#fleet-capacity-card');
    const capSub = $('#fleet-capacity-sub');
    const capPct = $('#fleet-capacity-pct');
    const capBar = $('#fleet-capacity-bar');
    const capLegend = $('#fleet-capacity-legend');
    const orphansCard = $('#fleet-orphans-card');
    const orphansList = $('#fleet-orphans-list');

    updateServerContextChrome();
    if (!list) return;
    const data = state.servers;
    if (!data) {
      list.replaceChildren(el('div', { class: 'muted-empty' }, 'Loading servers…'));
      if (empty) empty.classList.add('hidden');
      if (warning) warning.classList.add('hidden');
      if (capCard) capCard.classList.add('hidden');
      if (orphansCard) orphansCard.classList.add('hidden');
      if (badge) badge.textContent = 'Loading';
      return;
    }

    const servers = Array.isArray(data.servers) ? data.servers : [];
    const orphans = Array.isArray(data.orphans) ? data.orphans : [];
    const runningSiblings = servers.filter((s) => !s.isCurrent && s.running).length;
    if (stopOthersBtn) {
      stopOthersBtn.classList.toggle('hidden', runningSiblings === 0);
      const span = stopOthersBtn.querySelector('span:last-child');
      if (span) span.textContent = `Stop ${runningSiblings} other${runningSiblings === 1 ? '' : 's'}`;
    }

    const fleet = data.fleet || {
      total: servers.length,
      running: servers.filter((s) => s.running).length,
      stopped: servers.filter((s) => !s.running).length,
      mcOnline: servers.filter((s) => s.mc && s.mc.online).length,
      playersOnline: servers.reduce((sum, s) => sum + ((s.mc && s.mc.playersOnline) || 0), 0),
      playersMax: servers.reduce((sum, s) => sum + ((s.mc && s.mc.online && s.mc.playersMax) || 0), 0),
      avgLatencyMs: null,
    };

    const fleetBox = $('#fleet-stats');
    if (fleetBox) {
      fleetBox.replaceChildren(
        el('div', { class: 'metric glass' },
          el('div', { class: 'metric-head' }, el('span', { class: 'metric-label' }, 'Servers'), el('span', { class: 'metric-icon', html: iconHtml('servers') })),
          el('div', { class: 'metric-value' }, el('span', {}, String(fleet.running)), el('span', { class: 'metric-dim' }, ` / ${fleet.total}`)),
          el('div', { class: 'metric-sub' }, fleet.stopped ? `${fleet.stopped} stopped` : 'All containers running')
        ),
        el('div', { class: 'metric glass' },
          el('div', { class: 'metric-head' }, el('span', { class: 'metric-label' }, 'MC online'), el('span', { class: 'metric-icon', html: iconHtml('cube') })),
          el('div', { class: 'metric-value' }, el('span', {}, String(fleet.mcOnline)), el('span', { class: 'metric-dim' }, ` / ${fleet.total}`)),
          el('div', { class: 'metric-sub' }, fleet.mcOnline ? 'Accepting players' : 'No game servers ready')
        ),
        el('div', { class: 'metric glass' },
          el('div', { class: 'metric-head' }, el('span', { class: 'metric-label' }, 'Players'), el('span', { class: 'metric-icon', html: iconHtml('players') })),
          el('div', { class: 'metric-value' }, el('span', {}, String(fleet.playersOnline)), el('span', { class: 'metric-dim' }, fleet.playersMax ? ` / ${fleet.playersMax}` : '')),
          el('div', { class: 'metric-sub' }, fleet.playersOnline ? 'Online right now' : 'Empty')
        ),
        el('div', { class: 'metric glass' },
          el('div', { class: 'metric-head' }, el('span', { class: 'metric-label' }, 'Avg ping'), el('span', { class: 'metric-icon', html: iconHtml('network') })),
          el('div', { class: 'metric-value' }, el('span', {}, fleet.avgLatencyMs !== null && fleet.avgLatencyMs !== undefined ? `${fleet.avgLatencyMs}ms` : '—')),
          el('div', { class: 'metric-sub' }, fleet.mcOnline > 0 ? 'Across online servers' : 'No online servers')
        )
      );
    }

    // Fleet capacity strip
    if (capCard && capBar && capPct && capSub && capLegend) {
      const showCap = fleet.mcOnline > 0 && fleet.playersMax > 0;
      capCard.classList.toggle('hidden', !showCap);
      if (showCap) {
        const pct = Math.min(100, Math.round((fleet.playersOnline / fleet.playersMax) * 100));
        capSub.textContent = `${fleet.playersOnline} of ${fleet.playersMax} slots used across ${fleet.mcOnline} online server${fleet.mcOnline === 1 ? '' : 's'}`;
        capPct.textContent = `${pct}%`;
        capBar.style.width = `${pct}%`;
        capLegend.replaceChildren();
        for (const s of servers.filter((x) => x.mc && x.mc.online)) {
          capLegend.append(el('span', { class: 'fleet-legend-item' },
            el('span', { class: 'status-dot state-running' }),
            el('span', {}, s.displayName || s.pairId),
            el('strong', {}, `${s.mc.playersOnline}/${s.mc.playersMax}`)
          ));
        }
      }
    }

    // Leftover orphan helper banner
    if (orphansCard && orphansList) {
      orphansCard.classList.toggle('hidden', orphans.length === 0);
      if (orphans.length) {
        orphansList.replaceChildren();
        for (const o of orphans) {
          orphansList.append(el('span', { class: 'orphan-chip' },
            o.name,
            el('span', {}, `· ${o.reason}`)
          ));
        }
      }
    }

    if (badge) badge.textContent = `${servers.length} server${servers.length === 1 ? '' : 's'}`;
    const hasWarning = Boolean(data.error) || data.dockerAvailable === false;
    if (warning) warning.classList.toggle('hidden', !hasWarning);
    if (warningText && hasWarning) {
      warningText.textContent = data.error || 'Docker API unavailable. Check DOCKER_HOST.';
    }
    if (empty) empty.classList.toggle('hidden', servers.length > 0 || hasWarning);
    list.replaceChildren();

    for (const s of servers) {
      const mc = s.mc;
      const isSelected = s.pairId === state.activeServerId;
      const conn = s.isCurrent ? 'local' : (!s.running ? 'offline' : (s.connectionState === 'connected' ? 'connected' : 'auth_required'));
      const dotClass = mc && mc.online ? 'state-running' : s.running ? 'state-starting' : 'state-stopped';
      const canOpen = Boolean(s.running || s.isCurrent);
      const card = el('div', {
        class: `srv-card${isSelected ? ' is-selected' : ''}${!s.running ? ' is-offline' : ''}${canOpen ? ' is-clickable' : ''}`,
        role: canOpen ? 'button' : null,
        tabindex: canOpen ? '0' : null,
        title: canOpen ? (conn === 'auth_required' ? `Click to connect to ${s.displayName || s.pairId}` : `Click to open ${s.displayName || s.pairId}`) : 'Container is stopped — start it first',
      });
      if (canOpen) {
        card.addEventListener('click', (e) => {
          if (e.target && e.target.closest('button, a, input, select')) return;
          selectServer(s.pairId, 'overview');
        });
        card.addEventListener('keydown', (e) => {
          if (e.target !== card) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectServer(s.pairId, 'overview');
          }
        });
      }

      const badges = el('div', { class: 'srv-card-badges' });
      if (conn === 'local') badges.append(el('span', { class: 'badge badge-info' }, 'Local'));
      else if (conn === 'connected') badges.append(el('span', { class: 'badge badge-success' }, s.sso ? 'SSO' : 'Connected'));
      else if (conn === 'auth_required') badges.append(el('span', { class: 'badge badge-warn' }, 'Sign in'));
      else badges.append(el('span', { class: 'badge badge-muted' }, 'Stopped'));

      if (Array.isArray(s.addons) && s.addons.includes('playit')) {
        badges.append(el('span', { class: 'badge badge-accent' }, 'Playit'));
      }

      const mcEntryTop = el('div', { class: 'mc-srv-row' },
        renderServerIcon(s),
        el('div', { class: 'mc-srv-body' },
          el('div', { class: 'mc-srv-head' },
            el('div', { class: 'mc-srv-title-wrap' },
              el('span', { class: `status-dot ${dotClass}` }),
              el('span', { class: 'srv-card-name', title: s.displayName || s.pairId }, s.displayName || s.defaultName || s.pairId),
              badges
            ),
            el('div', { class: 'mc-srv-right' },
              el('span', { class: 'mc-srv-players' }, mc && mc.online ? `${mc.playersOnline}/${mc.playersMax}` : (s.running ? '…' : '—')),
              renderMcPingBars(mc, s.running)
            )
          ),
          el('div', { class: 'mc-srv-motd', title: (mc && mc.motd) || s.containerName || '' },
            (mc && (mc.motdRaw || mc.motd))
              ? renderMcMotd(mc.motdRaw || mc.motd)
              : (s.running ? 'Server starting up…' : `${s.containerName || s.pairId} — container stopped`)
          ),
          el('div', { class: 'srv-meta' },
            s.running && (s.uptimeMs > 0 || (s.statusText && /^Up\b/i.test(s.statusText)))
              ? el('span', { class: 'srv-uptime-badge', title: s.statusText || 'Uptime' },
                  el('span', { class: 'mini-icon', html: iconHtml('clock') }),
                  s.uptimeMs > 0 ? fmtDuration(s.uptimeMs) : s.statusText.replace(/^Up\s+/i, ''))
              : null,
            s.gamePort ? el('span', { class: 'srv-port' }, `MC :${s.gamePort}`) : null,
            s.internalIp ? el('span', { class: 'srv-port' }, s.internalIp) : null,
            mc && mc.versionName ? el('span', { class: 'srv-port' }, mc.versionName) : null,
            mc && Number.isFinite(mc.latencyMs) ? el('span', { class: 'srv-port' }, `${mc.latencyMs}ms`) : null,
            mc && Number.isFinite(mc.tps) ? el('span', { class: 'srv-port' }, `${mc.tps.toFixed(1)} TPS`) : null
          )
        )
      );

      const actions = el('div', { class: 'srv-actions' });
      const stopAct = (fn) => (e) => { e.stopPropagation(); fn(); };
      const confirmLocalHubAction = (action) => {
        if (state.activeServerId === s.pairId) return confirmServerAction(action);
        const label = action === 'start' ? 'Start' : action === 'restart' ? 'Restart' : 'Stop';
        const doLocal = async () => {
          const r = await fetch(`/api/server/${action}`, {
            method: 'POST', credentials: 'same-origin',
            headers: { 'X-CSRF-Token': state.csrf },
          });
          if (!r.ok) {
            const j = await r.json().catch(() => ({}));
            throw new Error(j.error || `HTTP ${r.status}`);
          }
          toast(`${label} sent to ${s.displayName || s.pairId}`, 'success');
          await loadServers();
        };
        if (action === 'start') return doLocal().catch((err) => reportError(err, 'Could not start server'));
        confirmDialog({
          title: `${label} ${s.displayName || s.pairId}?`,
          message: action === 'stop'
            ? 'Saves the world and stops the Minecraft server process on this hub.'
            : 'Saves the world and restarts the Minecraft server process on this hub.',
          confirmLabel: label,
          confirmClass: action === 'stop' ? 'btn-danger-soft' : 'btn-secondary',
          onConfirm: doLocal,
        });
      };
      if (s.isCurrent) {
        const localRunning = Boolean((mc && mc.online) || (state.activeServerId === s.pairId && isAlive()));
        if (localRunning) {
          actions.append(
            btn('Restart', 'btn btn-secondary btn-sm', { icon: 'restart', onClick: stopAct(() => confirmLocalHubAction('restart')) }),
            btn('Stop', 'btn btn-danger-soft btn-sm', { icon: 'stop', onClick: stopAct(() => confirmLocalHubAction('stop')) })
          );
        } else {
          actions.append(
            btn('Start', 'btn btn-success btn-sm', { icon: 'play', onClick: stopAct(() => confirmLocalHubAction('start')) })
          );
        }
      } else if (!s.running) {
        actions.append(btn('Start', 'btn btn-success btn-sm', { icon: 'play', onClick: stopAct(() => confirmRemoteServerAction(s, 'start')) }));
        actions.append(btn('', 'btn btn-ghost btn-sm srv-link-btn', {
          icon: 'trash',
          title: 'Remove stopped container (keeps world data)',
          onClick: stopAct(() => confirmRemoveContainer(s)),
        }));
      } else {
        actions.append(
          btn('Restart', 'btn btn-secondary btn-sm', { icon: 'restart', onClick: stopAct(() => confirmRemoteServerAction(s, 'restart')) }),
          btn('Stop', 'btn btn-danger-soft btn-sm', { icon: 'stop', onClick: stopAct(() => confirmRemoteServerAction(s, 'stop')) })
        );
      }

      actions.append(el('span', { class: 'srv-spacer' }));
      actions.append(btn(s.gamePortPublished ? 'Public' : 'Internal', `btn btn-sm ${s.gamePortPublished ? 'btn-success' : 'btn-ghost'}`, {
        title: s.gamePortPublished ? 'MC port is published on host — click to make internal only (recreates container)' : 'MC port is internal only — click to publish on host (recreates container)',
        onClick: () => {
          const next = !s.gamePortPublished;
          confirmDialog({
            title: `${next ? 'Publish' : 'Unpublish'} MC port for ${s.displayName || s.pairId}?`,
            message: next
              ? 'Publishes port 25565 on the host by cleanly recreating the container. All world files stay untouched.'
              : 'Hides the host port so the server is only reachable internally or through a Playit tunnel. Recreates the container safely.',
            confirmLabel: next ? 'Publish port' : 'Make internal',
            confirmClass: next ? 'btn-success' : 'btn-secondary',
            onConfirm: async () => {
              await api('POST', `/api/servers/${encodeURIComponent(s.pairId)}/ports`, { publish: next, hostPort: s.gamePort || 25565 });
              toast(next ? 'Port published' : 'Port hidden (internal only)', 'success');
              await loadServers();
            },
          });
        },
      }));
      actions.append(btn('Edit', 'btn btn-ghost btn-sm srv-link-btn', {
        icon: 'edit',
        title: 'Rename server',
        onClick: () => openRenameServerModal(s),
      }));
      const url = serverPanelUrl(s);
      if (url && !s.isCurrent) {
        actions.append(el('a', {
          class: 'btn btn-ghost btn-sm srv-link-btn',
          href: url,
          target: '_blank',
          rel: 'noopener noreferrer',
          title: 'Open standalone panel in new tab',
          html: iconHtml('link'),
        }));
      }

      card.append(mcEntryTop, actions);
      list.append(card);
    }
  }

  // ---------------------------------------------------------------------------
  // Server Files / VSCode-like Config Code Editor (strictly whitelisted)
  // ---------------------------------------------------------------------------
  const filesState = {
    dir: '',
    entries: [],
    activePath: null,
    lang: 'text',
    editable: false,
    original: '',
    dirty: false,
    bound: false,
  };

  function escHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function highlightCode(src, lang) {
    const text = String(src || '');
    if (lang === 'json') {
      return escHtml(text).replace(
        /("(?:\\.|[^"\\])*"(?:\s*:)?)|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
        (m, str, kw, num) => {
          if (str) return str.endsWith(':') ? `<span class="tok-key">${str}</span>` : `<span class="tok-str">${str}</span>`;
          if (kw) return `<span class="tok-kw">${kw}</span>`;
          if (num) return `<span class="tok-num">${num}</span>`;
          return m;
        }
      );
    }
    if (lang === 'yaml') {
      return text.split('\n').map((line) => {
        const cm = line.match(/^(\s*)(#.*)$/);
        if (cm) return `${escHtml(cm[1])}<span class="tok-cmt">${escHtml(cm[2])}</span>`;
        const kv = line.match(/^(\s*(?:-\s+)?)([A-Za-z0-9_.-]+)(\s*:\s*)(.*)$/);
        if (kv) {
          const val = kv[4];
          let vHtml = escHtml(val);
          if (/^(true|false|null|~|yes|no)$/i.test(val.trim())) vHtml = `<span class="tok-kw">${escHtml(val)}</span>`;
          else if (/^-?\d+(?:\.\d+)?$/.test(val.trim())) vHtml = `<span class="tok-num">${escHtml(val)}</span>`;
          else if (/^["'].*["']$/.test(val.trim())) vHtml = `<span class="tok-str">${escHtml(val)}</span>`;
          return `${escHtml(kv[1])}<span class="tok-key">${escHtml(kv[2])}</span><span class="tok-punc">${escHtml(kv[3])}</span>${vHtml}`;
        }
        return escHtml(line);
      }).join('\n');
    }
    if (lang === 'toml' || lang === 'ini' || lang === 'properties') {
      return text.split('\n').map((line) => {
        const trim = line.trim();
        if (trim.startsWith('#') || trim.startsWith(';')) return `<span class="tok-cmt">${escHtml(line)}</span>`;
        if (trim.startsWith('[') && trim.endsWith(']')) return `<span class="tok-sec">${escHtml(line)}</span>`;
        const sep = lang === 'properties' ? /^([^=:#]+?)([=:])(.*)$/ : /^([^=]+?)(=)(.*)$/;
        const kv = line.match(sep);
        if (kv) {
          const val = kv[3];
          let vHtml = escHtml(val);
          if (/^(true|false)$/i.test(val.trim())) vHtml = `<span class="tok-kw">${escHtml(val)}</span>`;
          else if (/^-?\d+(?:\.\d+)?$/.test(val.trim())) vHtml = `<span class="tok-num">${escHtml(val)}</span>`;
          else if (/^["'].*["']$/.test(val.trim())) vHtml = `<span class="tok-str">${escHtml(val)}</span>`;
          return `<span class="tok-key">${escHtml(kv[1])}</span><span class="tok-punc">${escHtml(kv[2])}</span>${vHtml}`;
        }
        return escHtml(line);
      }).join('\n');
    }
    if (lang === 'log') {
      return text.split('\n').map((line) => {
        const cls = /ERROR|FATAL/i.test(line) ? 'tok-err' : /WARN/i.test(line) ? 'tok-sec' : '';
        return cls ? `<span class="${cls}">${escHtml(line)}</span>` : escHtml(line);
      }).join('\n');
    }
    return escHtml(text);
  }

  function updateFilesEditorView() {
    const ta = $('#files-textarea');
    const hi = $('#files-highlight');
    const gut = $('#files-gutter');
    const errBar = $('#files-error-bar');
    if (!ta || !hi || !gut) return;
    const val = ta.value;
    const lines = val.split('\n');
    gut.textContent = lines.map((_, i) => i + 1).join('\n');
    hi.innerHTML = highlightCode(val, filesState.lang) + '\n';
    filesState.dirty = filesState.editable && val !== filesState.original;
    const dot = $('#files-dirty-dot');
    if (dot) dot.classList.toggle('hidden', !filesState.dirty);
    const saveBtn = $('#files-save-btn');
    if (saveBtn) saveBtn.disabled = !filesState.dirty;
    if (errBar) {
      if (filesState.lang === 'json' && filesState.editable) {
        try { JSON.parse(val); errBar.classList.add('hidden'); }
        catch (err) {
          errBar.textContent = `JSON error: ${err.message}`;
          errBar.classList.remove('hidden');
          if (saveBtn) saveBtn.disabled = true;
        }
      } else {
        errBar.classList.add('hidden');
      }
    }
    updateFloatingSaveBar();
  }

  function renderFilesTree() {
    const box = $('#files-tree');
    const pathEl = $('#files-cur-path');
    if (!box) return;
    if (pathEl) pathEl.textContent = '/' + (filesState.dir || '');
    const filter = ($('#files-filter')?.value || '').trim().toLowerCase();
    box.replaceChildren();
    if (filesState.dir) {
      const parent = filesState.dir.includes('/') ? filesState.dir.slice(0, filesState.dir.lastIndexOf('/')) : '';
      const up = el('button', { class: 'file-row is-dir', type: 'button' },
        el('span', { class: 'file-ico is-nav', html: stroke('<polyline points="15 18 9 12 15 6"/>') }),
        el('span', {}, '..')
      );
      up.addEventListener('click', () => loadFilesDir(parent));
      box.append(up);
    }
    const items = filesState.entries.filter((e) => !filter || e.name.toLowerCase().includes(filter));
    if (!items.length) {
      box.append(el('div', { class: 'muted-empty', style: 'padding:12px;font-size:12px' }, 'No editable files here.'));
      return;
    }
    const LANG_PILL = { json: 'JSN', yaml: 'YML', toml: 'TML', ini: 'INI', properties: 'PRP', cfg: 'CFG', snbt: 'NBT', log: 'LOG' };
    for (const ent of items) {
      const active = ent.type === 'file' && ent.path === filesState.activePath;
      const icoNode = ent.type === 'dir'
        ? el('span', { class: 'file-ico lang-dir', html: iconHtml('folder') })
        : el('span', { class: `file-pill lang-${ent.lang || 'text'}` }, LANG_PILL[ent.lang] || 'TXT');
      const row = el('button', {
        class: `file-row${ent.type === 'dir' ? ' is-dir' : ''}${active ? ' active' : ''}`,
        type: 'button',
        title: ent.path,
      },
        icoNode,
        el('span', { class: 'file-name' }, ent.name),
        ent.type === 'file' && !ent.editable ? el('span', { class: 'file-ro-badge', title: 'Read-only file' }, 'RO') : null
      );
      row.addEventListener('click', () => {
        if (ent.type === 'dir') loadFilesDir(ent.path);
        else openEditorFile(ent.path);
      });
      box.append(row);
    }
  }

  async function loadFilesDir(dir = '') {
    bindFilesEvents();
    const swSeq = state.switchSeq;
    try {
      const data = await api('GET', `/api/files?path=${encodeURIComponent(dir)}`);
      if (swSeq !== state.switchSeq) return;
      filesState.dir = data.path || '';
      filesState.entries = Array.isArray(data.entries) ? data.entries : [];
      renderFilesTree();
    } catch (err) {
      if (swSeq === state.switchSeq) reportError(err, 'Could not list server files');
    }
  }

  let fileReadSeq = 0;
  async function openEditorFile(filePath, forceDiscard = false) {
    if (!forceDiscard && filesState.dirty) {
      openModal({
        title: 'Unsaved file changes',
        subtitle: filesState.activePath || 'Current file',
        body: 'You have unsaved edits. Save before opening the next file?',
        actions: [
          { label: 'Stay', class: 'btn btn-ghost' },
          { label: 'Discard & open', class: 'btn btn-danger-soft', onClick: () => openEditorFile(filePath, true) },
          { label: 'Save & open', class: 'btn btn-primary', icon: 'check', onClick: async () => {
            const ok = await saveActiveFile();
            if (ok) openEditorFile(filePath, true);
          } },
        ],
      });
      return;
    }
    const swSeq = state.switchSeq;
    const rSeq = ++fileReadSeq;
    try {
      const data = await api('GET', `/api/files/read?path=${encodeURIComponent(filePath)}`);
      if (swSeq !== state.switchSeq || rSeq !== fileReadSeq) return;
      filesState.activePath = data.path;
      filesState.lang = data.lang || 'text';
      filesState.editable = Boolean(data.editable);
      filesState.original = data.content || '';
      filesState.dirty = false;
      const ta = $('#files-textarea');
      if (ta) { ta.value = data.content || ''; ta.readOnly = !data.editable; }
      const nameEl = $('#files-active-name');
      if (nameEl) nameEl.textContent = data.path;
      const langBadge = $('#files-lang-badge');
      if (langBadge) { langBadge.textContent = (data.lang || 'text').toUpperCase(); langBadge.classList.remove('hidden'); }
      $('#files-empty')?.classList.add('hidden');
      $('#files-editor-wrap')?.classList.remove('hidden');
      $('#files-save-btn')?.classList.toggle('hidden', !data.editable);
      $('#files-revert-btn')?.classList.toggle('hidden', !data.editable);
      $('#files-format-btn')?.classList.toggle('hidden', !(data.editable && data.lang === 'json'));
      renderFilesTree();
      updateFilesEditorView();
    } catch (err) {
      reportError(err, 'Could not open file');
    }
  }

  async function saveActiveFile() {
    if (!filesState.activePath || !filesState.editable) return false;
    const ta = $('#files-textarea');
    if (!ta) return false;
    try {
      await api('PUT', '/api/files/write', { path: filesState.activePath, content: ta.value });
      filesState.original = ta.value;
      updateFilesEditorView();
      toast(`Saved ${filesState.activePath}`, 'success');
      return true;
    } catch (err) {
      reportError(err, 'Could not save file');
      return false;
    }
  }

  function bindFilesEvents() {
    if (filesState.bound) return;
    const ta = $('#files-textarea');
    const hi = $('#files-highlight');
    const gut = $('#files-gutter');
    if (!ta) return;
    filesState.bound = true;
    ta.addEventListener('input', updateFilesEditorView);
    ta.addEventListener('scroll', () => {
      if (hi) { hi.scrollTop = ta.scrollTop; hi.scrollLeft = ta.scrollLeft; }
      if (gut) gut.scrollTop = ta.scrollTop;
    });
    ta.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveActiveFile();
        return;
      }
      if (e.key === 'Tab' && !ta.readOnly) {
        e.preventDefault();
        const s = ta.selectionStart, end = ta.selectionEnd;
        ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(end);
        ta.selectionStart = ta.selectionEnd = s + 2;
        updateFilesEditorView();
      }
    });
    const filter = $('#files-filter');
    if (filter) filter.addEventListener('input', renderFilesTree);
    const on = (sel, fn) => { const n = $(sel); if (n) n.addEventListener('click', fn); };
    on('#files-refresh', () => loadFilesDir(filesState.dir));
    on('#files-save-btn', saveActiveFile);
    on('#files-revert-btn', () => {
      if (ta) { ta.value = filesState.original; updateFilesEditorView(); }
    });
    on('#files-format-btn', () => {
      try {
        ta.value = JSON.stringify(JSON.parse(ta.value), null, 2);
        updateFilesEditorView();
      } catch (err) { toast(`Cannot format: ${err.message}`, 'warn'); }
    });
  }

  // ---------------------------------------------------------------------------
  // Interactive Radial Arc Dial Helper (Memory / CPU / Disk limit modals)
  // ---------------------------------------------------------------------------
  function buildDialControl({ label, accent = '#34d399', min = 0, max = 100, step = 1, value = 0, unit = '', formatValue, subtext }) {
    const CIRC = 2 * Math.PI * 50;
    const ARC = CIRC * 0.75; // 270-degree sleek gauge arc
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 120 120');
    svg.setAttribute('class', 'dial-svg');
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    bg.setAttribute('cx', '60'); bg.setAttribute('cy', '60'); bg.setAttribute('r', '50');
    bg.setAttribute('class', 'dial-track');
    bg.setAttribute('stroke-dasharray', `${ARC} ${CIRC}`);
    const fg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    fg.setAttribute('cx', '60'); fg.setAttribute('cy', '60'); fg.setAttribute('r', '50');
    fg.setAttribute('class', 'dial-fill');
    fg.setAttribute('stroke', accent);
    svg.append(bg, fg);

    const valEl = el('div', { class: 'dial-value' });
    const subEl = el('div', { class: 'dial-sub' }, subtext || label);
    const dialWrap = el('div', { class: 'dial-ring' }, svg, el('div', { class: 'dial-center' }, valEl, subEl));

    const slider = el('input', {
      type: 'range', class: 'dial-slider',
      min: String(min), max: String(max), step: String(step), value: String(value),
      style: `--dial-accent:${accent}`,
    });

    const numInput = el('input', {
      class: 'input input-sm dial-num', type: 'number',
      min: String(min), max: String(max), step: String(step), value: String(value),
    });

    const updateVisual = (vRaw) => {
      const v = Number(vRaw) || 0;
      const clamped = Math.max(min, Math.min(max, v));
      const isZeroUnlim = v <= 0 && min === 0;
      const thumbPct = max > min ? (clamped - min) / (max - min) : 0;
      const fillLen = isZeroUnlim ? 0 : Math.max(0, Math.min(ARC, thumbPct * ARC));
      fg.setAttribute('stroke-dasharray', `${fillLen} ${CIRC}`);
      fg.setAttribute('opacity', isZeroUnlim ? '0.28' : '1');
      valEl.textContent = formatValue ? formatValue(v) : `${v}${unit}`;
      slider.style.setProperty('--dial-pct', `${Math.round(Math.max(0, Math.min(100, thumbPct * 100)))}%`);
    };

    slider.addEventListener('input', () => { numInput.value = slider.value; updateVisual(slider.value); });
    numInput.addEventListener('input', () => {
      const v = Number(numInput.value) || 0;
      slider.value = String(Math.max(min, Math.min(max, v)));
      updateVisual(v);
    });
    updateVisual(value);

    const setValue = (v) => {
      numInput.value = String(v);
      slider.value = String(Math.max(min, Math.min(max, Number(v) || 0)));
      updateVisual(v);
    };

    const node = el('div', { class: 'dial-card' },
      dialWrap,
      el('div', { class: 'dial-controls' },
        el('div', { class: 'dial-label-row' },
          el('span', { class: 'dial-lbl' }, label),
          el('div', { class: 'dial-input-wrap' }, numInput, unit ? el('span', { class: 'dial-unit' }, unit) : null)
        ),
        slider
      )
    );
    return { el: node, input: numInput, slider, setValue, getValue: () => Number(numInput.value) || 0 };
  }

  // ---------------------------------------------------------------------------
  // Memory Limit Editor Modal (linked from Overview Memory card — RAM ONLY!)
  // ---------------------------------------------------------------------------
  async function openMemoryLimitModal() {
    let info;
    try {
      info = await api('GET', '/api/resources');
    } catch (err) {
      reportError(err, 'Could not load memory info');
      return;
    }
    const hostTotalGb = Math.max(2, Math.round(info.hostTotalBytes / (1024 ** 3)));
    const hostFreeGb = (info.hostFreeBytes / (1024 ** 3)).toFixed(1);
    const curLimitMb = info.containerLimitBytes ? Math.round(info.containerLimitBytes / (1024 * 1024)) : 0;
    const curJvmMb = info.configuredJvmMb || (curLimitMb ? Math.max(1024, curLimitMb - 1024) : 4096);

    const ramDial = buildDialControl({
      label: 'Container RAM limit',
      subtext: `of ${hostTotalGb} GB host`,
      accent: '#34d399',
      min: 0,
      max: hostTotalGb * 1024,
      step: 512,
      value: curLimitMb,
      unit: 'MB',
      formatValue: (v) => (v <= 0 ? 'Unlim' : `${(v / 1024).toFixed(v % 1024 === 0 ? 0 : 1)}G`),
    });
    const jvmDial = buildDialControl({
      label: 'Minecraft JVM heap (-Xmx)',
      subtext: 'restart to apply',
      accent: '#a78bfa',
      min: 512,
      max: hostTotalGb * 1024,
      step: 512,
      value: curJvmMb,
      unit: 'MB',
      formatValue: (v) => `${(v / 1024).toFixed(v % 1024 === 0 ? 0 : 1)}G`,
    });

    const presets = el('div', { class: 'dial-presets' });
    presets.append(btn('Unlimited', 'dial-preset-btn', {
      onClick: () => { ramDial.setValue(0); },
    }));
    for (const gb of [2, 4, 6, 8, 12, 16]) {
      if (gb > hostTotalGb) continue;
      presets.append(btn(`${gb} GB`, 'dial-preset-btn', {
        onClick: () => {
          ramDial.setValue(gb * 1024);
          jvmDial.setValue(Math.max(1024, (gb - 1) * 1024));
        },
      }));
    }

    const body = el('div', { class: 'stack-sm' },
      el('div', { class: 'mem-summary-strip' },
        el('div', {}, el('span', {}, 'Host RAM'), el('strong', {}, `${hostTotalGb} GB`)),
        el('div', {}, el('span', {}, 'Available'), el('strong', {}, `${hostFreeGb} GB free`)),
        el('div', {}, el('span', {}, 'Used now'), el('strong', {}, fmtBytes(info.usedBytes || 0)))
      ),
      presets,
      ramDial.el,
      jvmDial.el,
      !info.canUpdateContainer ? el('p', { class: 'inline-hint', style: 'margin:0' }, 'Docker socket proxy access is needed for live RAM limits; JVM heap still saves.') : null
    );

    openModal({
      title: 'Memory Limits',
      subtitle: 'Tune container RAM live and configure Minecraft JVM heap',
      body,
      actions: [
        { label: 'Cancel', class: 'btn btn-ghost' },
        {
          label: 'Apply memory',
          class: 'btn btn-primary',
          icon: 'check',
          onClick: async () => {
            const limitMb = ramDial.getValue();
            const jvmMaxMb = jvmDial.getValue() || null;
            if (limitMb > 0 && jvmMaxMb && jvmMaxMb >= limitMb) {
              throw new Error(`JVM heap (${(jvmMaxMb / 1024).toFixed(1)} GB) must be smaller than Container RAM (${(limitMb / 1024).toFixed(1)} GB) to avoid OOM crashes.`);
            }
            const res = await api('POST', '/api/resources', { limitMb, jvmMaxMb });
            toast(res && res.restartRequired ? 'Container RAM updated live. Restart MC to apply new -Xmx.' : 'Memory limits updated', res && res.restartRequired ? 'warn' : 'success', 5000);
            refreshStatus();
          },
        },
      ],
    });
  }

  async function openCpuLimitModal() {
    let info;
    try {
      info = await api('GET', '/api/resources');
    } catch (err) {
      reportError(err, 'Could not load CPU info');
      return;
    }
    const maxCpus = Math.max(1, Number(info.cpuCount) || 4);
    const curCpu = Number(info.containerCpuLimit) || 0;
    const cpuDial = buildDialControl({
      label: 'CPU core quota',
      subtext: `of ${maxCpus} cores`,
      accent: '#38bdf8',
      min: 0,
      max: maxCpus,
      step: 0.5,
      value: curCpu,
      unit: 'cores',
      formatValue: (v) => (v <= 0 ? 'All' : `${v}`),
    });

    const presets = el('div', { class: 'dial-presets' });
    for (const c of [0, 1, 2, 4, 6, 8]) {
      if (c > maxCpus) continue;
      presets.append(btn(c === 0 ? 'Unlimited' : `${c} core${c === 1 ? '' : 's'}`, 'dial-preset-btn', {
        onClick: () => cpuDial.setValue(c),
      }));
    }
    openModal({
      title: 'CPU Core Limit',
      subtitle: 'Adjust container CPU quota live without restarting Minecraft',
      body: el('div', { class: 'stack-sm' },
        el('div', { class: 'mem-summary-strip' },
          el('div', {}, el('span', {}, 'Host CPUs'), el('strong', {}, `${maxCpus} cores`)),
          el('div', {}, el('span', {}, 'Current limit'), el('strong', {}, curCpu > 0 ? `${curCpu} cores` : 'Unlimited'))
        ),
        presets,
        cpuDial.el,
        !info.canUpdateContainer ? el('p', { class: 'inline-hint', style: 'margin:0' }, 'Docker socket proxy access is required to change container CPU limits.') : null
      ),
      actions: [
        { label: 'Cancel', class: 'btn btn-ghost' },
        {
          label: 'Apply CPU limit',
          class: 'btn btn-primary',
          icon: 'check',
          onClick: async () => {
            await api('POST', '/api/resources', { cpuCores: cpuDial.getValue() });
            toast('CPU core limit updated live', 'success');
            refreshStatus();
          },
        },
      ],
    });
  }

  async function openDiskLimitModal() {
    let st;
    try {
      st = await api('GET', '/api/storage');
    } catch (err) {
      reportError(err, 'Could not load disk info');
      return;
    }
    const MB = 1024 * 1024;
    const GB = 1024 * MB;
    const curServerGb = st.settings && st.settings.storage ? Math.round((Number(st.settings.storage.maxServerBytes) || 0) / MB) / 1024 : 0;
    const curQuotaGb = st.settings && st.settings.storage ? Math.round((Number(st.settings.storage.backupQuotaBytes) || 0) / MB) / 1024 : 0;
    const usedBytes = (st.usage && st.usage.totalBytes) || 0;
    const volFree = (st.usage && st.usage.disk && st.usage.disk.freeBytes) || 0;
    const volTotal = (st.usage && st.usage.disk && st.usage.disk.totalBytes) || 0;
    const maxSliderGb = Math.max(50, Math.min(500, Math.ceil((volTotal || 200 * GB) / GB)));

    const srvDial = buildDialControl({
      label: 'Disk warning line',
      subtext: 'visual alert only',
      accent: '#fbbf24',
      min: 0,
      max: maxSliderGb,
      step: 0.1,
      value: curServerGb,
      unit: 'GB',
      formatValue: (v) => (v <= 0 ? 'Off' : `${v}G`),
    });
    const bkDial = buildDialControl({
      label: 'Backup storage quota',
      subtext: 'storage hard cap',
      accent: '#fb7185',
      min: 0,
      max: Math.min(maxSliderGb, 250),
      step: 0.1,
      value: curQuotaGb,
      unit: 'GB',
      formatValue: (v) => (v <= 0 ? 'Unlim' : `${v}G`),
    });

    openModal({
      title: 'Disk Limits & Quota',
      subtitle: 'Server warning never blocks actions; backup quota caps stored backups',
      body: el('div', { class: 'stack-sm' },
        el('div', { class: 'mem-summary-strip' },
          el('div', {}, el('span', {}, 'Server folder'), el('strong', {}, fmtBytes(usedBytes))),
          el('div', {}, el('span', {}, 'Host free'), el('strong', {}, volTotal ? fmtBytes(volFree) : '—'))
        ),
        srvDial.el,
        bkDial.el
      ),
      actions: [
        { label: 'Cancel', class: 'btn btn-ghost' },
        {
          label: 'Save disk limits',
          class: 'btn btn-primary',
          icon: 'check',
          onClick: async () => {
            await api('PUT', '/api/storage/settings', {
              storage: {
                maxServerBytes: Math.round(srvDial.getValue() * GB),
                backupQuotaBytes: Math.round(bkDial.getValue() * GB),
              },
            });
            toast('Disk limits saved', 'success');
            refreshStatus();
            if (state.view === 'backups' || state.view === 'settings') loadBackups();
          },
        },
      ],
    });
  }

  // ---------------------------------------------------------------------------
  // Backups & storage
  // ---------------------------------------------------------------------------
  async function loadBackups() {
    if (state.backupsLoading) return;
    const swSeq = state.switchSeq;
    state.backupsLoading = true;
    try {
      const [b, s] = await Promise.all([api('GET', '/api/backups'), api('GET', '/api/storage')]);
      if (swSeq !== state.switchSeq) return;
      state.backups = b;
      state.storage = s;
      state.storageDraft = { ...s.settings.storage };
      renderBackups();
      renderStorageForm(true);
    } catch (err) {
      if (swSeq === state.switchSeq && state.view === 'backups') reportError(err, 'Failed to load backups');
    } finally {
      if (swSeq === state.switchSeq) state.backupsLoading = false;
    }
  }

  async function confirmBackupRestore(b) {
    let preview = null;
    try { preview = await api('GET', `/api/backups/${encodeURIComponent(b.id)}/preview`); } catch { /* fallback */ }
    const content = el('div', { class: 'stack-sm' },
      el('p', {}, `Restore the ${b.type === 'full' ? 'full server' : 'world'} backup from ${fmtDateTime(b.createdAt)} (${fmtBytes(b.sizeBytes)})?`),
      preview ? el('div', { class: 'backup-preview-box' },
        el('div', { class: 'bp-col' },
          el('strong', { class: 'bp-rep' }, 'Will replace'),
          el('ul', {}, ...(preview.replaces || []).map((x) => el('li', {}, x)))
        ),
        el('div', { class: 'bp-col' },
          el('strong', { class: 'bp-keep' }, 'Will keep untouched'),
          el('ul', {}, ...(preview.keeps || []).map((x) => el('li', {}, x)))
        )
      ) : null,
      el('p', { class: 'inline-hint', style: 'margin:0' }, 'A safety backup of the current state is created automatically before restoring.')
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
      const R = B.restic || {};
      quota.replaceChildren();
      quota.append(
        el('div', { class: 'quota-head' },
          el('span', {}, `Backup storage (deduplicated): ${fmtBytes(B.totalBytes || 0)}${q > 0 ? ` of ${fmtBytes(q)}` : ' (unlimited)'}`),
          el('span', { class: 'quota-meta' }, `Max ${B.maxBackups || S.settings.storage.maxBackups} backups`)
        ),
        el('div', { class: 'bar' }, el('div', { class: `bar-fill ${q > 0 && pct > 88 ? 'bar-rose' : 'bar-emerald'}`, style: `width:${pct}%` }))
      );
      if (R.initialized && R.logicalBytes > 0) {
        quota.append(el('div', { class: 'restic-stats-row' },
          el('span', {}, `Deduplicated on disk: ${fmtBytes(R.rawBytes)}`),
          el('span', {}, `Logical total: ${fmtBytes(R.logicalBytes)}`),
          el('span', { class: 'restic-saved' }, `Saved ${fmtBytes(R.savedBytes)} (${R.savedPct}%)`)
        ));
      }
      if ((B.legacyCount || 0) > 0) {
        quota.append(el('div', { class: 'restic-migrate-banner' },
          el('span', {}, `${B.legacyCount} older .tar.gz archive${B.legacyCount === 1 ? '' : 's'} can be upgraded for deduplication & ZIP downloads.`),
          btn('Upgrade backups', 'btn btn-primary btn-sm', {
            icon: 'restart',
            disabled: jobRunning(),
            onClick: async () => {
              try {
                const res = await api('POST', '/api/backups/migrate-restic', {});
                if (res && res.job) handleJobUpdate(res.job);
                toast('Upgrading older backups…', 'info', 3500);
              } catch (err) { reportError(err, 'Could not start migration'); }
            },
          })
        ));
      }
    }
    list.replaceChildren();
    if (empty) empty.classList.toggle('hidden', backups.length > 0);
    for (const b of backups) {
      const kindBadge = el('span', { class: `badge ${b.type === 'full' ? 'badge-info' : 'badge-success'}` }, b.type === 'full' ? 'Full' : 'World');
      const title = el('div', { class: 'backup-title' },
        kindBadge,
        el('strong', {}, b.label || b.id),
        b.engine === 'legacy' ? el('span', { class: 'badge badge-warn' }, 'Legacy') : null,
        b.auto ? el('span', { class: 'badge badge-muted' }, 'Auto') : null
      );
      const sizeText = b.engine === 'restic'
        ? `+${fmtBytes(b.sizeBytes)} delta${b.originalBytes ? ` (${fmtBytes(b.originalBytes)} full)` : ''}`
        : fmtBytes(b.sizeBytes);
      const meta = el('div', { class: 'backup-meta' },
        el('span', {}, fmtDateTime(b.createdAt)),
        el('span', {}, sizeText),
        b.fileCount ? el('span', {}, `${b.fileCount} files`) : null,
        b.mcVersion ? el('span', {}, `${b.loader || ''} ${b.mcVersion}`.trim()) : null,
        b.composite && b.snapshotId ? el('span', {}, `Snap: ${b.snapshotId.slice(0, 14)}…`) : null
      );
      const actions = el('div', { class: 'backup-actions' });
      if (b.engine === 'restic') {
        actions.append(btn('Browse', 'btn btn-ghost btn-sm', {
          icon: 'folder',
          onClick: () => openSnapshotBrowser('backups', b.id, b.label || b.id),
        }));
      }
      const isResticFull = b.engine === 'restic' && Boolean(b.fullResticId);
      const dlExt = b.engine === 'restic' ? 'zip' : 'tar.gz';
      const dlLabel = b.engine === 'restic'
        ? (isResticFull ? 'ZIP' : (b.composite ? 'World ZIP' : 'ZIP'))
        : (b.composite ? 'World .tar.gz' : '.tar.gz');
      const dl = el('a', { class: 'btn btn-secondary btn-sm', href: scopePath(`/api/backups/${encodeURIComponent(b.id)}/download`), download: `${b.id}${b.composite && !isResticFull ? '-world' : ''}.${dlExt}` }, dlLabel);
      dl.prepend(el('span', { class: 'btn-icon', html: iconHtml('download') }));
      actions.append(dl);
      if (b.composite && b.snapshotId) {
        const snapExt = b.engine === 'restic' ? 'zip' : 'tar.gz';
        const snapDl = el('a', { class: 'btn btn-secondary btn-sm', href: scopePath(`/api/snapshots/${encodeURIComponent(b.snapshotId)}/download`), download: `${b.snapshotId}.${snapExt}` }, `Snap .${snapExt}`);
        snapDl.prepend(el('span', { class: 'btn-icon', html: iconHtml('download') }));
        actions.append(snapDl);
      }
      actions.append(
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
        ['Snapshots', u.breakdown?.snapshots || 0, 'bar-violet'],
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
    const GB = 1024 * MB;
    form.replaceChildren();
    const field = (label, input, hint) => el('label', { class: 'field' }, el('span', {}, label), input, hint ? el('small', { class: 'field-hint' }, hint) : null);
    const num = (id, value, min, max, step = '1') => el('input', { class: 'input', id, type: 'number', min: String(min), max: String(max), step, value: String(value) });
    const mb = (bytes) => Math.round((Number(bytes) || 0) / MB);
    const gb = (bytes) => Math.round(((Number(bytes) || 0) / GB) * 10) / 10;
    const grid = el('div', { class: 'form-grid' });
    grid.append(
      field('Backup quota (GB, 0 = unlimited)', num('st-backup-quota', gb(s.backupQuotaBytes), 0, 1024, '0.1'), 'Oldest backups are pruned when this is exceeded.'),
      field('Maximum backups kept', num('st-max-backups', s.maxBackups, 1, 500)),
      field('Max upload / mod size (MB)', num('st-max-upload', mb(s.maxUploadBytes), 1, 51200), 'Applies to mod installs and imports.'),
      field('Max server folder size (GB, 0 = unlimited)', num('st-max-server', gb(s.maxServerBytes), 0, 1024, '0.1'), 'Alert threshold (non-blocking) — 80% striped zone + 100% line.'),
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
    const skipIdleInput = el('input', { type: 'checkbox', id: 'st-auto-skip-idle' });
    skipIdleInput.checked = Boolean(s.autoBackupSkipIfIdle);
    form.append(
      el('label', { class: 'toggle-row settings-toggle' }, autoInput, el('span', { class: 'toggle-ui' }),
        el('span', {}, el('strong', {}, 'Scheduled backups'), el('small', {}, S.schedule && S.schedule.nextRunAt && s.autoBackupEnabled ? `Next run: ${fmtDateTime(S.schedule.nextRunAt)}` : 'Automatically back up on a timer.'))),
      el('label', { class: 'toggle-row settings-toggle' }, skipIdleInput, el('span', { class: 'toggle-ui' }),
        el('span', {}, el('strong', {}, 'Skip backup if idle'), el('small', {}, 'Skip scheduled snapshots when no players joined since the last backup.'))),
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
    const GB = 1024 * MB;
    const numVal = (id) => Number($(`#${id}`)?.value);
    const body = { storage: {
      backupQuotaBytes: Math.round(numVal('st-backup-quota') * GB),
      maxBackups: Math.round(numVal('st-max-backups')),
      autoBackupEnabled: Boolean($('#st-auto-enabled')?.checked),
      autoBackupSkipIfIdle: Boolean($('#st-auto-skip-idle')?.checked),
      autoBackupIntervalHours: Math.round(numVal('st-auto-hours')),
      autoBackupKind: $('#st-auto-kind')?.value || 'world',
      maxUploadBytes: Math.round(numVal('st-max-upload') * MB),
      maxServerBytes: Math.round(numVal('st-max-server') * GB),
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
    const targetUrl = scopePath(`/api/import?replace=${replace ? '1' : '0'}`);
    const isFleetCall = targetUrl.startsWith('/api/fleet/');
    xhr.open('POST', targetUrl);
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
        if (isFleetCall && data && data.fleetAuthRequired) {
          state.remoteAuthNeeded = true;
          state.activeConnState = 'auth_required';
          updateFleetAuthGate();
          toast(data.error || 'Sign in to this server to continue', 'warn');
          return;
        }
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
    xhr.onabort = () => {
      if (button) button.disabled = false;
      if (progress) progress.textContent = '';
      toast('Upload cancelled', 'info');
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
    for (const id of ['#btn-start', '#btn-restart', '#btn-stop']) {
      const b = $(id);
      if (b) b.title = '';
    }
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

  function updateLocationHash(view, subTab, replace = false) {
    try {
      const hash = view === 'settings' && subTab ? `#settings/${subTab}` : `#${view}`;
      if (location.hash === hash) return;
      if (replace) history.replaceState({ view, subTab }, '', hash);
      else history.pushState({ view, subTab }, '', hash);
    } catch { /* ignore */ }
  }

  function applyHashRoute() {
    const raw = String(location.hash || '').replace(/^#/, '');
    if (!raw) return false;
    const [v, sub] = raw.split('/');
    if (v === 'settings' && sub === 'storage') {
      setView('backups', { fromHistory: true, force: true });
      return true;
    }
    if (v === 'settings' && sub) state.settingsTab = sub;
    if (VIEW_META[v] || v === 'config') {
      setView(v, { fromHistory: true, force: true });
      return true;
    }
    return false;
  }

  function setView(view, opts = {}) {
    if (view === 'config') { view = 'settings'; state.settingsTab = 'server'; }
    if (!VIEW_META[view]) view = 'servers';
    // Warn before leaving a view with unsaved settings/file edits
    if (!opts.force && state.view && state.view !== view) {
      if ((state.view === 'settings' && isConfigDirty()) || (state.view === 'files' && isFilesDirty())) {
        openModal({
          title: 'Unsaved changes',
          subtitle: 'You have unsaved edits on this page',
          body: el('p', { style: 'margin:0;color:var(--text-2)' }, 'Save your changes before leaving, or discard them to continue.'),
          actions: [
            { label: 'Stay', class: 'btn btn-ghost' },
            { label: 'Discard & leave', class: 'btn btn-danger-soft', onClick: () => {
              if (state.view === 'settings' && state.config) {
                state.config.draft = { ...state.config.properties };
                const rawEl = $('#cfg-raw'); if (rawEl) rawEl.value = state.config.raw || '';
              }
              if (state.view === 'files') {
                const ta = $('#files-textarea'); if (ta) ta.value = filesState.original;
                updateFilesEditorView();
              }
              updateFloatingSaveBar();
              setView(view, { force: true });
            } },
            { label: 'Save & leave', class: 'btn btn-primary', icon: 'check', onClick: async () => {
              let ok = true;
              if (state.view === 'settings' && isConfigDirty()) ok = await saveConfig();
              if (ok && state.view === 'files' && isFilesDirty()) ok = await saveActiveFile();
              updateFloatingSaveBar();
              if (ok) setView(view, { force: true });
            } },
          ],
        });
        return;
      }
    }
    if (state.view === 'network' && view !== 'network' && state.addonInstances.playit && state.addonInstances.playit.destroy) {
      state.addonInstances.playit.destroy();
      delete state.addonInstances.playit;
    }
    state.view = view;
    if (!opts.fromHistory) updateLocationHash(view, view === 'settings' ? (state.settingsTab || 'server') : null);
    closeMobileSidebar();
    for (const nav of $$('.nav-item')) nav.classList.toggle('active', nav.dataset.view === view);
    const meta = VIEW_META[view];
    const title = $('#view-title');
    const sub = $('#view-subtitle');
    if (title) title.textContent = meta[0];
    if (sub) sub.textContent = meta[1];
    updateFleetAuthGate();
    if (view !== 'servers' && (state.activeConnState === 'auth_required' || state.activeConnState === 'offline')) return;
    if (view === 'overview') {
      refreshStatus();
      loadOverviewMetrics();
      loadOverviewNetworkInfo();
      scrollLogsToBottom('mini');
    } else if (view === 'console') {
      const filter = $('#console-filter');
      setConsoleFilter(filter ? filter.value : '');
      loadConsoleAutocomplete();
      scrollLogsToBottom('full');
      const input = $('#console-input');
      if (input) input.focus();
    } else if (view === 'mods') {
      populateModMcSelect();
      initModsView();
    } else if (view === 'files') {
      loadFilesDir(filesState.dir || '');
    } else if (view === 'version') {
      renderVersionCurrent();
      loadVersionView();
      loadSnapshots();
    } else if (view === 'settings') {
      switchSettingsTab(state.settingsTab || 'server');
    } else if (view === 'players') {
      ensureAssetMeta().catch(() => {});
      loadPlayers();
    } else if (view === 'network') {
      loadNetworkView();
    } else if (view === 'servers') {
      renderServersView();
      loadServers();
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

    // Interactive linked Overview cards & chips
    const linkActivate = (sel, fn) => {
      const n = $(sel);
      if (!n) return;
      n.addEventListener('click', fn);
      n.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } });
    };
    linkActivate('#ov-card-players', () => setView('players'));
    linkActivate('#ov-card-memory', () => openMemoryLimitModal());
    linkActivate('#ov-card-cpu', () => openCpuLimitModal());
    linkActivate('#ov-card-disk', () => openDiskLimitModal());
    linkActivate('#ov-chip-address', () => setView('network'));
    bindClick('#ov-copy-address', () => {
      const addr = $('#ov-address') ? $('#ov-address').textContent.trim() : '';
      if (addr && addr !== '—') copyText(addr);
    });
    linkActivate('#ov-chip-version', () => setView('version'));
    linkActivate('#ov-chip-tps', () => setView('console'));
    bindClick('#ov-motd-edit-btn', openOverviewMotdEditor);
    bindClick('#ov-mc-icon-btn', (e) => {
      e.stopPropagation();
      openServerIconEditor();
    });
    const ovMcPreview = $('#ov-mc-preview');
    if (ovMcPreview) {
      ovMcPreview.addEventListener('click', (e) => {
        if (e.target.closest('#ov-mc-icon-btn')) return;
        openOverviewMotdEditor();
      });
      ovMcPreview.addEventListener('keydown', (e) => {
        if (e.target !== ovMcPreview) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openOverviewMotdEditor();
        }
      });
    }

    // Browser Back / Forward navigation & unsaved tab-close guard
    window.addEventListener('popstate', () => {
      if (!state.user) return;
      if ((isConfigDirty() || isFilesDirty())) {
        const curHash = state.view === 'settings' ? `#settings/${state.settingsTab || 'server'}` : `#${state.view}`;
        if (location.hash !== curHash) {
          history.pushState({ view: state.view, subTab: state.settingsTab }, '', curHash);
          toast('Save or discard your edits before navigating away.', 'warn');
          return;
        }
      }
      applyHashRoute();
    });
    window.addEventListener('beforeunload', (e) => {
      if (isConfigDirty() || isFilesDirty()) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
    const cfgRaw = $('#cfg-raw');
    if (cfgRaw) cfgRaw.addEventListener('input', updateFloatingSaveBar);
    bindClick('#floating-save-btn', async () => {
      if (isFilesDirty() && (state.view === 'files' || !isConfigDirty())) await saveActiveFile();
      else if (isConfigDirty()) await saveConfig();
      updateFloatingSaveBar();
    });
    bindClick('#floating-discard-btn', () => {
      if (isFilesDirty() && (state.view === 'files' || !isConfigDirty())) {
        const ta = $('#files-textarea'); if (ta) ta.value = filesState.original;
        updateFilesEditorView();
      } else if (isConfigDirty() && state.config) {
        state.config.draft = { ...state.config.properties };
        const rawEl = $('#cfg-raw'); if (rawEl) rawEl.value = state.config.raw || '';
        renderConfig();
      }
      updateFloatingSaveBar();
    });

    // Console
    const consoleForm = $('#console-form');
    if (consoleForm) {
      consoleForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = $('#console-input');
        if (!input) return;
        const cmd = input.value.replace(/^\/+/, '').trim().replace(/\s+/g, ' ');
        if (!cmd) return;
        consoleAcListOpen = false;
        const b = $('#console-autocomplete'); if (b) b.classList.add('hidden');
        updateConsoleGhost('', []);
        if (!(await submitConsoleCommand(cmd))) return;
        input.value = '';
        state.cmdIdx = -1;
      });
    }
    const consoleInput = $('#console-input');
    if (consoleInput) {
      consoleInput.addEventListener('input', () => {
        consoleAcIdx = 0;
        consoleAcListOpen = false;
        renderConsoleAutocomplete(false);
      });
      consoleInput.addEventListener('blur', () => {
        setTimeout(() => {
          consoleAcListOpen = false;
          const b = $('#console-autocomplete'); if (b) b.classList.add('hidden');
          updateConsoleGhost('', []);
        }, 120);
      });
      consoleInput.addEventListener('keydown', (e) => {
        const acBox = $('#console-autocomplete');
        const acOpen = acBox && !acBox.classList.contains('hidden') && acBox.children.length > 0;
        if (e.key === 'Tab') {
          const items = getConsoleSuggestions(consoleInput.value);
          if (!items.length) return;
          e.preventDefault();
          if (items.length === 1) {
            const pick = items[0];
            consoleInput.value = pick.insert + (pick.trailingSpace ? ' ' : '');
            consoleAcListOpen = false;
            renderConsoleAutocomplete(false);
            return;
          }
          // Multiple matches: first Tab fills common prefix & reveals list; subsequent Tab cycles!
          if (!acOpen) {
            const cp = commonPrefix(items.map((i) => i.insert));
            const hadSlash = consoleInput.value.trimStart().startsWith('/');
            const cleanCur = consoleInput.value.replace(/^\/+/, '').trim().replace(/\s+/g, ' ');
            if (cp && cp.length > cleanCur.length) {
              consoleInput.value = (hadSlash ? '/' : '') + cp;
              consoleAcIdx = 0;
            }
            renderConsoleAutocomplete(true);
          } else {
            consoleAcIdx = (consoleAcIdx + 1) % items.length;
            renderConsoleAutocomplete(true);
          }
          return;
        }
        if (e.key === 'Enter') {
          if (acOpen) {
            const items = getConsoleSuggestions(consoleInput.value);
            const pick = items[Math.max(0, Math.min(consoleAcIdx, items.length - 1))];
            if (pick) {
              e.preventDefault();
              const hadSlash = consoleInput.value.trimStart().startsWith('/');
              consoleInput.value = (hadSlash ? '/' : '') + pick.insert + (pick.trailingSpace ? ' ' : '');
              consoleAcListOpen = false;
              acBox.classList.add('hidden');
              updateConsoleGhost('', []);
              renderConsoleAutocomplete(false);
              return;
            }
          }
          consoleAcListOpen = false;
          if (acBox) acBox.classList.add('hidden');
          updateConsoleGhost('', []);
          return;
        }
        if (e.key === 'Escape' && acOpen) {
          e.preventDefault();
          consoleAcListOpen = false;
          acBox.classList.add('hidden');
          return;
        }
        if (e.key === 'ArrowUp') {
          if (acOpen) {
            e.preventDefault();
            consoleAcIdx = (consoleAcIdx - 1 + acBox.children.length) % acBox.children.length;
            renderConsoleAutocomplete(true);
            return;
          }
          if (!state.cmdHistory.length) return;
          e.preventDefault();
          if (state.cmdIdx === -1) state.cmdIdx = state.cmdHistory.length;
          state.cmdIdx = Math.max(0, state.cmdIdx - 1);
          consoleInput.value = state.cmdHistory[state.cmdIdx] || '';
        } else if (e.key === 'ArrowDown') {
          if (acOpen) {
            e.preventDefault();
            consoleAcIdx = (consoleAcIdx + 1) % acBox.children.length;
            renderConsoleAutocomplete(true);
            return;
          }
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
      state.logs = [];
      state.consoleCleared = true;
      renderAllLogs();
      const mini = $('#ov-console-mini');
      if (mini) mini.replaceChildren(el('div', { class: 'mini-empty' }, 'Console output will appear here when the server starts.'));
      toast('Console cleared', 'info', 1800);
    });
    bindClick('#console-download', () => {
      const txt = state.logs.map((l) => `[${fmtTime(l.t || Date.now())}] ${l.line || ''}`).join('\n');
      const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${state.activeServerId || 'minecraft'}-console.log`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    for (const pill of $$('#console-level-pills [data-log-level]')) {
      pill.addEventListener('click', () => {
        state.consoleLevel = pill.dataset.logLevel || 'all';
        for (const p of $$('#console-level-pills [data-log-level]')) p.classList.toggle('active', p === pill);
        const f = $('#console-filter');
        setConsoleFilter(f ? f.value : '');
      });
    }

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
    const modType = $('#mod-type');
    if (modType) modType.addEventListener('change', () => runModSearch(true));
    const modAdvToggle = $('#mod-adv-toggle');
    const modAdvPanel = $('#mod-adv-panel');
    if (modAdvToggle && modAdvPanel) {
      modAdvToggle.addEventListener('click', () => {
        const isHidden = modAdvPanel.classList.toggle('hidden');
        modAdvToggle.setAttribute('aria-expanded', String(!isHidden));
        modAdvToggle.textContent = isHidden ? 'Advanced filters ▾' : 'Advanced filters ▴';
      });
    }
    for (const selId of ['#mod-server-side', '#mod-environment', '#mod-min-downloads', '#mod-license', '#mod-open-source']) {
      const node = $(selId);
      if (node) node.addEventListener('change', () => runModSearch(true));
    }
    bindClick('#mod-filters-clear', () => {
      state.search.categories = [];
      state.search.serverSide = 'compatible';
      state.search.environment = '';
      state.search.minDownloads = 0;
      state.search.license = '';
      state.search.openSource = false;
      for (const cb of $$('#mod-category-checks input[type="checkbox"]')) cb.checked = false;
      if ($('#mod-server-side')) $('#mod-server-side').value = 'compatible';
      if ($('#mod-environment')) $('#mod-environment').value = '';
      if ($('#mod-min-downloads')) $('#mod-min-downloads').value = '0';
      if ($('#mod-license')) $('#mod-license').value = '';
      if ($('#mod-open-source')) $('#mod-open-source').checked = false;
      updateModFilterBadge();
      runModSearch(true);
    });
    bindClick('#mod-load-more', () => {
      const S = state.search;
      if (S.loading || S.offset + S.limit >= S.total) return;
      S.offset += S.limit;
      runModSearch(false, true);
    });
    const modMc = $('#mod-mc');
    if (modMc) modMc.addEventListener('change', () => runModSearch(true));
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
    bindClick('#snapshot-create', createSnapshot);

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

    // Mobile drawer
    const mobileBtn = $('#mobile-menu-btn');
    const backdrop = $('#sidebar-backdrop');
    if (mobileBtn) mobileBtn.addEventListener('click', () => {
      const sb = $('#sidebar');
      const open = sb ? sb.classList.toggle('open') : false;
      mobileBtn.setAttribute('aria-expanded', String(open));
      if (backdrop) backdrop.classList.toggle('hidden', !open);
    });
    if (backdrop) backdrop.addEventListener('click', closeMobileSidebar);

    // Fleet switcher, offline gate & remote server auth gate
    const serverSel = $('#fleet-server-select');
    if (serverSel) {
      serverSel.addEventListener('change', () => {
        if (serverSel.value) selectServer(serverSel.value);
      });
    }
    const authBack = $('#fleet-auth-back');
    if (authBack) authBack.addEventListener('click', () => setView('servers'));
    const offBack = $('#fleet-offline-back');
    if (offBack) offBack.addEventListener('click', () => setView('servers'));
    const offStart = $('#fleet-offline-start');
    if (offStart) offStart.addEventListener('click', () => {
      const rec = activeServerRecord();
      if (rec) confirmRemoteServerAction(rec, 'start');
    });
    const authForm = $('#fleet-auth-form');
    if (authForm) {
      authForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = $('#fleet-auth-error');
        const submit = $('#fleet-auth-submit');
        if (errEl) errEl.classList.add('hidden');
        if (submit) submit.disabled = true;
        try {
          const username = $('#fleet-auth-user')?.value.trim() || 'admin';
          const password = $('#fleet-auth-pass')?.value || '';
          const res = await api('POST', `/api/fleet/${encodeURIComponent(state.activeServerId)}/connect`, { username, password });
          state.remoteAuthNeeded = false;
          state.activeConnState = 'connected';
          if (res && Array.isArray(res.addons)) state.addons = res.addons;
          toast('Connected to server', 'success');
          loadServers().catch(() => {});
          await initAddonsForActiveServer();
          connectEvents();
          refreshStatus();
          setView(state.view === 'servers' ? 'overview' : state.view);
        } catch (err) {
          if (errEl) {
            errEl.textContent = err.message || 'Sign in failed';
            errEl.classList.remove('hidden');
          }
        } finally {
          if (submit) submit.disabled = false;
        }
      });
    }

    // Consolidated settings tabs
    for (const b of $$('[data-settings-tab]')) {
      b.addEventListener('click', () => switchSettingsTab(b.dataset.settingsTab));
    }
    bindClick('#sched-add-btn', () => openScheduleModal(null));
    for (const b of $$('#ov-chart-range [data-metrics-range]')) {
      b.addEventListener('click', () => loadOverviewMetrics(b.dataset.metricsRange));
    }

    // Multi-server orchestrator
    bindClick('#servers-refresh', () => loadServers());
    bindClick('#servers-create-btn', openCreateServerWizard);
    bindClick('#servers-stop-others', confirmStopOtherServers);
    bindClick('#fleet-cleanup-btn', confirmCleanupOrphans);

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
    for (const b of $$('#view-players [data-player-action]')) {
      b.addEventListener('click', async () => {
        const act = b.dataset.playerAction;
        const ok = await playerAction(act);
        if (ok && (act === 'whitelist-on' || act === 'whitelist-off')) {
          if (!state.settingsSummary) state.settingsSummary = {};
          state.settingsSummary['white-list'] = act === 'whitelist-on' ? 'true' : 'false';
          renderPlayersView();
        }
      });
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
