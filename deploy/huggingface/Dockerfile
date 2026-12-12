# PitLane API on a Hugging Face Docker Space (free, no card)
#
# A Space builds from its own repo root, so this image clones the application
# rather than duplicating it: rebuild the Space and it picks up `main`.
FROM node:22-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

ARG REPO=https://github.com/ShazelRizwan00/PitLane.git
ARG REF=main

WORKDIR /app
RUN git clone --depth 1 --branch "$REF" "$REPO" .

# Production dependencies only: tsx and better-sqlite3 are real dependencies, so
# the API runs straight from TypeScript with no build step.
RUN npm ci --omit=dev

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=7860 \
    DATABASE_URL=/data/pitlane.db

# Spaces give an ephemeral container disk. Snapshots and the stale fallback are
# re-created from upstream after a restart, so losing them is a cache miss, not
# data loss.
RUN mkdir -p /data

EXPOSE 7860
CMD ["npx", "tsx", "server/src/index.ts"]
