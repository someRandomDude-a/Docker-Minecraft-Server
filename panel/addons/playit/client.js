'use strict';

/**
 * Playit.gg optional frontend addon module.
 * Loaded dynamically from /addons/playit/client.js only when the addon is installed.
 */

(function () {
  window.__OBS_ADDONS__ = window.__OBS_ADDONS__ || {};

  window.__OBS_ADDONS__.playit = {
    id: 'playit',
    mount(root, ctx) {
      const { el, btn, api, openModal, confirmDialog, toast, reportError, iconHtml, fmtDate, copyText } = ctx;
      let data = null;
      let loading = false;
      let linkTimer = null;
      let tunnelFilter = 'all';

      const stopPolling = () => {
        if (linkTimer) { clearInterval(linkTimer); linkTimer = null; }
      };

      const formatLinkStatus = (status) => ({
        WaitingForUserVisit: 'Open the link to approve',
        WaitingForUser: 'Waiting for approval…',
        UserAccepted: 'Approved — linking…',
        UserRejected: 'Rejected on playit.gg',
        linked: 'Linked',
        expired: 'Code expired',
        error: 'Link failed',
      }[status] || status || 'Waiting');

      const dockerWarn = el('div', { class: 'notice notice-warn hidden' });
      const acctBadge = el('span', { class: 'badge badge-muted' }, 'Loading');
      const acctSub = el('p', {}, 'Manage playit accounts & attach one to this server');
      const acctBody = el('div', { class: 'playit-body' });

      const ctrBadge = el('span', { class: 'badge badge-muted' }, '—');
      const ctrBody = el('div', { class: 'playit-body' });
      const ctrActions = el('div', { class: 'inline-actions' });

      const filterSel = el('select', { class: 'select select-sm', title: 'Filter by account' });
      const newTunBtn = btn('New tunnel', 'btn btn-primary btn-sm', { icon: 'plus', onClick: () => openTunnelModal(null) });
      const tunList = el('div', { class: 'tunnel-list' });
      const tunEmpty = el('div', { class: 'empty-state hidden' },
        el('span', { class: 'empty-icon', html: iconHtml('network') }),
        el('h3', {}, 'No tunnels yet'),
        el('p', {}, 'Create a tunnel to expose this server through playit.gg.')
      );

      const settingsForm = el('form', { class: 'playit-settings-form', autocomplete: 'off' });
      const logsPre = el('pre', { class: 'agent-log' }, 'Click Refresh to view agent logs.');

      const load = async (opts = {}) => {
        if (loading) return;
        loading = true;
        try {
          data = await api('GET', `/api/playit${opts.refresh ? '?refresh=1' : ''}`);
          render();
          if (data.link && data.link.status && !['linked', 'UserRejected', 'error', 'expired'].includes(data.link.status)) {
            if (!linkTimer) linkTimer = setInterval(pollLink, 2200);
          } else {
            stopPolling();
          }
        } catch (err) {
          reportError(err, 'Could not load playit status');
        } finally {
          loading = false;
        }
      };

      const pollLink = async () => {
        try {
          const res = await api('POST', '/api/playit/link/poll');
          const p = res && res.poll;
          if (!data) return;
          if (p && p.status === 'linked') {
            stopPolling();
            toast(p.upgraded ? 'Account upgraded to self-managed!' : 'Playit account linked!', 'success', 5500);
            data.link = null;
            await load({ refresh: true });
            return;
          }
          if (p) {
            data.link = p;
            if (['UserRejected', 'error', 'expired'].includes(p.status)) {
              stopPolling();
              if (p.error) toast(p.error, 'error', 6000);
            }
          }
          renderAccounts();
        } catch (err) {
          stopPolling();
          reportError(err, 'Could not check link status');
        }
      };

      const loadLogs = async () => {
        logsPre.textContent = 'Loading…';
        try {
          const res = await api('GET', '/api/playit/logs?tail=200');
          if (!res || !res.exists) logsPre.textContent = 'Agent container has not been created yet.';
          else if (!res.logs || !res.logs.length) logsPre.textContent = 'No log lines yet.';
          else logsPre.textContent = res.logs.join('\n');
        } catch (err) {
          logsPre.textContent = `Error: ${err.message}`;
        }
      };

      const startUpgradeLogin = async (acct) => {
        try {
          const res = await api('POST', `/api/playit/accounts/${encodeURIComponent(acct.id)}/upgrade`, {});
          if (data && res && res.link) {
            data.link = res.link;
            renderAccounts();
            stopPolling();
            linkTimer = setInterval(pollLink, 2200);
            if (res.link.link) window.open(res.link.link, '_blank', 'noopener,noreferrer');
            toast('Approve the login on playit.gg to upgrade this account', 'info', 5500);
          }
        } catch (err) {
          reportError(err, 'Could not start upgrade login');
        }
      };

      const openAddModal = () => {
        const labelInput = el('input', { class: 'input', type: 'text', maxlength: '60', placeholder: 'e.g. Main playit' });
        const attachBox = el('input', { type: 'checkbox', checked: true });
        const keyInput = el('input', { class: 'input', type: 'password', placeholder: 'Agent secret key', spellcheck: 'false', autocomplete: 'off' });
        const modal = openModal({
          title: 'Add Playit.gg account',
          subtitle: 'Link via browser for full tunnel control, or paste an existing key.',
          body: el('div', { class: 'playit-add-modal' },
            el('label', { class: 'field' }, el('span', {}, 'Account name'), labelInput),
            el('label', { class: 'check-inline' }, attachBox, el('span', {}, 'Attach to this server now')),
            el('div', { class: 'playit-add-card glass-inset' },
              el('strong', {}, 'Login with playit.gg (Recommended)'),
              el('p', { class: 'inline-hint', style: 'margin:0' }, 'Creates a self-managed agent so tunnels can be edited right here.'),
              btn('Start browser login', 'btn btn-primary btn-sm', {
                icon: 'link',
                onClick: async () => {
                  try {
                    const res = await api('POST', '/api/playit/link/start', { label: labelInput.value.trim() || undefined, attach: attachBox.checked });
                    if (data && res && res.link) {
                      data.link = res.link;
                      renderAccounts();
                      stopPolling();
                      linkTimer = setInterval(pollLink, 2200);
                      if (res.link.link) window.open(res.link.link, '_blank', 'noopener,noreferrer');
                    }
                    modal.close();
                  } catch (err) { reportError(err, 'Could not start linking'); }
                },
              })
            ),
            el('div', { class: 'playit-add-card glass-inset' },
              el('strong', {}, 'Paste secret key'),
              el('p', { class: 'inline-hint', style: 'margin:0' }, 'Existing read-only keys can be upgraded via login anytime.'),
              el('div', { class: 'manual-key-row' }, keyInput,
                btn('Save key', 'btn btn-secondary btn-sm', {
                  icon: 'key',
                  onClick: async () => {
                    const secretKey = keyInput.value.trim();
                    if (!secretKey) { toast('Paste an agent secret key first', 'warn'); return; }
                    try {
                      const res = await api('POST', '/api/playit/accounts/key', {
                        secretKey,
                        label: labelInput.value.trim() || undefined,
                        attach: attachBox.checked,
                        start: attachBox.checked,
                      });
                      if (res && res.status) data = res.status;
                      render();
                      modal.close();
                      toast('Playit account added', 'success');
                    } catch (err) { reportError(err, 'Could not save key'); }
                  },
                })
              )
            )
          ),
          actions: [{ label: 'Close', class: 'btn btn-ghost' }],
        });
      };

      const openTunnelModal = (existing, accountIdHint = null) => {
        const P = data || {};
        const defaults = P.settings || {};
        const accounts = Array.isArray(P.accounts) ? P.accounts : [];
        const editable = accounts.filter((a) => a.isSelfManaged !== false);
        const isEdit = Boolean(existing && existing.id);
        const defAcct = (existing && existing.accountId) || accountIdHint || (editable.find((a) => a.isActive) || editable[0] || {}).id || '';
        const acctSel = el('select', { class: 'select' });
        for (const a of (isEdit ? accounts : editable)) acctSel.append(el('option', { value: a.id }, a.label));
        if (defAcct) acctSel.value = defAcct;
        if (isEdit) acctSel.disabled = true;
        const nameInp = el('input', { class: 'input', type: 'text', maxlength: '60', value: isEdit ? existing.name : (defaults.defaultTunnelName || 'Minecraft Java') });
        const ipInp = el('input', { class: 'input', type: 'text', value: isEdit ? (existing.localIp || '127.0.0.1') : '127.0.0.1' });
        const portInp = el('input', { class: 'input', type: 'number', min: '1', max: '65535', value: String(isEdit ? (existing.localPort || P.serverPort || 25565) : (P.serverPort || 25565)) });
        const protoSel = el('select', { class: 'select' },
          el('option', { value: 'both' }, 'TCP + UDP (Minecraft)'),
          el('option', { value: 'tcp' }, 'TCP'),
          el('option', { value: 'udp' }, 'UDP')
        );
        protoSel.value = isEdit ? (existing.portType || 'both') : (defaults.defaultTunnelProtocol || 'both');
        if (isEdit) protoSel.disabled = true;
        openModal({
          title: isEdit ? `Edit "${existing.name}"` : 'New tunnel',
          subtitle: `Routes traffic to ${ipInp.value}:${portInp.value} inside this server.`,
          body: el('div', { class: 'form-grid' },
            accounts.length ? el('label', { class: 'field' }, el('span', {}, 'Account'), acctSel) : null,
            el('label', { class: 'field' }, el('span', {}, 'Name'), nameInp),
            el('label', { class: 'field' }, el('span', {}, 'Protocol'), protoSel),
            el('label', { class: 'field' }, el('span', {}, 'Local IP'), ipInp),
            el('label', { class: 'field' }, el('span', {}, 'Local port'), portInp)
          ),
          actions: [
            { label: 'Cancel', class: 'btn btn-ghost' },
            {
              label: isEdit ? 'Save' : 'Create',
              class: 'btn btn-primary',
              icon: 'check',
              onClick: async () => {
                const name = nameInp.value.trim();
                const localIp = ipInp.value.trim();
                const localPort = Number(portInp.value);
                const targetAcct = acctSel.value || defAcct;
                if (name.length < 3) throw new Error('Name must be at least 3 characters');
                if (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535) throw new Error('Invalid port');
                const url = isEdit
                  ? `/api/playit/accounts/${encodeURIComponent(targetAcct)}/tunnels/${encodeURIComponent(existing.id)}`
                  : `/api/playit/accounts/${encodeURIComponent(targetAcct)}/tunnels`;
                const payload = isEdit ? { name, localIp, localPort } : { name, localIp, localPort, portType: protoSel.value };
                const res = await api('POST', url, payload);
                if (res && res.status) data = res.status;
                toast(isEdit ? 'Tunnel updated' : 'Tunnel created', 'success');
                render();
              },
            },
          ],
        });
      };

      const renderAccounts = () => {
        acctBody.replaceChildren();
        if (!data) { acctBody.append(el('div', { class: 'muted-empty' }, 'Loading…')); return; }
        const accounts = Array.isArray(data.accounts) ? data.accounts : [];
        const active = accounts.find((a) => a.isActive) || null;
        acctBadge.textContent = active ? `Active: ${active.label}` : (accounts.length ? `${accounts.length} saved` : 'None');
        acctBadge.className = `badge ${active ? 'badge-success' : 'badge-muted'}`;
        acctSub.textContent = active ? `${active.label} attached to this server` : 'Link an account for public addresses';

        const link = data.link;
        if (link && link.code && !['UserRejected', 'error', 'expired'].includes(link.status)) {
          const openA = el('a', { class: 'btn btn-primary btn-sm', href: link.link, target: '_blank', rel: 'noopener noreferrer' },
            el('span', { class: 'btn-icon', html: iconHtml('link') }), el('span', {}, 'Open playit.gg'));
          acctBody.append(el('div', { class: 'link-flow glass-inset' },
            el('div', { class: 'eyebrow' }, el('span', { class: 'pulse-dot' }), formatLinkStatus(link.status)),
            el('p', { class: 'link-steps' }, link.upgradeAccountId
              ? `Sign in on playit.gg to upgrade "${link.label || 'account'}" to editable self-managed access.`
              : `Approve "${link.label || 'new account'}" on playit.gg to connect it.`),
            el('div', { class: 'link-code-row' },
              el('code', { class: 'link-code', text: link.code }),
              btn('Copy code', 'btn btn-ghost btn-sm', { icon: 'copy', onClick: () => copyText(link.code) })
            ),
            el('div', { class: 'inline-actions' },
              openA,
              btn('Cancel', 'btn btn-ghost btn-sm', {
                onClick: async () => {
                  await api('POST', '/api/playit/link/cancel').catch(() => {});
                  stopPolling();
                  data.link = null;
                  renderAccounts();
                },
              })
            )
          ));
        }

        if (!accounts.length) {
          if (!link) {
            acctBody.append(el('div', { class: 'link-start' },
              el('p', { class: 'inline-hint', style: 'margin:0' }, 'Optional: connect a playit.gg account to get a public address without port forwarding.'),
              btn('Link playit account', 'btn btn-primary', { icon: 'link', onClick: openAddModal })
            ));
          }
          return;
        }

        const list = el('div', { class: 'playit-acct-list' });
        for (const a of accounts) {
          const readOnly = a.isSelfManaged === false;
          const actions = el('div', { class: 'tunnel-actions' });
          if (readOnly) {
            actions.append(btn('Login & Upgrade', 'btn btn-primary btn-sm', {
              icon: 'link',
              title: 'Sign in on playit.gg to convert this read-only account to self-managed',
              onClick: () => startUpgradeLogin(a),
            }));
          }
          if (!a.isActive) {
            actions.append(btn('Attach', 'btn btn-secondary btn-sm', {
              icon: 'link',
              onClick: async () => {
                try {
                  const res = await api('POST', `/api/playit/accounts/${encodeURIComponent(a.id)}/attach`, { start: true });
                  if (res && res.status) data = res.status;
                  render();
                  toast(`Attached "${a.label}"`, 'success');
                } catch (err) { reportError(err, 'Could not attach account'); }
              },
            }));
          } else {
            actions.append(btn('Detach', 'btn btn-ghost btn-sm', {
              onClick: async () => {
                try {
                  const res = await api('POST', `/api/playit/accounts/${encodeURIComponent(a.id)}/detach`, {});
                  if (res && res.status) data = res.status;
                  render();
                  toast('Detached (account saved)', 'info');
                } catch (err) { reportError(err, 'Could not detach account'); }
              },
            }));
          }
          actions.append(
            btn('Rename', 'btn btn-ghost btn-sm', {
              icon: 'edit',
              onClick: () => {
                const inp = el('input', { class: 'input', type: 'text', maxlength: '60', value: a.label || '' });
                openModal({
                  title: 'Rename account',
                  body: el('label', { class: 'field' }, el('span', {}, 'Label'), inp),
                  actions: [
                    { label: 'Cancel', class: 'btn btn-ghost' },
                    { label: 'Save', class: 'btn btn-primary', onClick: async () => {
                      const res = await api('POST', `/api/playit/accounts/${encodeURIComponent(a.id)}/rename`, { label: inp.value });
                      if (res && res.status) data = res.status;
                      render();
                    }},
                  ],
                });
              },
            }),
            btn('Remove', 'btn btn-danger-soft btn-sm', {
              icon: 'trash',
              onClick: () => confirmDialog({
                title: `Remove "${a.label}"?`,
                message: 'Removes this key from the panel. Existing tunnels remain on playit.gg.',
                confirmLabel: 'Remove',
                confirmClass: 'btn-danger',
                onConfirm: async () => {
                  const res = await api('DELETE', `/api/playit/accounts/${encodeURIComponent(a.id)}`);
                  if (res && res.status) data = res.status;
                  render();
                  toast('Account removed', 'success');
                },
              }),
            })
          );
          list.append(el('div', { class: `playit-acct-card${a.isActive ? ' active' : ''}` },
            el('div', { class: 'playit-acct-head' },
              el('div', { class: 'playit-acct-title' },
                el('strong', {}, a.label),
                a.isActive ? el('span', { class: 'badge badge-success' }, 'Attached') : null,
                el('span', { class: `badge ${readOnly ? 'badge-warn' : a.isSelfManaged ? 'badge-info' : 'badge-muted'}` }, readOnly ? 'Read-only' : a.isSelfManaged ? 'Editable' : 'Checking')
              ),
              el('div', { class: 'playit-acct-meta' },
                el('span', {}, `Agent: ${a.agentId ? String(a.agentId).slice(0, 8) : '—'}`),
                el('span', {}, `Key: ${a.keyHint || '••••'}`),
                el('span', {}, `${(a.tunnels || []).length} tunnel${(a.tunnels || []).length === 1 ? '' : 's'}`)
              ),
              readOnly ? el('span', { class: 'inline-hint', style: 'margin:0;color:var(--amber)' }, 'Read-only key — click "Login & Upgrade" to manage tunnels from here.') : null
            ),
            actions
          ));
        }
        acctBody.append(list);
      };

      const renderContainer = () => {
        ctrBody.replaceChildren();
        ctrActions.replaceChildren();
        if (!data) return;
        const C = data.container || {};
        dockerWarn.classList.toggle('hidden', Boolean(C.canManage));
        if (!C.canManage) {
          dockerWarn.replaceChildren(
            el('span', { class: 'notice-icon', html: iconHtml('warning') }),
            el('div', {}, el('strong', {}, 'Agent container unavailable'), el('p', {}, C.reason || 'Configure DOCKER_HOST to manage paired playit containers.'))
          );
        }
        ctrBadge.textContent = C.running ? 'Running' : C.exists ? (C.state || 'Stopped') : (C.canManage ? 'Not created' : 'Unmanaged');
        ctrBadge.className = `badge ${C.running ? 'badge-success' : 'badge-muted'}`;
        if (C.canManage) {
          const info = el('div', { class: 'info-list' });
          const row = (k, v) => info.append(el('div', { class: 'info-row' }, el('span', { class: 'info-label' }, k), el('span', { class: 'info-value mono' }, v)));
          row('Container', (C.pair && C.pair.playitContainerName) || '—');
          row('Image', data.image || '—');
          if (C.statusText) row('Status', C.statusText);
          ctrBody.append(info);
          const agentAct = async (action, label) => {
            try {
              const res = await api('POST', `/api/playit/agent/${action}`, {});
              if (res && res.status) data = res.status;
              render();
              toast(label, 'success');
            } catch (err) { reportError(err, `Agent ${action} failed`); }
          };
          if (data.linked) {
            if (!C.running) ctrActions.append(btn('Start agent', 'btn btn-success btn-sm', { icon: 'play', onClick: () => agentAct('start', 'Agent started') }));
            else {
              ctrActions.append(
                btn('Restart', 'btn btn-secondary btn-sm', { icon: 'restart', onClick: () => agentAct('restart', 'Agent restarted') }),
                btn('Stop', 'btn btn-danger-soft btn-sm', { icon: 'stop', onClick: () => agentAct('stop', 'Agent stopped') })
              );
            }
          } else {
            ctrBody.append(el('p', { class: 'inline-hint' }, 'Attach an account to start the agent container.'));
          }
        } else {
          ctrBody.append(el('p', { class: 'inline-hint' }, C.reason || 'Docker API not reachable.'));
        }
      };

      const renderTunnels = () => {
        tunList.replaceChildren();
        if (!data) return;
        const accounts = Array.isArray(data.accounts) ? data.accounts : [];
        const editable = accounts.filter((a) => a.isSelfManaged !== false);
        filterSel.replaceChildren(el('option', { value: 'all' }, 'All accounts'));
        for (const a of accounts) filterSel.append(el('option', { value: a.id }, a.label));
        filterSel.value = accounts.some((a) => a.id === tunnelFilter) ? tunnelFilter : 'all';
        tunnelFilter = filterSel.value;
        newTunBtn.classList.toggle('hidden', !editable.length);

        const visibleAccts = tunnelFilter === 'all' ? accounts : accounts.filter((a) => a.id === tunnelFilter);
        const all = [];
        for (const a of visibleAccts) for (const t of a.tunnels || []) all.push({ ...t, account: a });
        tunEmpty.classList.toggle('hidden', !accounts.length || all.length > 0);
        if (!accounts.length) {
          tunList.append(el('div', { class: 'muted-empty' }, 'Add an account above to view or create tunnels.'));
          return;
        }
        const srvPort = data.serverPort || 25565;
        for (const t of all) {
          const acct = t.account;
          const ro = acct.isSelfManaged === false;
          const enabled = t.enabled !== false;
          const attached = acct.isActive && Number(t.localPort) === Number(srvPort) && (t.localIp === '127.0.0.1' || t.localIp === 'localhost');
          const actions = el('div', { class: 'tunnel-actions' });
          if (t.address) actions.append(btn('Copy address', 'btn btn-ghost btn-sm', { icon: 'copy', onClick: () => copyText(t.address) }));
          if (!attached) {
            actions.append(btn('Attach here', 'btn btn-primary btn-sm', {
              icon: 'link',
              onClick: async () => {
                try {
                  const res = await api('POST', `/api/playit/accounts/${encodeURIComponent(acct.id)}/tunnels/${encodeURIComponent(t.id)}/attach`, { localPort: srvPort });
                  if (res && res.status) data = res.status;
                  render();
                  toast(res && res.warning ? `Attached (${res.warning})` : `Attached to 127.0.0.1:${srvPort}`, res && res.warning ? 'warn' : 'success');
                } catch (err) { reportError(err, 'Could not attach tunnel'); }
              },
            }));
          }
          if (!ro) {
            actions.append(
              btn('Edit', 'btn btn-secondary btn-sm', { icon: 'edit', onClick: () => openTunnelModal(t, acct.id) }),
              btn(enabled ? 'Disable' : 'Enable', 'btn btn-secondary btn-sm', {
                onClick: async () => {
                  try {
                    const res = await api('POST', `/api/playit/accounts/${encodeURIComponent(acct.id)}/tunnels/${encodeURIComponent(t.id)}`, { enabled: !enabled });
                    if (res && res.status) data = res.status;
                    renderTunnels();
                    toast(enabled ? 'Tunnel disabled' : 'Tunnel enabled', 'success');
                  } catch (err) { reportError(err, 'Could not update tunnel'); }
                },
              }),
              btn('Delete', 'btn btn-danger-soft btn-sm', {
                icon: 'trash',
                onClick: () => confirmDialog({
                  title: `Delete "${t.name}"?`,
                  message: 'Players using this address will no longer be able to connect.',
                  confirmLabel: 'Delete',
                  confirmClass: 'btn-danger',
                  onConfirm: async () => {
                    const res = await api('POST', `/api/playit/accounts/${encodeURIComponent(acct.id)}/tunnels/${encodeURIComponent(t.id)}/delete`, {});
                    if (res && res.status) data = res.status;
                    renderTunnels();
                    toast('Tunnel deleted', 'success');
                  },
                }),
              })
            );
          }
          tunList.append(el('div', { class: `tunnel-item${attached ? ' attached' : ''}` },
            el('div', { class: 'tunnel-main' },
              el('div', { class: 'tunnel-title' },
                el('strong', {}, t.name || 'Tunnel'),
                el('span', { class: `badge ${enabled ? 'badge-success' : 'badge-muted'}` }, enabled ? 'On' : 'Off'),
                el('span', { class: 'badge badge-muted' }, acct.label),
                attached ? el('span', { class: 'badge badge-info' }, 'Active here') : null,
                ro ? el('span', { class: 'badge badge-warn' }, 'Read-only') : null
              ),
              el('div', { class: 'tunnel-meta' },
                el('span', {}, t.address || 'Assigning address…'),
                el('span', {}, `${String(t.portType || 'tcp').toUpperCase()} → ${t.localIp}:${t.localPort}`)
              )
            ),
            actions
          ));
        }
      };

      const renderSettings = () => {
        if (!data || settingsForm.children.length) return;
        const s = data.settings || {};
        const mkCheck = (id, checked, title, sub) => {
          const inp = el('input', { type: 'checkbox', id });
          inp.checked = Boolean(checked);
          return el('label', { class: 'toggle-row settings-toggle' }, inp, el('span', { class: 'toggle-ui' }), el('span', {}, el('strong', {}, title), el('small', {}, sub)));
        };
        settingsForm.append(
          mkCheck('addon-pl-autostart', s.autoStartAgent, 'Auto-start agent', 'Start paired container with this server'),
          mkCheck('addon-pl-autotunnel', s.autoCreateTunnel, 'Auto-create tunnel', 'Create a Java tunnel when linking a new account'),
          el('div', { class: 'inline-actions' },
            el('button', { class: 'btn btn-primary btn-sm', type: 'submit' }, el('span', { class: 'btn-icon', html: iconHtml('check') }), el('span', {}, 'Save')),
            btn('Refresh', 'btn btn-ghost btn-sm', { icon: 'refresh', onClick: () => load({ refresh: true }) })
          )
        );
      };

      settingsForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api('PUT', '/api/storage/settings', {
            playit: {
              autoStartAgent: Boolean(settingsForm.querySelector('#addon-pl-autostart')?.checked),
              autoCreateTunnel: Boolean(settingsForm.querySelector('#addon-pl-autotunnel')?.checked),
            },
          });
          toast('Playit settings saved', 'success');
        } catch (err) {
          reportError(err, 'Could not save settings');
        }
      });

      filterSel.addEventListener('change', () => { tunnelFilter = filterSel.value; renderTunnels(); });

      const render = () => {
        renderAccounts();
        renderContainer();
        renderTunnels();
        renderSettings();
      };

      root.replaceChildren(
        dockerWarn,
        el('div', { class: 'two-col' },
          el('div', { class: 'card glass' },
            el('div', { class: 'card-head' },
              el('div', {}, el('h3', {}, 'Playit.gg addon'), acctSub),
              el('div', { class: 'inline-actions', style: 'margin-top:0' }, acctBadge, btn('Add', 'btn btn-primary btn-sm', { icon: 'plus', onClick: openAddModal }))
            ),
            acctBody
          ),
          el('div', { class: 'card glass' },
            el('div', { class: 'card-head' },
              el('div', {}, el('h3', {}, 'Agent container'), el('p', {}, 'Shares this server network')),
              ctrBadge
            ),
            ctrBody,
            ctrActions
          )
        ),
        el('div', { class: 'card glass' },
          el('div', { class: 'card-head' },
            el('div', {}, el('h3', {}, 'Tunnels'), el('p', {}, 'Public addresses across saved accounts')),
            el('div', { class: 'inline-actions', style: 'margin-top:0' }, filterSel, newTunBtn)
          ),
          tunList,
          tunEmpty
        ),
        el('div', { class: 'two-col' },
          el('div', { class: 'card glass' },
            el('div', { class: 'card-head' }, el('div', {}, el('h3', {}, 'Addon defaults'), el('p', {}, 'Automation when accounts connect'))),
            settingsForm
          ),
          el('div', { class: 'card glass' },
            el('div', { class: 'card-head' },
              el('div', {}, el('h3', {}, 'Agent logs'), el('p', {}, 'Paired container output')),
              btn('Refresh', 'btn btn-ghost btn-sm', { icon: 'refresh', onClick: loadLogs })
            ),
            logsPre
          )
        )
      );

      load({ refresh: false });
      return { refresh: () => load({ refresh: true }), destroy: stopPolling };
    },
  };
})();
