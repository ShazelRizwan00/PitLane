---
title: PitLane API
emoji: 🏁
colorFrom: red
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# PitLane API — free hosting on Hugging Face Spaces

Fastify 5 + SQLite API for the PitLane frontend. This Space exists only to run
the API for free: the image below clones
<https://github.com/ShazelRizwan00/PitLane> at build time, so there is nothing to
keep in sync — rebuild the Space to pick up a new commit.

## Create it (once)

1. <https://huggingface.co/new-space> → name `pitlane-api` → **SDK: Docker** →
   *Blank* template → **CPU basic** (free) → Create.
2. Copy the two files from this folder into the Space repo:

   ```bash
   git clone https://huggingface.co/spaces/<your-user>/pitlane-api hf-space
   cp deploy/huggingface/Dockerfile deploy/huggingface/README.md hf-space/
   cd hf-space
   git add . && git commit -m "PitLane API" && git push
   ```

   Or add the GitHub repo as a second remote and push this directory once:

   ```bash
   git remote add hf https://huggingface.co/spaces/<your-user>/pitlane-api
   git subtree push --prefix deploy/huggingface hf main
   ```

3. Space → **Settings → Variables and secrets**:

   | Name | Value |
   | --- | --- |
   | `CORS_ORIGIN` | `https://your-vercel-app.vercel.app` (comma separate for several) |
   | `SEASON` | `2026` |
   | `OPENF1_API_KEY` | *optional secret* — unlocks real-time OpenF1 polling |

4. Wait for the build, then check
   `https://<your-user>-pitlane-api.hf.space/api/health` → `{"status":"ok",...}`.

5. Point the frontend at `https://<your-user>-pitlane-api.hf.space/api` via
   `VITE_API_BASE_URL` and redeploy Vercel.

## What free hosting costs you

- **Ephemeral disk.** `DATABASE_URL=/data/pitlane.db` lives inside the
  container. After a restart the prediction snapshots and the stale fallback are
  gone; the API re-fetches from Jolpica/OpenF1 on demand. Nothing is lost that
  cannot be rebuilt, and the UI never invents data either way.
- **Sleep.** Idle Spaces pause and cold-start on the next request (a few
  seconds). The frontend's loading states cover it.
- **Basic CPU.** 2 vCPU / 16 GB is plenty for a cached read API; the rate limiter
  and TTL cache exist precisely so one visitor cannot hammer the upstreams.

If you would rather have a real persistent volume, the same root `Dockerfile`
deploys unchanged to Render (`render.yaml`), Fly (`fly.toml`, volumes billed
against the free credit) or a free Oracle Cloud VM.
