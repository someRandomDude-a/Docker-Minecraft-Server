# Docker Minecraft Server + Obsidian Panel

Runs a Minecraft Java server in Docker with a built-in, zero-dependency web management panel (**Obsidian Panel**). A playit.gg agent is managed automatically as a paired container so external access can be linked and configured from the panel.

## Features

- **Live console & overview** — real-time logs over SSE, command input with history, live status, TPS, online players, and container memory/CPU/disk telemetry.
- **Mods (Modrinth)** — search mods with loader + Minecraft version filters, install with automatic required-dependency resolution and checksum verification, check for updates, update one or all mods, and enable/disable or remove files. Existing mods are identified by SHA-1 against Modrinth.
- **Version & loader installer** — install Vanilla, Fabric, Forge, NeoForge or Paper. Launcher files are backed up before switching. Forge/NeoForge run their official installers; Vanilla and Paper verify checksums.
- **Server configuration** — categorized, searchable `server.properties` editor with labels, descriptions, validation and restart hints, plus a raw editor that preserves comments and unknown keys.
- **Automatic EULA acceptance** — the panel keeps `eula=true` in `eula.txt` on boot, before starts, during installs, restores and imports. Set `PANEL_AUTO_ACCEPT_EULA=false` to opt out.
- **Players** — clickable player cards with skin, coordinates, dimension, health, hunger and XP; a detail view with inventory, ender chest, effects, spawn, advancements and statistics; validated live actions with version-aware command syntax; and an offline NBT editor for gamemode, stats, position and clearing inventories. Offline edits require the server to be stopped and save a per-file backup in `.panel/player-backups/`.
- **Playit.gg network** - link a playit account from the panel (device claim flow), create/import the agent key, start one paired `playit-agent` container per server sharing this container's network namespace, and manage tunnels (create/rename/local IP/port/enable/delete), automatic setup and agent logs. Docker access works through any off-the-shelf Docker socket proxy via `DOCKER_HOST`; the included Compose stack uses `tecnativa/docker-socket-proxy` and documents the exact permissions required.
- **Multiple servers** - the **Servers** view discovers every Minecraft server container labelled `mcpanel.pair` on the same Docker host, shows whether each is running, lets you rename them (stored in `.panel/servers.json`), open each server's panel, and start/stop/restart sibling server containers. Run another copy of the stack with a unique `PANEL_PAIR_ID` to add a server.
- **Backups & storage** — one-click world or full-server backups (streaming `.tar.gz`), restore with an automatic safety backup, scheduled backups, configurable quotas/limits/retention, storage usage breakdown, cleanup of temporary files and old logs, plus importing an existing `.tar.gz`/`.zip` server folder with a pre-import safety backup.
- **Process supervisor** — starts `/start.sh` (the memory-aware JVM launcher), streams output, auto-restarts on crashes with backoff, and stops gracefully on container shutdown.

## Quick start

1. Create `.env` from `.env.example` and set at least a strong panel password:

   ```env
   JAVA_FLAGS=-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 -XX:+ExitOnOutOfMemoryError
   PANEL_USERNAME=admin
   PANEL_PASSWORD=replace-with-a-long-random-password
   ```

   `PANEL_PASSWORD` is recommended for predictable logins. If you omit it, the panel generates a random password on first start, writes it to `Server/.panel/initial-password.txt`, and logs it (`docker compose logs minecraft-server`).

   You do **not** need to create a separate playit container. Leave `SECRET_KEY` empty and link playit from the panel's **Network** tab. If you already have a `SECRET_KEY`, the panel imports it on first start and still manages the paired container itself.

2. Create the `./Server` folder and put your server files inside (or upload an existing server archive from **Backups**). The default launcher is `Server/server-launch.jar` (one argument per line in `Server/.panel/launch.args` overrides this after using the panel's **Version** tab). Worlds, `mods/`, configs and logs are kept across updates.

3. Adjust the memory `reservations` / `limits` in `docker-compose.yml` for your host. `start.sh` sizes the JVM heap automatically from the container limit (75% max heap, 25% of that as initial heap) so the JVM, panel, playit agent and OS page cache keep headroom. The Compose stack also rotates container logs (`10 MB × 3` for the main container, `5 MB × 2` for the proxy) so Docker JSON logs cannot grow without bound.

4. Pull the prebuilt image and start (or use `docker compose up -d --build` to build locally from source):

   ```bash
   docker compose pull
   docker compose up -d
   ```

   The published image is `ghcr.io/somerandomdude-a/docker-minecraft-server:latest` (linux/amd64 and linux/arm64). To pin a release, use e.g. `ghcr.io/somerandomdude-a/docker-minecraft-server:4.0.0`.

### Optional Playit.gg addon builds

Playit.gg is packaged as an optional addon module under `panel/addons/playit/`:

- **With Playit addon (default):** `docker build --build-arg INSTALL_PLAYIT=true -t obsidian-panel:with-playit .` (uses `docker-compose.yml`).
- **Without Playit addon (direct port forwarding only):** `docker build --build-arg INSTALL_PLAYIT=false -t obsidian-panel:no-playit .` (uses `docker-compose.no-playit.yml`).

Both builds support the full fleet dashboard, live player counts via Minecraft Server List Ping, metrics charts, authentic Minecraft inventory/advancements/statistics views, mod swapping, and software snapshots.

5. Open the panel at `http://<server-ip>:8080` and sign in with `PANEL_USERNAME` / `PANEL_PASSWORD`.

6. Open **Network** and click **Link playit account**. Follow the claim link/state shown, approve it on playit.gg, and the panel will create the agent key, install/start the paired playit container, and (when no tunnels exist) create a Minecraft tunnel for `127.0.0.1:<server-port>`. You can edit or add tunnels afterwards in the same view.

The Minecraft server is available directly at `localhost:25565` on the host (TCP and UDP) and through your playit tunnel.

## Panel views

- **Overview / Console** — status, metrics, resource usage, live logs and command input.
- **Mods** — browse Modrinth, manage installed mods, check and apply updates.
- **Version** — choose a loader and Minecraft version; existing files are backed up first.
- **Configuration** — guided and raw `server.properties` editing with validation.
- **Players** — player directory/inspector, live actions, whitelist, operators and bans.
- **Network** - playit account linking, paired agent container controls, tunnels, network defaults and agent logs.
- **Servers** - list and name every Minecraft server container on the Docker host, see running state and ports, open each panel, and start/stop/restart other servers.
- **Backups** - create/download/restore/delete backups, storage usage and limits, scheduled backups, cleanup, and server import.

## Performance & resource tuning

- **JVM defaults** — `start.sh` and `.env.example` use a tuned G1GC flag set for Minecraft (parallel reference processing, larger young generation, 200 ms pause target, `PerfDisableSharedMem`, `ExitOnOutOfMemoryError`) instead of ZGC. `AlwaysPreTouch` is intentionally left out: it commits the whole heap up front, which increases idle RAM and startup time. `-Xms`/`-Xmx` are calculated from the container memory limit; you can still override all other flags with `JAVA_FLAGS` in `.env`.
- **Container memory** — the default Compose limit is 8 GB (6 GB JVM heap plus headroom). Size it to your modpack/server and host; avoid giving the JVM nearly all container memory. The panel runs inside the same container with Node's old-space capped at 256 MB, so it stays a small neighbour.
- **Panel overhead** — the backend is zero-dependency Node.js and the UI is static vanilla JS/CSS. Live updates use SSE; status/system polling is every 10 seconds (paused while the tab is hidden). Static assets are cached in memory, gzip-compressed and ETagged. Player NBT files are cached by file stat so opening/refreshing the Players view does not re-decompress every player on every poll. Skins are cached server-side for 6 hours, and backups use gzip level 4 to reduce CPU spikes while a server is running.
- **Minecraft-side** — most tick performance comes from server settings and software: lower `view-distance`/`simulation-distance`, use Paper or performance mods (e.g. Lithium/FerriteCore/Spark on Fabric/NeoForge), keep the world on fast local storage, and schedule automatic backups for quieter periods (a backup briefly pauses world saves). The panel also surfaces TPS when the server logs it.

## Remote access & HTTPS

The panel listens on `0.0.0.0:8080` inside the main container, published to the host. That is convenient on a LAN, but **do not expose plain HTTP to the internet**.

Recommended options:

- **Reverse proxy with TLS** (Caddy, Nginx, Traefik) in front of `http://<host>:8080`. Forward `X-Forwarded-Proto: https`; the panel automatically adds HSTS and marks the session cookie `Secure` when it sees HTTPS. You can also force `PANEL_COOKIE_SECURE=true`.
- **Tunnel** — a Cloudflare Tunnel or an additional playit tunnel pointing at `127.0.0.1:8080` inside the server container (the paired playit container shares its network namespace). Prefer adding access controls/auth in front of the panel.
- **Firewall / VPN** — restrict port 8080 to your LAN or access it through WireGuard/Tailscale.

If you only want local access, set `PANEL_BIND=127.0.0.1` and use an SSH tunnel.

## Docker socket proxy

Managing the paired playit container needs access to the Docker Engine API. Mounting `/var/run/docker.sock` directly into the main panel container gives it root-equivalent host access, so the included Compose setup puts an off-the-shelf socket proxy (`tecnativa/docker-socket-proxy`) in front of Docker instead:

- `minecraft-server` (panel + Minecraft) does **not** mount the Docker socket. It reaches the proxy over an internal-only Compose network using `DOCKER_HOST=tcp://docker-socket-proxy:2375`.
- `docker-socket-proxy` mounts `/var/run/docker.sock:ro` and publishes nothing to the host. It is a normal, unmodified third-party image; the panel has no custom proxy implementation.
- The panel works with any proxy that exposes the Docker Engine API over TCP/HTTP(S): configure that proxy with the permissions below and point the panel at it with `DOCKER_HOST` (or `PANEL_DOCKER_HOST` in the included Compose file).

### Required Docker API permissions

The panel only talks to the Docker Engine API for paired playit container management and multi-server discovery/control. Configure your proxy to allow these routes and deny everything else:

| Capability | Docker API call(s) | Used for | `tecnativa/docker-socket-proxy` | `linuxserver/socket-proxy` |
| --- | --- | --- | --- | --- |
| Ping | `GET /_ping` | Check that the Docker API is reachable | `PING=1` | `PING=1` |
| Version (optional) | `GET /version` | Optional Docker version check | `VERSION=1` | `VERSION=1` |
| Inspect containers | `GET /containers/{name-or-id}/json` | Resolve this server's own container; inspect the paired playit container | `CONTAINERS=1` | `CONTAINERS=1` |
| List containers | `GET /containers/json?all=1` | Discover server containers labelled `mcpanel.pair` for the Servers view | `CONTAINERS=1` | `CONTAINERS=1` |
| Read container logs | `GET /containers/{id}/logs?stdout=1&stderr=1&tail=...` | Show playit agent logs in the panel | `CONTAINERS=1` | `CONTAINERS=1` **and** `ALLOW_LOGS=1` |
| Create / update / rename container | `POST /containers/create?name=...`, `POST /containers/{id}/update`, `POST /containers/{id}/rename` | Create fleet/playit containers, apply live CPU/memory limits, and safe port recreation | `CONTAINERS=1` **and** `POST=1` | `CONTAINERS=1` **and** `POST=1` |
| Start / stop container | `POST /containers/{id}/start`, `POST /containers/{id}/stop?t=...`, `POST /containers/{id}/restart?t=...` | Start, stop and restart the paired playit container and sibling server containers | `CONTAINERS=1` **and** `POST=1` | `CONTAINERS=1` **and** `POST=1` |
| Remove container | `DELETE /containers/{id}?force=1` | Remove/recreate the paired playit container | `CONTAINERS=1` **and** `POST=1` | `CONTAINERS=1` **and** `POST=1` |
| Manage internal networks | `GET/POST /networks*` | Create & attach the shared internal Docker network for fleet/playit communication | `NETWORKS=1` **and** `POST=1` | `NETWORKS=1` **and** `POST=1` |
| Inspect image | `GET /images/{name}/json` | Check whether the playit agent image exists locally | `IMAGES=1` (playit build only) | `IMAGES=1` (playit build only) |
| Pull image | `POST /images/create?fromImage=...&tag=...` | Pull the playit agent image when missing or requested | `IMAGES=1` **and** `POST=1` (playit build only) | `IMAGES=1` **and** `POST=1` (playit build only) |

Notes:

- `POST=1` is what lets write methods (`POST` and `DELETE`) through in both proxies. `ALLOW_START`, `ALLOW_STOP` and `ALLOW_RESTARTS` in `linuxserver/socket-proxy` are optional early-allow shortcuts; they are not needed when `POST=1` is already enabled for container creation and image pulls. `ALLOW_LOGS=1` **is** required for that proxy because it blocks `/logs` separately.
- **Deny everything else.** Keep `EXEC`, `VOLUMES`, `BUILD`, `AUTH`, `SECRETS`, `SYSTEM`, `INFO`, `EVENTS`, `SWARM`, `SERVICES`, `TASKS`, `CONFIGS`, `NODES`, `PLUGINS`, `DISTRIBUTION`, `SESSION`, `COMMIT`, `ALLOW_ARCHIVE`, `ALLOW_CHANGES`, `ALLOW_EXPORT`, `ALLOW_PAUSE` and any archive/export/top/extra actions disabled. In `docker-compose.no-playit.yml`, `IMAGES=0` is also set because Playit image pulls are not used.
- **Only the proxy container should mount the socket**, read-only: `/var/run/docker.sock:/var/run/docker.sock:ro`. The panel container must not mount it when using a proxy.

> **Scope note:** section-based proxies such as `tecnativa/docker-socket-proxy` and `linuxserver/socket-proxy` filter by API section and HTTP method, not by container name or label. With `CONTAINERS=1` and `POST=1`, anything that can reach the proxy can manage **any** container the Docker daemon exposes. Keep the proxy on a private/internal network (never publish its port), keep the panel behind strong auth/HTTPS, and use a proxy with per-request/path rules (or a Docker authorization plugin) if you need stricter per-container scoping.

The relevant parts of the included Compose stack are:

```yaml
services:
  minecraft-server:
    environment:
      DOCKER_HOST: tcp://docker-socket-proxy:2375
    networks:
      - default
      - mcpanel-docker-proxy
    depends_on:
      - docker-socket-proxy
  docker-socket-proxy:
    image: tecnativa/docker-socket-proxy:latest
    environment:
      CONTAINERS: 1
      IMAGES: 1
      POST: 1
      PING: 1
      VERSION: 1
      EVENTS: 0
      EXEC: 0
      NETWORKS: 0
      VOLUMES: 0
      BUILD: 0
      AUTH: 0
      SECRETS: 0
      SYSTEM: 0
      INFO: 0
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
    networks:
      - mcpanel-docker-proxy

networks:
  mcpanel-docker-proxy:
    internal: true
```

To use another off-the-shelf proxy:

1. Replace the `docker-socket-proxy` service image/configuration with it and map its permission settings from the table above. For example, `lscr.io/linuxserver/socket-proxy:latest` needs `CONTAINERS=1`, `IMAGES=1`, `POST=1`, `PING=1`, `VERSION=1` and `ALLOW_LOGS=1`, with the same socket mount and internal network.
2. Keep both containers on the private proxy network. The panel also stays on the `default` network for outbound internet (Modrinth, playit.gg, Mojang, etc.); the proxy should only be on the internal network.
3. Set `PANEL_DOCKER_HOST` in `.env` (Compose) or `DOCKER_HOST` (when running the panel directly) to the proxy endpoint, e.g. `tcp://docker-socket-proxy:2375`. If the proxy is outside this Compose stack, remove the included `docker-socket-proxy` service/`depends_on` and attach the panel to a network that can reach your proxy.
4. If your proxy uses HTTP Basic auth, put URL-encoded credentials in `DOCKER_HOST` (for example `http://user:pass@proxy:2375`); for HTTPS endpoints set `DOCKER_TLS_CA`, `DOCKER_TLS_CERT` and `DOCKER_TLS_KEY` as needed.

If you do not want to run a proxy, you can remove the proxy service and `DOCKER_HOST` setting and instead mount `/var/run/docker.sock:/var/run/docker.sock` into `minecraft-server`; unset `DOCKER_HOST` to use the Unix socket. This is not recommended because the main panel container then has root-equivalent host access.

## Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `SECRET_KEY` | — | Optional legacy playit agent key. Imported once into managed playit state; linking from the panel is preferred. |
| `JAVA_FLAGS` | Tuned G1GC set (see `.env.example`) | JVM flags passed to `java`. `-Xms`/`-Xmx` are stripped and calculated by `start.sh`. |
| `PANEL_USERNAME` | `admin` | Panel login username. |
| `PANEL_PASSWORD` | — (generated) | Panel password. Stored only as a scrypt hash in `Server/.panel/auth.json`. |
| `PANEL_PORT` | `8080` | Panel HTTP port. |
| `PANEL_BIND` | `0.0.0.0` | Panel bind address. |
| `PANEL_SESSION_HOURS` | `24` | Session lifetime in hours. |
| `PANEL_COOKIE_SECURE` | `auto` | `auto` marks the cookie `Secure` on HTTPS requests; `true` always; `false` never. |
| `PANEL_AUTO_START` | `true` | Start the Minecraft server automatically when the panel boots. |
| `PANEL_AUTO_RESTART` | `true` | Auto-restart the Minecraft server after crashes (up to 3 rapid crashes, with backoff). |
| `PANEL_AUTO_ACCEPT_EULA` | `true` | Keep `eula=true` in `eula.txt` automatically. |
| `PANEL_PLAYIT_DEFAULT_PORT` | `25565` | Default Minecraft port used when creating the first automatic playit tunnel (overridden by `server-port` in `server.properties` when present). |
| `PANEL_PAIR_ID` | `minecraft-server` | Pair identifier used in compose labels/container/volume names when running multiple servers on one host. |
| `PANEL_HOST_PORT` | `8080` | Host port published for the panel web UI. Change it for each additional server stack on the same host. |
| `MINECRAFT_HOST_PORT` | `25565` | Host port published for Minecraft TCP+UDP. Change it for each additional server stack on the same host. |
| `PANEL_DOCKER_HOST` | `tcp://docker-socket-proxy:2375` | Compose-level override for the panel's `DOCKER_HOST`. Point it at your proxy when using a different proxy service. |
| `DOCKER_HOST` | — (unix socket) | Docker endpoint when the panel is not using the Compose default: `unix:///var/run/docker.sock`, `tcp://host:2375`, `http://host:2375` or `https://host:2376`. URL credentials are sent as HTTP Basic auth. |
| `DOCKER_SOCKET` | `/var/run/docker.sock` | Unix socket path used when `DOCKER_HOST` is unset. |
| `DOCKER_TLS_CA`, `DOCKER_TLS_CERT`, `DOCKER_TLS_KEY` | — | Optional TLS files for an `https://` Docker endpoint (cert and key must be set together). |
| `PANEL_CONTAINER_NAME` | — | Optional container name/ID override if the panel cannot resolve its own container. |
| `PLAYIT_IMAGE` | `ghcr.io/playit-cloud/playit-agent:latest` | Paired playit agent container image (the image your Docker proxy must allow under `/images`). |
| `PLAYIT_API_BASE` | `https://api.playit.gg` | Playit API endpoint (non-HTTPS only allowed for localhost/testing). |

## How it works

- `node /panel/server.js` is the main container command. It serves the web UI, REST API and SSE stream, and spawns `/start.sh` as the Minecraft process.
- The panel talks to the Docker Engine API through `DOCKER_HOST` (an off-the-shelf socket proxy in the default Compose stack) or the mounted Unix socket when no proxy is used.
- `start.sh` computes heap sizes from the cgroup memory limit, then reads `Server/.panel/launch.args` (one JVM/server argument per line) if present. Without that file it runs `-jar server-launch.jar nogui` like before. The panel writes `launch.args` whenever you install a version/loader:
  - Vanilla / Paper / Fabric: `-jar server.jar nogui` or `-jar server-launch.jar nogui`
  - Forge / NeoForge: `@user_jvm_args.txt` (if present) + `@libraries/.../unix_args.txt` + `nogui`
- The panel uses the Docker Engine API to create/start/stop one paired playit container per Minecraft container. The playit container uses `NetworkMode: container:<minecraft-container>` so `127.0.0.1:<port>` inside the agent is the Minecraft server itself. Its state is stored in a named volume and its ownership/state is tracked in `.panel/playit.json` (mode `0600`).
- Panel metadata lives in `Server/.panel/`:
  - `launch.json`, `launch.args` — current installation and launch arguments
  - `mods.json` — mod manifest used for identification, updates and removal
  - `auth.json`, `session.secret` — password hash and session signing secret
  - `initial-password.txt` — only created when `PANEL_PASSWORD` was not set
  - `settings.json` — storage limits, backup schedule and playit network defaults
  - `playit.json` - playit account link/agent key state (never returned to the browser in full)
  - `servers.json` - custom display names for servers shown in the Servers view
  - `tmp/`, `backups/`, `launch-backups/`, `player-backups/` - staging, backups and per-player NBT edit backups

## Security notes

- Passwords are hashed with scrypt (N=32768) and compared in constant time.
- Sessions use HMAC-SHA256 signed, `HttpOnly`, `SameSite=Strict` cookies; logout revokes the session token. CSRF tokens are required in `X-CSRF-Token` for every state-changing request.
- Login is rate-limited per IP (5 failures per 10 minutes → 15 minute block).
- Strict security headers and a Content-Security-Policy are sent; the UI has no CDN dependencies and renders upstream/player data with `textContent` only. Player skins are proxied same-origin; the CSP does not allow external images.
- Upstream requests are restricted to HTTPS and allowlisted hosts (Mojang, Fabric, Forge, NeoForge, PaperMC, Modrinth, playit.gg, player skin host), with redirect validation, size limits, checksum verification, and JAR magic checks. Icons and skins are proxied and restricted to image content types.
- Archives (backups and imports) are extracted with strict path-traversal checks; absolute paths, `..`, symlinks and unsupported entry types are rejected, with entry-count/size limits. Server import never imports `.panel` data, never deletes existing files, and creates a full safety backup first.
- Offline player NBT edits are rejected while the server is running, validate every field server-side, preserve unknown NBT tags, and back up the original `.dat` file first.
- File operations use strict filename validation and path-traversal checks; server commands are sent over stdin without a shell. Installs/backups/imports run as serialized background jobs.
- **Docker socket warning:** the raw Docker socket is root-equivalent on the host. The default Compose stack mounts it only into the off-the-shelf `docker-socket-proxy` service, never into the main panel container, and keeps that proxy on an internal-only network with only the API sections in the permission table enabled. Section-based proxies still allow managing any container once `CONTAINERS=1` and `POST=1` are enabled, so keep the proxy unreachable from untrusted networks, keep `PANEL_PASSWORD` strong, and put the panel behind HTTPS/a trusted network or VPN. If you do not want the panel to manage the playit container at all, remove the `docker-socket-proxy` service and the Docker environment/network entries from `docker-compose.yml`; playit management will gracefully report that container management is unavailable while the rest of the panel keeps working.
- Keep `.env` private (it is gitignored).
- **Back up your world** before changing Minecraft versions or loaders — world/mod compatibility can break across major versions.
