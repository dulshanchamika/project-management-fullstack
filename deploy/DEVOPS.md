# Nexora DevOps Lifecycle Guide

This document summarizes how Nexora follows a complete DevOps lifecycle across **Plan → Code → Build → Test → Release → Deploy → Operate & Monitor**.

## 1. Branching & Workflow
- `main` — production-ready branch (triggers **CD** on push).
- `develop` — integration branch for upcoming changes (triggers **CI** on push/PR).
- `feat/*`, `fix/*`, `chore/*` — short-lived feature/fix branches merged via Pull Request into `develop` or `main`.
- Keep `.env` files untracked; update `.env.example` whenever adding environment variables.

## 2. Local Verification Before Pushing
Run these checks locally before opening a Pull Request:

```bash
# Frontend
cd frontend && npm ci && npm run lint && npm run build

# Backend
cd backend && npm ci && npx prisma validate && npm run check && npm test

# AI Service (requires Python 3.12+ or Docker)
cd ai-service && pytest -v
```

## 3. Continuous Integration (`.github/workflows/ci.yml`)
Runs automatically on every push and PR to `main` / `develop`:
1. **Frontend**: `npm ci` → ESLint → Vite production build.
2. **Backend**: `npm ci` → `prisma validate` → JS syntax check → `node --test` unit tests.
3. **AI Service**: install deps → generate synthetic dataset & train baseline model → **model quality gate** (`roc_auc >= 0.75`, `f1_score >= 0.65`, `accuracy >= 0.65`, `cv_roc_auc_mean >= 0.72`) → `pytest -v`.
4. **Docker Build Check**: verifies both `backend` and `ai-service` Dockerfiles build cleanly with Buildx caching.

## 4. Continuous Delivery & Deployment (`.github/workflows/cd.yml`)
Runs automatically on push to `main` (or manually via `workflow_dispatch`):
1. Builds and pushes images to **GitHub Container Registry (GHCR)**:
   - `ghcr.io/<owner>/nexora-backend:latest` and `:sha-<commit>`
   - `ghcr.io/<owner>/nexora-ai-service:latest` and `:sha-<commit>`
2. Deploys to **AWS EC2** via SSH, pulls the immutable `sha-<commit>` images, runs `docker compose -f docker-compose.prod.yml up -d --remove-orphans`, verifies `http://127.0.0.1:5000/health`, and prunes old dangling images.

### Required GitHub Repository Secrets
Add these under **GitHub Repo → Settings → Secrets and variables → Actions** (or inside the `production` Environment):

| Secret | Required | Description |
| :--- | :--- | :--- |
| `EC2_HOST` | For auto-deploy | Public IP or DNS of your EC2 instance |
| `EC2_SSH_KEY` | For auto-deploy | Private `.pem` SSH key for EC2 |
| `EC2_USER` | Optional (default: `ubuntu`) | SSH username |
| `EC2_PORT` | Optional (default: `22`) | SSH port |
| `EC2_APP_DIR` | Optional (default: `~/nexora`) | Path to cloned repo on EC2 |
| `GHCR_USERNAME` | Optional (if GHCR packages are private) | GitHub username |
| `GHCR_TOKEN` | Optional (if GHCR packages are private) | PAT with `read:packages` scope |

> If `EC2_HOST` / `EC2_SSH_KEY` are not set yet, CD still builds and pushes images to GHCR and skips SSH deployment gracefully.

## 5. Rollback Procedure
Because every deployment is tagged with `sha-<commit>`, rolling back on EC2 is fast and deterministic:

```bash
cd ~/nexora
export BACKEND_IMAGE="ghcr.io/<owner>/nexora-backend:sha-<previous-commit>"
export AI_SERVICE_IMAGE="ghcr.io/<owner>/nexora-ai-service:sha-<previous-commit>"
docker compose -f docker-compose.prod.yml up -d
curl -fsS http://127.0.0.1:5000/health
```

## 6. Operate & Monitor
- **Backend health**: `GET /health` returns `{ status: "ok", service: "nexora-backend", uptime, timestamp }`.
- **AI Service health**: `GET /health` (internal Docker network `http://ai-service:8000/health`).
- **Logs**: `docker compose -f docker-compose.prod.yml logs -f`
- **Container status**: `docker compose -f docker-compose.prod.yml ps`
- **Dependency security & updates**: automated weekly PRs via `.github/dependabot.yml`.
