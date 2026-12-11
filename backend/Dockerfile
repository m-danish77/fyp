FROM node:22-alpine AS builder
WORKDIR /app

# Prisma needs OpenSSL on Alpine; libc6-compat covers native module compatibility.
RUN apk add --no-cache openssl libc6-compat

COPY package*.json ./
COPY prisma ./prisma/
RUN npm ci
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src/
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
RUN apk add --no-cache openssl libc6-compat

COPY package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma

# Informational only. Render injects PORT (default 10000) at runtime, and the
# server reads process.env.PORT instead of relying on this value.
EXPOSE 10000

# Apply committed migrations only. Never run db seed or reset on startup.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node dist/server.js"]
