#!/bin/sh
# Start script used by the Docker image (and Render).
# Applies migrations, optionally reloads the demo data, then starts the server.
set -e
npx prisma migrate deploy
if [ "$SEED_DEMO_ON_START" = "true" ]; then
  echo "SEED_DEMO_ON_START=true: reloading demo data"
  npx tsx prisma/seed.ts
fi
exec node dist/index.js
