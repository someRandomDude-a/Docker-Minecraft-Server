'use strict';

/**
 * Playit.gg optional addon module for Obsidian Panel.
 *
 * Exposes all /api/playit* routes and manages paired agent container lifecycle
 * hooks without coupling the core panel to playit.
 */

const { PlayitManager } = require('./playit');
const storage = require('../../lib/storage');
const { httpError } = require('../../lib/util');

module.exports = function createPlayitAddon(ctx) {
  const playit = new PlayitManager({
    serverDir: ctx.serverDir,
    dataDir: ctx.dataDir,
    onActivity: ctx.onActivity,
  });

  let startTimer = null;

  return {
    id: 'playit',
    manager: playit,

    async init() {
      await playit.init();
    },

    onStart() {
      startTimer = setTimeout(async () => {
        startTimer = null;
        if (ctx.isShuttingDown()) return;
        try {
          const state = await playit.getState();
          if (!state.secretKey) return;
          const settings = await storage.readPanelSettings(ctx.dataDir);
          if (!settings.playit.autoStartAgent) return;
          const status = await playit.startAgent({ pull: settings.playit.pullImageOnStart });
          if (status && status.running) console.log('[panel:playit] Paired playit agent container is running.');
        } catch (err) {
          console.warn(`[panel:playit] Agent auto-start skipped: ${err.message}`);
          ctx.onActivity(`Playit agent auto-start skipped: ${err.message}`, 'warn');
        }
      }, 1500);
      if (startTimer.unref) startTimer.unref();
    },

    async onShutdown() {
      if (startTimer) { clearTimeout(startTimer); startTimer = null; }
      try {
        await playit.stopAgent();
      } catch {
        /* Docker may be unavailable or the agent may not exist */
      }
    },

    async handleApi(req, res, url, { sendJson, readJsonBody }) {
      const pathname = url.pathname;
      const method = req.method.toUpperCase();
      if (!pathname.startsWith('/api/playit')) return false;

      if (pathname === '/api/playit' && method === 'GET') {
        const status = await playit.getStatus({ refreshAgent: url.searchParams.get('refresh') === '1' });
        sendJson(res, 200, status);
        return true;
      }

      if (pathname === '/api/playit/link/start' && method === 'POST') {
        let body = {};
        try { body = await readJsonBody(req); } catch (err) { if (err.status !== 415) throw err; }
        const link = await playit.startLink({
          label: typeof body.label === 'string' ? body.label : null,
          attach: body.attach === undefined ? undefined : body.attach !== false,
          upgradeAccountId: typeof body.upgradeAccountId === 'string' ? body.upgradeAccountId : null,
        });
        sendJson(res, 200, { link });
        return true;
      }

      if (pathname === '/api/playit/link/poll' && method === 'POST') {
        const poll = await playit.pollLink();
        sendJson(res, 200, { poll });
        return true;
      }

      if (pathname === '/api/playit/link/cancel' && method === 'POST') {
        sendJson(res, 200, playit.cancelLink());
        return true;
      }

      if (pathname === '/api/playit/network' && method === 'POST') {
        const body = await readJsonBody(req);
        const result = await playit.setInternalIp(body.internalIp);
        sendJson(res, 200, { ...result, status: await playit.getStatus({ refreshAgent: false }) });
        return true;
      }

      if (pathname === '/api/playit/compare' && method === 'GET') {
        const tunnels = await playit.listTunnels().catch(() => []);
        const comparison = await playit.compareTunnelsWithServer(tunnels);
        sendJson(res, 200, comparison);
        return true;
      }

      if ((pathname === '/api/playit/key' || pathname === '/api/playit/accounts/key') && method === 'POST') {
        const body = await readJsonBody(req);
        if (typeof body.secretKey !== 'string') throw httpError(400, 'secretKey is required');
        const result = await playit.setManualKey(body.secretKey, {
          start: body.start !== false,
          label: typeof body.label === 'string' ? body.label : null,
          attach: body.attach !== false,
        });
        sendJson(res, 200, { ok: true, ...result, status: await playit.getStatus({ refreshAgent: true }) });
        return true;
      }

      const playitAcctMatch = pathname.match(/^\/api\/playit\/accounts\/(acct_[A-Za-z0-9_-]{6,40})(?:\/(attach|detach|rename|upgrade|tunnels))?(?:\/([A-Za-z0-9][A-Za-z0-9_-]{7,79})(?:\/(attach|delete))?)?$/);
      if (playitAcctMatch) {
        const acctId = playitAcctMatch[1];
        const sub = playitAcctMatch[2] || '';
        const tunnelId = playitAcctMatch[3] || '';
        const tAction = playitAcctMatch[4] || '';
        if (!sub && method === 'DELETE') {
          const deleteTunnels = url.searchParams.get('deleteTunnels') === '1';
          const result = await playit.removeAccount(acctId, { deleteTunnels });
          sendJson(res, 200, { ok: true, ...result, status: await playit.getStatus({ refreshAgent: true }) });
          return true;
        }
        if (sub === 'upgrade' && method === 'POST') {
          const link = await playit.startLink({ upgradeAccountId: acctId });
          sendJson(res, 200, { ok: true, link });
          return true;
        }
        if (sub === 'attach' && method === 'POST') {
          let body = {};
          try { body = await readJsonBody(req); } catch (err) { if (err.status !== 415) throw err; }
          const result = await playit.attachAccount(acctId, { start: body.start !== false });
          sendJson(res, 200, { ok: true, ...result, status: await playit.getStatus({ refreshAgent: true }) });
          return true;
        }
        if (sub === 'detach' && method === 'POST') {
          const result = await playit.detachAccount(acctId);
          sendJson(res, 200, { ok: true, ...result, status: await playit.getStatus({ refreshAgent: true }) });
          return true;
        }
        if (sub === 'rename' && method === 'POST') {
          const body = await readJsonBody(req);
          const result = await playit.renameAccount(acctId, body.label);
          sendJson(res, 200, { ok: true, ...result, status: await playit.getStatus({ refreshAgent: false }) });
          return true;
        }
        if (sub === 'tunnels' && !tunnelId && method === 'POST') {
          const body = await readJsonBody(req);
          const created = await playit.createTunnel({
            name: body.name,
            localPort: body.localPort,
            localIp: body.localIp,
            portType: body.portType,
            region: body.region,
          }, acctId);
          sendJson(res, 200, { ok: true, tunnel: created, status: await playit.getStatus({ refreshAgent: true }) });
          return true;
        }
        if (sub === 'tunnels' && tunnelId && tAction === 'attach' && method === 'POST') {
          let body = {};
          try { body = await readJsonBody(req); } catch (err) { if (err.status !== 415) throw err; }
          const result = await playit.attachTunnelToServer(acctId, tunnelId, body.localPort || null);
          sendJson(res, 200, { ok: true, ...result, status: await playit.getStatus({ refreshAgent: true }) });
          return true;
        }
        if (sub === 'tunnels' && tunnelId && tAction === 'delete' && method === 'POST') {
          await playit.deleteTunnel(tunnelId, acctId);
          sendJson(res, 200, { ok: true, status: await playit.getStatus({ refreshAgent: true }) });
          return true;
        }
        if (sub === 'tunnels' && tunnelId && !tAction && method === 'POST') {
          const body = await readJsonBody(req);
          await playit.updateTunnel(tunnelId, {
            name: body.name,
            localIp: body.localIp,
            localPort: body.localPort,
            enabled: body.enabled,
          }, acctId);
          sendJson(res, 200, { ok: true, status: await playit.getStatus({ refreshAgent: true }) });
          return true;
        }
      }

      if (pathname === '/api/playit/unlink' && method === 'POST') {
        const body = await readJsonBody(req);
        const result = await playit.unlink({ deleteTunnels: body.deleteTunnels === true });
        sendJson(res, 200, { ok: true, ...result, status: await playit.getStatus({ refreshAgent: true }) });
        return true;
      }

      if (pathname === '/api/playit/tunnels' && method === 'GET') {
        sendJson(res, 200, { tunnels: await playit.listTunnels() });
        return true;
      }

      if (pathname === '/api/playit/tunnels' && method === 'POST') {
        const body = await readJsonBody(req);
        const created = await playit.createTunnel({
          name: body.name,
          localPort: body.localPort,
          localIp: body.localIp,
          portType: body.portType,
          region: body.region,
        });
        sendJson(res, 200, { ok: true, tunnel: created, tunnels: await playit.listTunnels().catch(() => []) });
        return true;
      }

      const playitTunnelMatch = pathname.match(/^\/api\/playit\/tunnels\/([A-Za-z0-9][A-Za-z0-9_-]{7,79})(\/delete)?$/);
      if (playitTunnelMatch && method === 'POST') {
        const tunnelId = playitTunnelMatch[1];
        if (playitTunnelMatch[2] === '/delete') {
          await playit.deleteTunnel(tunnelId);
          sendJson(res, 200, { ok: true, tunnels: await playit.listTunnels().catch(() => []) });
          return true;
        }
        const body = await readJsonBody(req);
        await playit.updateTunnel(tunnelId, {
          name: body.name,
          localIp: body.localIp,
          localPort: body.localPort,
          enabled: body.enabled,
        });
        sendJson(res, 200, { ok: true, tunnels: await playit.listTunnels().catch(() => []) });
        return true;
      }

      const playitAgentMatch = pathname.match(/^\/api\/playit\/agent\/(start|stop|restart|recreate|remove)$/);
      if (playitAgentMatch && method === 'POST') {
        const action = playitAgentMatch[1];
        let body = {};
        try { body = await readJsonBody(req); } catch (err) { if (err.status !== 415) throw err; }
        let result;
        if (action === 'start') result = await playit.startAgent({ pull: body.pull === true });
        else if (action === 'stop') result = await playit.stopAgent();
        else if (action === 'restart') result = await playit.restartAgent({ pull: body.pull === true });
        else if (action === 'recreate') result = await playit.recreateAgent({ pull: body.pull !== false });
        else result = await playit.removeAgent();
        sendJson(res, 200, { ok: true, result, status: await playit.getStatus({ refreshAgent: true }) });
        return true;
      }

      if (pathname === '/api/playit/logs' && method === 'GET') {
        sendJson(res, 200, await playit.getAgentLogs({ tail: url.searchParams.get('tail') || '200' }));
        return true;
      }

      if (pathname === '/api/playit/routing' && method === 'POST') {
        const body = await readJsonBody(req);
        const result = await playit.setRouting({ disableIp6: body.disableIp6 === true, automatic: body.automatic !== false });
        sendJson(res, 200, { ok: true, ...result });
        return true;
      }

      throw httpError(404, 'Not found');
    },
  };
};
