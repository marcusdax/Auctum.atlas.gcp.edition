FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

FROM base AS trust-builder
WORKDIR /trust
COPY packages/atlas-trust/package*.json ./
RUN npm install
COPY packages/atlas-trust/tsconfig.json ./
COPY packages/atlas-trust/src ./src/
RUN npx tsc

FROM base AS deps
COPY --from=trust-builder /trust /packages/atlas-trust
COPY backend/package*.json ./
RUN node -e "const fs=require('fs'),p=JSON.parse(fs.readFileSync('package.json','utf8'));if(p.dependencies&&p.dependencies['@atlas/trust']==='*')p.dependencies['@atlas/trust']='file:/packages/atlas-trust';fs.writeFileSync('package.json',JSON.stringify(p,null,2));" \
 && if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev --no-audit --no-fund; fi

FROM base AS dev-deps
COPY --from=trust-builder /trust /packages/atlas-trust
COPY backend/package*.json ./
RUN node -e "const fs=require('fs'),p=JSON.parse(fs.readFileSync('package.json','utf8'));if(p.dependencies&&p.dependencies['@atlas/trust']==='*')p.dependencies['@atlas/trust']='file:/packages/atlas-trust';fs.writeFileSync('package.json',JSON.stringify(p,null,2));" \
 && if [ -f package-lock.json ]; then npm ci; else npm install --no-audit --no-fund; fi

FROM dev-deps AS builder
COPY backend/tsconfig.json ./
COPY backend/prisma ./prisma/
COPY backend/src ./src/
RUN npx prisma generate
RUN npx tsc --noEmit
RUN npx tsc

FROM dev-deps AS runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma/
COPY --from=builder /app/dist ./dist
COPY --from=trust-builder /trust /packages/atlas-trust
# Source is kept for one-shot operational scripts (demo seed, smoke tooling).
COPY --from=builder /app/src ./src
COPY backend/docker-entrypoint.sh /app/docker-entrypoint.sh
RUN sed -i 's/\r$//' /app/docker-entrypoint.sh && chmod +x /app/docker-entrypoint.sh

EXPOSE 5000
ENTRYPOINT ["/app/docker-entrypoint.sh"]
