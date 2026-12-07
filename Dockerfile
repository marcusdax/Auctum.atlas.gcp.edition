# Cloud Run Production Dockerfile for Auctum.atlas.gcp.edition
FROM node:20-alpine AS builder
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

# Copy workspace manifests first for layer caching
COPY package.json package-lock.json* ./
COPY packages/atlas-trust/package.json ./packages/atlas-trust/
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

# Install workspace dependencies
RUN npm install --no-audit --no-fund

# Copy workspace source
COPY packages/atlas-trust ./packages/atlas-trust
COPY backend ./backend

# Build @atlas/trust, generate Prisma client, and compile backend
RUN npm run build --workspace=@atlas/trust
RUN npm --prefix backend run db:generate
RUN npm --prefix backend run build

FROM node:20-alpine AS runner
RUN apk add --no-cache libc6-compat openssl
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080
WORKDIR /app

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/atlas-trust ./packages/atlas-trust
COPY --from=builder /app/backend ./backend

RUN sed -i 's/\r$//' /app/backend/docker-entrypoint.sh && chmod +x /app/backend/docker-entrypoint.sh

WORKDIR /app/backend
EXPOSE 8080
CMD ["/bin/sh", "/app/backend/docker-entrypoint.sh"]
