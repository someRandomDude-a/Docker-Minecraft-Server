'use strict';

/**
 * Optional addon loader for Obsidian Panel.
 *
 * Addons live in `panel/addons/<id>/` with a `manifest.json` and `index.js`.
 * Removing an addon folder (or disabling it via env `PANEL_ENABLE_<ID>=false`)
 * cleanly omits its API routes, frontend assets and background hooks so the
 * core panel stays completely self-contained.
 */

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const ADDON_ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;

async function readManifest(dir) {
  try {
    const raw = await fsp.readFile(path.join(dir, 'manifest.json'), 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (!ADDON_ID_RE.test(String(parsed.id || ''))) return null;
    return {
      id: String(parsed.id),
      name: String(parsed.name || parsed.id),
      version: String(parsed.version || '1.0.0'),
      description: String(parsed.description || ''),
      optional: parsed.optional !== false,
      clientScript: typeof parsed.clientScript === 'string' ? parsed.clientScript : null,
      clientStyle: typeof parsed.clientStyle === 'string' ? parsed.clientStyle : null,
    };
  } catch {
    return null;
  }
}

function isEnabledByEnv(id) {
  const envKey = `PANEL_ENABLE_${String(id).toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
  const raw = process.env[envKey];
  if (raw === undefined || raw === '') return true;
  return !/^(0|false|no|off)$/i.test(String(raw).trim());
}

async function loadAddons(addonsDir, context) {
  const loaded = [];
  const byId = new Map();

  let entries = [];
  try {
    entries = await fsp.readdir(addonsDir, { withFileTypes: true });
  } catch {
    entries = [];
  }

  for (const ent of entries) {
    if (!ent.isDirectory() || !ADDON_ID_RE.test(ent.name)) continue;
    const dir = path.join(addonsDir, ent.name);
    const manifest = await readManifest(dir);
    if (!manifest) continue;

    const enabled = isEnabledByEnv(manifest.id);
    if (!enabled) {
      loaded.push({ manifest, enabled: false, instance: null, dir });
      continue;
    }

    const entryFile = path.join(dir, 'index.js');
    if (!fs.existsSync(entryFile)) {
      loaded.push({ manifest, enabled: false, instance: null, dir });
      continue;
    }

    try {
      const factory = require(entryFile);
      const instance = typeof factory === 'function' ? factory({ ...context, addonDir: dir, manifest }) : factory;
      if (instance && typeof instance.init === 'function') {
        await instance.init();
      }
      const record = { manifest, enabled: true, instance, dir };
      loaded.push(record);
      byId.set(manifest.id, record);
    } catch (err) {
      console.warn(`[panel] Failed to load addon "${manifest.id}":`, err.message);
      loaded.push({ manifest, enabled: false, error: err.message, instance: null, dir });
    }
  }

  return {
    list() {
      return loaded.map((a) => ({
        id: a.manifest.id,
        name: a.manifest.name,
        version: a.manifest.version,
        description: a.manifest.description,
        optional: a.manifest.optional,
        installed: true,
        enabled: a.enabled,
        error: a.error || null,
        clientScript: a.enabled && a.manifest.clientScript ? `/addons/${a.manifest.id}/${a.manifest.clientScript}` : null,
        clientStyle: a.enabled && a.manifest.clientStyle ? `/addons/${a.manifest.id}/${a.manifest.clientStyle}` : null,
      }));
    },

    has(id) {
      return byId.has(id);
    },

    get(id) {
      const rec = byId.get(id);
      return rec ? rec.instance : null;
    },

    async handleApi(req, res, url, helpers) {
      for (const rec of byId.values()) {
        if (rec.instance && typeof rec.instance.handleApi === 'function') {
          const handled = await rec.instance.handleApi(req, res, url, helpers);
          if (handled) return true;
        }
      }
      return false;
    },

    async serveStatic(req, res, pathname) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return false;
      const m = pathname.match(/^\/addons\/([a-z0-9][a-z0-9_-]{0,31})\/([A-Za-z0-9_.-]+)$/);
      if (!m) return false;
      const rec = byId.get(m[1]);
      if (!rec) return false;
      const file = m[2];
      if (!/^[A-Za-z0-9_.-]+\.(?:js|css|svg|json)$/.test(file)) return false;
      const allowed = new Set([rec.manifest.clientScript, rec.manifest.clientStyle].filter(Boolean));
      if (!allowed.has(file)) return false;
      const full = path.join(rec.dir, file);
      try {
        const data = await fsp.readFile(full);
        const type = file.endsWith('.js')
          ? 'text/javascript; charset=utf-8'
          : file.endsWith('.css')
            ? 'text/css; charset=utf-8'
            : file.endsWith('.svg')
              ? 'image/svg+xml'
              : 'application/json; charset=utf-8';
        const headers = {
          'Content-Type': type,
          'Cache-Control': 'no-cache',
          'Content-Length': data.length,
          'X-Content-Type-Options': 'nosniff',
        };
        if (file.endsWith('.svg')) headers['Content-Security-Policy'] = "default-src 'none'; sandbox";
        res.writeHead(200, headers);
        if (req.method === 'HEAD') res.end();
        else res.end(data);
        return true;
      } catch {
        return false;
      }
    },

    onStart() {
      for (const rec of byId.values()) {
        if (rec.instance && typeof rec.instance.onStart === 'function') {
          Promise.resolve(rec.instance.onStart()).catch((err) => {
            console.warn(`[panel] Addon "${rec.manifest.id}" start error:`, err.message);
          });
        }
      }
    },

    async onShutdown() {
      for (const rec of byId.values()) {
        if (rec.instance && typeof rec.instance.onShutdown === 'function') {
          try {
            await rec.instance.onShutdown();
          } catch {
            /* ignore */
          }
        }
      }
    },
  };
}

module.exports = { loadAddons };
