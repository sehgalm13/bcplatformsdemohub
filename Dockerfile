# Demo Hub production image (used by Render; see render.yaml).
# Full (non-slim) image: it ships OpenSSL and CA certificates, which Prisma's migration engine needs.
FROM node:22-bookworm

RUN corepack enable

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Dependencies first, for layer caching.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/hub/package.json apps/hub/package.json
COPY apps/hub/prisma apps/hub/prisma
COPY apps/hub/prisma.config.ts apps/hub/prisma.config.ts
COPY packages/content/package.json packages/content/package.json
COPY packages/tokens/package.json packages/tokens/package.json
# prisma generate (postinstall) reads DATABASE_URL from the config; a placeholder is enough at build time.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm install --frozen-lockfile

COPY . .
# Synthetic data only: generated from data/synthetic/config.yaml, never real data.
RUN pnpm data:generate \
  && pnpm decks:build \
  && DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
CMD ["sh", "scripts/start.sh"]
