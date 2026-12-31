# Docker Minecraft Server + Obsidian Panel

Runs a Minecraft Java server in Docker with a built-in, zero-dependency web management panel (**Obsidian Panel**). A playit.gg agent is managed automatically as a paired container so external access can be linked and configured from the panel.

## Features

- **Live console & overview** — real-time logs over SSE, command input with history, live status, TPS, online players, and container memory/CPU/disk telemetry.
- **Mods (Modrinth)** — search mods with loader + Minecraft version filters, install with automatic required-dependency resolution and checksum verification, check for updates, update one or all mods, and enable/disable or remove files. Existing mods are identified by SHA-1 against Modrinth.
- **Version & loader installer** — install Vanilla, Fabric, Forge, NeoForge or Paper. Launcher files are backed up before switching. Forge/NeoForge run their official installers; Vanilla and Paper verify checksums.
- **Server configuration** — categorized, searchable `server.properties` editor with labels, descriptions, validation and restart hints, plus a raw editor that preserves comments and unknown keys.
- **Automatic EULA acceptance** — the panel keeps `eula=true` in `eula.txt` on boot, before starts, during installs, restores and imports. Set `PANEL_AUTO_ACCEPT_EULA=false` to opt out.
- **Players** — clickable player cards with skin, coordinates, dimension, health, hunger and XP; a detail view with inventory, ender chest, effects, spawn, advancements and statistics; validated live actions with version-aware command syntax; and an offline NBT editor for gamemode, stats, position and clearing inventories. Offline edits require the server to be stopped and save a per-file backup in `.panel/player-backups/`.
- **Playit.gg network** — link a playit account from the panel (device claim flow), create/import the agent key, start one paired `playit-agent` container per server sharing this container's network namespace, and manage tunnels (create/rename/local IP/port/enable/delete), automatic setup and agent logs. Docker access goes through a bundled least-privilege socket proxy so the main panel container never mounts `/var/run/docker.sock`.
- **Backups & storage** — one-click world or full-server backups (streaming `.tar.gz`), restore with an automatic safety backup, scheduled backups, configurable quotas/limits/retention, storage usage breakdown, cleanup of temporary files and old logs, plus importing an existing `.tar.gz`/`.zip` server folder with a pre-import safety backup.
- **Process supervisor** — starts `/start.sh` (the memory-aware JVM launcher), streams output, auto-restarts on crashes with backoff, and stops gracefully on container shutdown.

## Quick start

1. Create `.env` from `.env.example` and set at least a strong panel password:

   ```env
   JAVA_FLAGS=-XX:+UseZGC -XX:+ZGenerational -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:+PerfDisableSharedMem
   PANEL_USERNAME=admin
   PANEL_PASSWORD=replace-with-a-long-random-password
   ```

   `PANEL_PASSWORD` is recommended for predictable logins. If you omit it, the panel generates a random password on first start, writes it to `Server/.panel/initial-password.txt`, and logs it (`docker compose logs minecraft-server`).

   You do **not** need to create a separate playit container. Leave `SECRET_KEY` empty and link playit from the panel's **Network** tab. If you already have a `SECRET_KEY`, the panel imports it on first start and still manages the paired container itself.

2. Create the `./Server` folder and put your server files inside (or upload an existing server archive from **Backups**). The default launcher is `Server/server-launch.jar` (one argument per line in `Server/.panel/launch.args` overrides this after using the panel's **Version** tab). Worlds, `mods/`, configs and logs are kept across updates.

3. Adjust the memory `reservations` / `limits` in `docker-compose.yml` for your host. `start.sh` sizes the JVM heap automatically from the container limit (75% max heap, 25% of that as initial heap).

4. Pull the prebuilt image and start (or use `docker compose up -d --build` to build locally from source):

   ```bash
   docker compose pull
   docker compose up -d
   ```

   The published image is `ghcr.io/somerandomdude-a/docker-minecraft-server:latest` (linux/amd64 and linux/arm64). To pin a release, use e.g. `ghcr.io/somerandomdude-a/docker-minecraft-server:1.1.0`.

5. Open the panel at `http://<server-ip>:8080` and sign in with `PANEL_USERNAME` / `PANEL_PASSWORD`.

6. Open **Network** and click **Link playit account**. Follow the claim link/state shown, approve it on playit.gg, and the panel will create the agent key, install/start the paired playit container, and (when no tunnels exist) create a Minecraft tunnel for `127.0.0.1:<server-port>`. You can edit or add tunnels afterwards in the same view.

The Minecraft server is available directly at `localhost:25565` on the host (TCP and UDP) and through your playit tunnel.

## Panel views

- **Overview / Console** — status, metrics, resource usage, live logs and command input.
- **Mods** — browse Modrinth, manage installed mods, check and apply updates.
- **Version** — choose a loader and Minecraft version; existing files are backed up first.
- **Configuration** — guided and raw `server.properties` editing with validation.
- **Players** — player directory/inspector, live actions, whitelist, operators and bans.
- **Network** — playit account linking, paired agent container controls, tunnels, network defaults and agent logs.
- **Backups** — create/download/restore/delete backups, storage usage and limits, scheduled backups, cleanup, and server import.

## Remote access & HTTPS

The panel listens on `0.0.0.0:8080` inside the main container, published to the host. That is convenient on a LAN, but **do not expose plain HTTP to the internet**.

Recommended options:

- **Reverse proxy with TLS** (Caddy, Nginx, Traefik) in front of `http://<host>:8080`. Forward `X-Forwarded-Proto: https`; the panel automatically adds HSTS and marks the session cookie `Secure` when it sees HTTPS. You can also force `PANEL_COOKIE_SECURE=true`.
- **Tunnel** — a Cloudflare Tunnel or an additional playit tunnel pointing at `127.0.0.1:8080` inside the server container (the paired playit container shares its network namespace). Prefer adding access controls/auth in front of the panel.
- **Firewall / VPN** — restrict port 8080 to your LAN or access it through WireGuard/Tailscale.

If you only want local access, set `PANEL_BIND=127.0.0.1` and use an SSH tunnel.

## Docker socket proxy

Managing the paired playit container needs access to the Docker Engine API, but mounting `/var/run/docker.sock` directly into the main panel container is equivalent to giving the panel root access to the host. This stack therefore separates Docker access into a small companion service named `docker-socket-proxy`:

- `minecraft-server` (panel + Minecraft) **does not mount the Docker socket**. It reaches the proxy over an internal-only Compose network using `DOCKER_HOST=tcp://docker-socket-proxy:2375`.
- `docker-socket-proxy` mounts `/var/run/docker.sock:ro` and runs `node /panel/docker-proxy.js` from the same image. It is not published to the host.
- The proxy only allows the endpoints the panel uses (`_ping`, `version`, the configured playit image inspect/pull, this pair's server container inspect, and this pair's managed playit container inspect/create/start/stop/remove/logs). Everything else — exec, networks, volumes, builds, events, swarm, other images, other containers — is denied.
- Container access is checked against the `mcpanel.pair` / `mcpanel.role=playit` labels and the expected playit container name. New containers are only accepted if they use the configured playit image, pair with the full ID of this pair's server container, mount only the pair's playit state volume, and set no privileged/dangerous options.
- Set `DOCKER_PROXY_TOKEN` to a long random value to also require a shared secret header between the panel and the bundled proxy. This is optional because the internal Compose network is already isolated from other containers, but adds defense in depth.

The panel's Docker client also accepts a generic socket proxy through `DOCKER_HOST`. For example, if you prefer `tecnativa/docker-socket-proxy`:

```yaml
services:
  minecraft-server:
    environment:
      DOCKER_HOST: tcp://docker-socket-proxy:2375
    networks:
      - default
      - docker-proxy
  docker-socket-proxy:
    image: tecnativa/docker-socket-proxy
    environment:
      CONTAINERS: 1
      IMAGES: 1
      POST: 1
      PING: 1
      VERSION: 1
      # Deny everything else
      EXEC: 0
      NETWORKS: 0
      VOLUMES: 0
      BUILD: 0
      EVENTS: 0
      SWARM: 0
      SERVICES: 0
      TASKS: 0
      SECRETS: 0
      CONFIGS: 0
      SYSTEM: 0
      INFO: 0
      AUTH: 0
      PLUGINS: 0
      NODES: 0
      DISTRIBUTION: 0
      SESSION: 0
      COMMIT: 0
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
    networks:
      - docker-proxy

networks:
  docker-proxy:
    internal: true
```

The panel needs the `default` network for outbound internet, while the proxy should only be on the internal network. Note that generic proxies like `tecnativa/docker-socket-proxy` only filter by API endpoint/method, **not by container name or label** — with `CONTAINERS=1` and `POST=1` they still allow other containers. The bundled proxy is the recommended option when you want pair-scoped container restrictions. To use an external proxy, replace the bundled `docker-socket-proxy` service in `docker-compose.yml` with your proxy and set `PANEL_DOCKER_HOST` in `.env` (the default Compose environment passes it to the panel's `DOCKER_HOST`); make sure both containers share the proxy network. The panel also supports `https://` Docker endpoints with `DOCKER_TLS_CA`, `DOCKER_TLS_CERT` and `DOCKER_TLS_KEY` if your proxy uses TLS.

## Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `SECRET_KEY` | — | Optional legacy playit agent key. Imported once into managed playit state; linking from the panel is preferred. |
| `JAVA_FLAGS` | `-XX:+UseG1GC -XX:MaxGCPauseMillis=200` | JVM flags passed to `java`. `-Xms`/`-Xmx` are stripped and calculated by `start.sh`. |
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
| `PANEL_PAIR_ID` | `minecraft-server` | Pair identifier used in compose labels/container/volume names when running multiple servers on one host. Also scopes the bundled proxy. |
| `PANEL_DOCKER_HOST` | `tcp://docker-socket-proxy:2375` | Compose-level override for the panel's `DOCKER_HOST`. |
| `DOCKER_PROXY_TOKEN` | — (optional) | Shared secret sent by the panel as `X-Docker-Proxy-Token` and required by the bundled proxy. |
| `DOCKER_HOST` | — (unix socket) | Generic Docker endpoint used by the panel when not overridden by Compose: `unix:///var/run/docker.sock`, `tcp://host:2375`, `http://host:2375` or `https://host:2376`. |
| `DOCKER_SOCKET` | `/var/run/docker.sock` | Unix socket path used when `DOCKER_HOST` is unset (and upstream socket for the bundled proxy). |
| `DOCKER_TLS_CA`, `DOCKER_TLS_CERT`, `DOCKER_TLS_KEY` | — | Optional TLS files for an `https://` Docker endpoint (cert and key must be set together). |
| `PANEL_CONTAINER_NAME` | — | Optional container name/ID override if the panel cannot resolve its own container. |
| `PLAYIT_IMAGE` | `ghcr.io/playit-cloud/playit-agent:latest` | Paired playit agent container image; also the only image the bundled proxy allows. |
| `PLAYIT_API_BASE` | `https://api.playit.gg` | Playit API endpoint (non-HTTPS only allowed for localhost/testing). |

## How it works

- `node /panel/server.js` is the main container command. It serves the web UI, REST API and SSE stream, and spawns `/start.sh` as the Minecraft process.
- `node /panel/docker-proxy.js` is the `docker-socket-proxy` companion service. It validates a small allowlist of Docker API requests and forwards only those to `/var/run/docker.sock`.
- `start.sh` computes heap sizes from the cgroup memory limit, then reads `Server/.panel/launch.args` (one JVM/server argument per line) if present. Without that file it runs `-jar server-launch.jar nogui` like before. The panel writes `launch.args` whenever you install a version/loader:
  - Vanilla / Paper / Fabric: `-jar server.jar nogui` or `-jar server-launch.jar nogui`
  - Forge / NeoForge: `@user_jvm_args.txt` (if present) + `@libraries/.../unix_args.txt` + `nogui`
- The panel talks to the Docker Engine API through the socket proxy to create/start/stop one paired playit container per Minecraft container. The playit container uses `NetworkMode: container:<minecraft-container>` so `127.0.0.1:<port>` inside the agent is the Minecraft server itself. Its state is stored in a named volume and its ownership/state is tracked in `.panel/playit.json` (mode `0600`).
- Panel metadata lives in `Server/.panel/`:
  - `launch.json`, `launch.args` — current installation and launch arguments
  - `mods.json` — mod manifest used for identification, updates and removal
  - `auth.json`, `session.secret` — password hash and session signing secret
  - `initial-password.txt` — only created when `PANEL_PASSWORD` was not set
  - `settings.json` — storage limits, backup schedule and playit network defaults
  - `playit.json` — playit account link/agent key state (never returned to the browser in full)
  - `tmp/`, `backups/`, `launch-backups/`, `player-backups/` — staging, backups and per-player NBT edit backups

## Security notes

- Passwords are hashed with scrypt (N=32768) and compared in constant time.
- Sessions use HMAC-SHA256 signed, `HttpOnly`, `SameSite=Strict` cookies; logout revokes the session token. CSRF tokens are required in `X-CSRF-Token` for every state-changing request.
- Login is rate-limited per IP (5 failures per 10 minutes → 15 minute block).
- Strict security headers and a Content-Security-Policy are sent; the UI has no CDN dependencies and renders upstream/player data with `textContent` only. Player skins are proxied same-origin; the CSP does not allow external images.
- Upstream requests are restricted to HTTPS and allowlisted hosts (Mojang, Fabric, Forge, NeoForge, PaperMC, Modrinth, playit.gg, player skin host), with redirect validation, size limits, checksum verification, and JAR magic checks. Icons and skins are proxied and restricted to image content types.
- Archives (backups and imports) are extracted with strict path-traversal checks; absolute paths, `..`, symlinks and unsupported entry types are rejected, with entry-count/size limits. Server import never imports `.panel` data, never deletes existing files, and creates a full safety backup first.
- Offline player NBT edits are rejected while the server is running, validate every field server-side, preserve unknown NBT tags, and back up the original `.dat` file first.
- File operations use strict filename validation and path-traversal checks; server commands are sent over stdin without a shell. Installs/backups/imports run as serialized background jobs.
- **Docker socket warning:** the raw Docker socket is still root-equivalent on the host, so it is only mounted into the small `docker-socket-proxy` companion container, never into the main panel container. The proxy restricts API calls to this pair's server/playit container and the configured playit image, and should stay reachable only on the internal `mcpanel-docker-proxy` network. Keep `PANEL_PASSWORD` and `DOCKER_PROXY_TOKEN` strong, put the panel behind HTTPS/a trusted network or VPN, and do not expose it publicly without protection. If you do not want the panel to manage the playit container at all, remove the `docker-socket-proxy` service and `depends_on`/Docker environment from `docker-compose.yml`; playit management will gracefully report that container management is unavailable while the rest of the panel keeps working.
- Keep `.env` private (it is gitignored).
- **Back up your world** before changing Minecraft versions or loaders — world/mod compatibility can break across major versions.
