FROM node:22-bookworm-slim AS node

FROM eclipse-temurin:25-jre

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Copy the Node.js runtime for the zero-dependency web management panel.
COPY --from=node /usr/local/bin/node /usr/local/bin/node

# Optional addon build flag. Set --build-arg INSTALL_PLAYIT=false for a core
# image without the Playit.gg tunnel addon (direct port forwarding only).
ARG INSTALL_PLAYIT=true

# Web management panel (no npm install needed).
COPY panel /panel
RUN if [ "$INSTALL_PLAYIT" != "true" ]; then rm -rf /panel/addons/playit; fi

COPY start.sh /start.sh
RUN chmod +x /start.sh

# Minecraft server files live in /Server (mounted as a volume).
WORKDIR /Server

EXPOSE 25565 8080

# Cap the panel's old-space growth so it stays a small neighbour of the JVM.
CMD ["node", "--max-old-space-size=256", "/panel/server.js"]
