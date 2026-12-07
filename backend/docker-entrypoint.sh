#!/bin/sh
set -e

if [ -n "$DATABASE_URL" ]; then
  echo "Running Prisma DB push..."
  npx prisma db push --skip-generate 2>&1 || echo "prisma db push failed, continuing..."
fi

echo "Starting AUCTUM Atlas API..."
exec npx tsx dist/src/server.js
