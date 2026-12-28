#!/bin/sh
# Container entrypoint: apply migrations, create the first admin if there are no users, start the hub.
set -e
cd /app/apps/hub
pnpm exec prisma migrate deploy
pnpm exec tsx scripts/bootstrap-admin.ts
# Render's instance has 512 MB: give the server's JavaScript heap 300 MB (Node's default here is about 256 MB,
# which a catalogue upload and the registry copies in memory can exceed), leaving the rest for Node itself.
# A smaller area for new objects (8 MB) keeps the peaks of a large search lower.
export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--max-old-space-size=300"
# glibc keeps one memory pool per thread by default; two are enough here and give freed memory back sooner.
export MALLOC_ARENA_MAX=2
# Connections stay open for two minutes: closed after Node's 5 s, one that Render's front server was just using again gave a random 502.
# Started directly: "pnpm exec" would stay beside the server and hold about 50 MB of the 512.
exec node --max-semi-space-size=8 node_modules/next/dist/bin/next start --port "${PORT:-3000}" --hostname 0.0.0.0 --keepAliveTimeout 120000
