# Self-hosted ClickIT Support / Netevo PSA: one image with the React app and the API server.
# Built by /srv/netevo-psa/compose.yaml on netevo-psa (see server/README.md).

# ---- 1. Build the React front end for self-hosting
FROM node:22-bookworm-slim AS web
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG APP_ID=clickit-support
ENV VITE_SELF_HOSTED=true VITE_BASE44_APP_ID=${APP_ID}
RUN npx vite build

# ---- 2. Server (Deno) with the app's backend functions
FROM denoland/deno:2.9.6
WORKDIR /app
ENV DENO_DIR=/deno-dir DIST_DIR=/app/dist DATA_DIR=/data BASE44_DIR=/app/base44 FUNCTIONS_BUILD_DIR=/app/.build/functions
COPY server ./server
COPY base44 ./base44
COPY --from=web /src/dist ./dist
# Prepare the functions and download every npm package they and the server use, at build time.
RUN cd server && deno run -A tools/build-functions.ts \
 && deno cache main.ts tools/create-admin.ts tools/import-from-base44.ts tools/netlock-probe.ts tools/threatdown-probe.ts tools/cleanup-old-backups.ts \
 && for f in /app/.build/functions/*/entry.ts; do deno cache "$f" || exit 1; done
RUN mkdir -p /data && chown -R deno:deno /data /app/.build /deno-dir
USER deno
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD deno eval "const r = await fetch('http://127.0.0.1:3000/api/health'); Deno.exit(r.ok ? 0 : 1)"
WORKDIR /app/server
CMD ["deno", "run", "-A", "main.ts"]
