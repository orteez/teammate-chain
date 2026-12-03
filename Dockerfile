# syntax = docker/dockerfile:1

# 1. Download the raw sport data (cached: re-runs only when the fetch scripts or DATA_REFRESH change).
# 2. Build the sport data (data/sports/*.json), validate it, build the site (Vite) and the server bundle (esbuild).
# 3. Run the Node server: on startup it loads data/sports/*.json into the database (when the version changed)
#    and serves the API + dist/ (see server/main.ts, ADR 21). Node >= 22.16 for the built-in node:sqlite.
ARG NODE_VERSION=22.21.1

FROM node:${NODE_VERSION}-slim AS raw
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY tools/fetch-*.sh tools/
# Change to pull fresh sources: fly deploy --build-arg DATA_REFRESH=$(date +%F)
ARG DATA_REFRESH=initial
RUN echo "data refresh: $DATA_REFRESH" && ./tools/fetch-nba.sh && ./tools/fetch-nfl.sh && ./tools/fetch-mlb.sh


FROM node:${NODE_VERSION}-slim AS build
LABEL fly_launch_runtime="Node.js"
WORKDIR /app

# No native modules (SQLite is built into Node), so no compiler toolchain is needed.
COPY package-lock.json package.json ./
RUN npm ci --include=dev

COPY . .
COPY --from=raw /app/data/raw ./data/raw
RUN npm run data:build && npm run build && npm prune --omit=dev


FROM node:${NODE_VERSION}-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080 \
    # SQLite on the Fly volume (fly.toml [mounts]). Set DATABASE_URL=postgres://… to use Postgres instead.
    DATABASE_URL=sqlite:/data/app.db \
    SPORTS_DIR=/app/data/sports \
    NODE_NO_WARNINGS=1
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY --from=build /app/data/sports ./data/sports

# fly.toml internal_port
EXPOSE 8080
CMD [ "node", "dist-server/main.mjs" ]
