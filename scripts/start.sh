#!/bin/sh
# Container entrypoint: apply migrations, create the first admin if there are no users, start the hub.
set -e
cd /app/apps/hub
pnpm exec prisma migrate deploy
pnpm exec tsx scripts/bootstrap-admin.ts
exec pnpm exec next start --port "${PORT:-3000}" --hostname 0.0.0.0
