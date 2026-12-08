# syntax=docker/dockerfile:1
# Reproducible dev/CI environment: same Bun + Node versions on every machine.
#   docker build -t wordastro .
#   docker run --rm wordastro                # bun run verify (lint + admin UI gate + tests)
#   docker run --rm -it wordastro bash       # shell
# shortcut: no app server yet; add a production stage when apps/ exists.
FROM oven/bun:1.4.4
# Scripts (parity, admin UI gate) and vitest run on Node >= 22.12.
COPY --from=node:22-slim /usr/local/bin/node /usr/local/bin/node
WORKDIR /repo
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
CMD ["bun", "run", "verify"]
