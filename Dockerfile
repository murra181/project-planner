# Multi-stage build for Workbench (single Node 24 container)
FROM node:24-slim AS builder

WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY client/package.json ./client/

RUN npm install

COPY shared ./shared
COPY server ./server
COPY client ./client

RUN npm -w shared run build && npm -w server run build && npm -w client run build

FROM node:24-slim AS runtime

ARG INSTALL_PLAYWRIGHT=false
WORKDIR /app

LABEL org.opencontainers.image.source="https://github.com/murra181/project-planner"
LABEL org.opencontainers.image.description="Workbench: self-hosted project planner, unified inventory, and anti-fake-sale price tracker"

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
ENV DB_PATH=/app/data/workbench.db

COPY package.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY client/package.json ./client/

RUN npm install --omit=dev --workspace=shared --workspace=server --include-workspace-root

RUN if [ "$INSTALL_PLAYWRIGHT" = "true" ]; then \
      npm install --no-save playwright && npx playwright install --with-deps chromium; \
    fi

COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

RUN mkdir -p /app/data

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/dist/index.js"]
