# PitLane API — Fastify 5 + SQLite
#
# The API is a long-lived Node process with a local SQLite file and an in-memory
# TTL cache, so it is containerised rather than run as a serverless function.
# Debian slim (not alpine) because better-sqlite3 ships prebuilt glibc binaries.
FROM node:22-slim AS runtime

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001 \
    DATABASE_URL=/data/pitlane.db

WORKDIR /app

# better-sqlite3 ships prebuilt binaries, but keep a toolchain so a missing
# prebuild (different Node ABI) compiles instead of failing the deploy.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

# Install production dependencies first so the layer caches between code changes.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Runtime sources. `tsx` runs the TypeScript directly; tsconfig supplies the
# `@shared/*` path alias the server imports through.
COPY tsconfig.json ./
COPY shared ./shared
COPY server ./server

# Prediction snapshots and the cached SQLite database live here. Mount a volume
# (Render disk, Fly volume, docker -v) so they survive a restart.
VOLUME ["/data"]
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npx", "tsx", "server/src/index.ts"]
