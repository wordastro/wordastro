# syntax=docker/dockerfile:1
# Multi-stage build: Bun installs and builds the Astro app; Node runs it.
#   docker build -t wordastro .
#   docker run -p 4321:4321 -v wordastro-data:/app/data -e WA_ENCRYPTION_KEY=... -e WA_SITE_URL=http://localhost:4321 wordastro
FROM oven/bun:1.4.4 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/web/package.json apps/web/package.json
COPY packages ./packages
COPY apps ./apps
COPY tsconfig.base.json turbo.json biome.json ./
RUN bun install --frozen-lockfile
RUN bun --filter @wa/web build

FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4321
COPY --from=build /app/package.json /app/bun.lock ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/web/package.json ./apps/web/package.json
COPY --from=build /app/apps/web/node_modules ./apps/web/node_modules
COPY --from=build /app/apps/web/dist ./apps/web/dist
RUN mkdir -p /app/data
VOLUME ["/app/data"]
EXPOSE 4321
CMD ["node", "apps/web/dist/server/entry.mjs"]
