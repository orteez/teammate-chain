# syntax = docker/dockerfile:1

# Build the site (Vite) and the server bundle (esbuild), then run the Node server, which serves
# both the API and dist/ (see server/main.ts). Node >= 22.16 for the built-in node:sqlite.
ARG NODE_VERSION=22.21.1

FROM node:${NODE_VERSION}-slim AS build
LABEL fly_launch_runtime="Node.js"
WORKDIR /app

# No native modules (SQLite is built into Node), so no compiler toolchain is needed.
COPY package-lock.json package.json ./
RUN npm ci --include=dev

COPY . .
RUN npm run build && npm prune --omit=dev


FROM node:${NODE_VERSION}-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080 \
    # SQLite on the Fly volume (fly.toml [mounts]). Set DATABASE_URL=postgres://… to use Postgres instead.
    DATABASE_URL=sqlite:/data/app.db \
    NODE_NO_WARNINGS=1
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server

# fly.toml internal_port
EXPOSE 8080
CMD [ "node", "dist-server/main.mjs" ]
