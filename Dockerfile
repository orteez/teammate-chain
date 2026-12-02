# syntax = docker/dockerfile:1

# Build the static site with Node, then serve dist/ with nginx (see nginx.conf).
ARG NODE_VERSION=22.21.1

FROM node:${NODE_VERSION}-slim AS build
LABEL fly_launch_runtime="Vite"
WORKDIR /app

# No native modules here, so no compiler toolchain is needed.
COPY package-lock.json package.json ./
RUN npm ci --include=dev

COPY . .
RUN npm run build


FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

# fly.toml internal_port
EXPOSE 8080
CMD [ "nginx", "-g", "daemon off;" ]
