#!/bin/sh
# Container entrypoint: apply migrations, create the first admin if there are no users, start the hub.
set -e
cd /app/apps/hub
pnpm exec prisma migrate deploy
pnpm exec tsx scripts/bootstrap-admin.ts
# Render's instance has 512 MB: give the server's JavaScript heap 352 MB (Node's default here is about 256 MB,
# which a catalogue upload and the registry copies in memory can exceed), leaving the rest for Node itself.
export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--max-old-space-size=352"
exec pnpm exec next start --port "${PORT:-3000}" --hostname 0.0.0.0
