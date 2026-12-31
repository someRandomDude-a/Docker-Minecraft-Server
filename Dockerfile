FROM node:22-bookworm-slim AS node

FROM eclipse-temurin:25-jre

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Copy the Node.js runtime for the zero-dependency web management panel.
COPY --from=node /usr/local/bin/node /usr/local/bin/node

# Web management panel (no npm install needed).
COPY panel /panel

COPY start.sh /start.sh
RUN chmod +x /start.sh

# Minecraft server files live in /Server (mounted as a volume).
WORKDIR /Server

EXPOSE 25565 8080

CMD ["node", "/panel/server.js"]
