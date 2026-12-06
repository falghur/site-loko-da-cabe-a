# syntax=docker/dockerfile:1
FROM node:26.13.1-bookworm-slim AS toolchain
ENV PNPM_HOME=/opt/pnpm \
    PATH=/opt/pnpm/node_modules/.bin:$PATH \
    ASTRO_TELEMETRY_DISABLED=1 \
    TURBO_TELEMETRY_DISABLED=1
RUN npm install --prefix "$PNPM_HOME" --no-audit --no-fund pnpm@10.34.9
WORKDIR /workspace
RUN mkdir -p /var/lib/platform/media && chown node:node /workspace /var/lib/platform/media

FROM toolchain AS dependencies
COPY --chown=node:node package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY --chown=node:node apps/automotive-web/package.json apps/automotive-web/
COPY --chown=node:node apps/martial-arts-web/package.json apps/martial-arts-web/
COPY --chown=node:node apps/admin/package.json apps/admin/
COPY --chown=node:node apps/api/package.json apps/api/
COPY --chown=node:node packages/database/package.json packages/database/
COPY --chown=node:node packages/auth-security/package.json packages/auth-security/
COPY --chown=node:node packages/automotive-contracts/package.json packages/automotive-contracts/
USER node
RUN --mount=type=cache,id=platform-pnpm,target=/pnpm/store,uid=1000,gid=1000 \
    pnpm install --frozen-lockfile --store-dir /pnpm/store

FROM dependencies AS development
COPY --chown=node:node . .
RUN pnpm --filter @platform/database... build && pnpm --filter @platform/automotive-contracts build
ENTRYPOINT ["pnpm"]

FROM dependencies AS browser-test
USER root
RUN apt-get update \
    && apt-get install -y --no-install-recommends chromium fonts-liberation poppler-utils zbar-tools \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --prefix /opt/browser --no-audit --no-fund playwright-core@1.58.2
USER node
COPY --chown=node:node . .
RUN pnpm --filter @platform/database... build && pnpm --filter @platform/automotive-contracts build
ENTRYPOINT ["pnpm"]

FROM development AS build
RUN pnpm build

FROM development AS video-worker
USER root
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*
USER node
