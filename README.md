# Nexora — AI-Powered Project Management Platform

A full-stack, multi-user project management platform built with **React 19**, **Tailwind CSS v4**, **Express 5**, **Socket.IO**, **Clerk**, **Neon PostgreSQL (Prisma)**, **Inngest**, **Nodemailer**, a **Python FastAPI AI/ML microservice (XGBoost / scikit-learn)**, and **Google Gemini**.

## Features

### Core Collaboration & Role-Based Access Control
- **Authentication & Multi-Workspace Organizations** — Sign up/in via Clerk (Email/Password & Google OAuth), create organizations, and invite members via email.
- **Role-Based Permissions & Project Isolation** — Workspace roles (`ADMIN`, `MANAGER`, `MEMBER`) and per-project roles (`MANAGER`, `DEVELOPER`, `TESTER`, `DESIGNER`, `MEMBER`). Non-privileged members only see projects they lead or belong to (`project_members` read isolation).
- **Automatic Clerk → Neon Sync** — Users, organizations, and memberships sync automatically via Inngest webhooks and on-demand via `clerkClient`.
- **5-Stage Task Lifecycle** — Full Dev → Review → QA workflow across `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `TESTING`, and `DONE` (testers, assignees, co-assignees, and leads can move failed tests back to `IN_PROGRESS`).
- **Rich Task Management** — Primary & co-assignees (`TaskAssignee`), task dependencies (`TaskDependency`), checklists (`Subtask`), local file uploads via `multer` + external URL links (`Attachment`), live stopwatch & manual time logs (`TimeEntry`), and task activity history (`TaskActivity`).

### Views, Communication & Real-Time Updates
- **Real-Time Socket.IO Sync** — Instant updates across workspace, project, and user rooms for tasks, projects, comments, subtasks, attachments, time logs, project chat, and in-app notifications.
- **Kanban, Timeline, Calendar & Files** — 5-column drag-and-drop Kanban board, Gantt-style Timeline with dependency connector lines, Calendar view, Project Files browser, Recharts Analytics, and optional project `budget`.
- **Project Team Chat & `@mentions`** — Dedicated project-level chat room alongside task-level comment threads, with `@mention` notifications and email alerts/due-date reminders via Inngest + Nodemailer.
- **Workspace Audit Logs** — Searchable, filterable `/audit-logs` view tracking who changed what across authorized projects.

### Hybrid AI/ML & Generative AI
- **Task Delay Prediction (ML)** — Trains and compares **Logistic Regression**, **Random Forest**, and **XGBoost** (`scale_pos_weight` balanced) with 5-fold Stratified Cross-Validation in leakage-safe scikit-learn pipelines. Includes a real-data pipeline (`prepare_jira_dataset.py`) trained on **50,000 real Jira issues** sampled from `huggingface:ma-pmo/jira-issue-duration` (`xgboost v1.1.0`, ROC-AUC `0.6813`).
- **Smart Task Assignment, Duration & Priority Recommendations** — Recommends best-fit project members by role and workload, estimates task completion days/hours from historical `DONE` tasks, and flags tasks needing priority upgrades (due date, overdue status, blocking dependencies).
- **Intelligent Workload Analysis (Rule-Based)** — Priority/overdue capacity scoring identifying `Overloaded`, `Balanced`, and `Available` members with reassignment suggestions.
- **Project Completion Forecasting (Statistical Baseline)** — Velocity-based completion date estimates adjusted for team overload, with delay risk, health status, confidence, and 6-week trends.
- **Nexora AI Assistant (Google Gemini)** — Context-grounded chat assistant (floating drawer + `/ai-insights` tab) and one-click executive project summaries, with deterministic fallback when `GEMINI_API_KEY` is omitted.

## Architecture

```text
React Frontend (Vite + Socket.IO Client)
        │  REST + WebSockets (Clerk JWT)
        ▼
Express 5 Backend (Prisma/Neon + Multer + Inngest + Gemini + Socket.IO)
        │  Internal HTTP + X-AI-Service-Key
        ▼
Python FastAPI AI/ML Service (XGBoost / scikit-learn + Forecast & Workload)
```

## Project Structure

```text
├── ai-service/             # Python FastAPI AI/ML microservice (Docker: python:3.12-slim)
│   ├── app/                # FastAPI entrypoint, routes, schemas, ML/analytics services
│   ├── ml/                 # Synthetic & Jira dataset prep, preprocessing, training, artifacts
│   ├── tests/              # pytest suite (6 tests)
│   ├── Dockerfile
│   ├── docker-compose.yml  # Local AI service compose
│   ├── pytest.ini
│   └── requirements.txt
├── backend/                # Express 5 API, Socket.IO, Prisma ORM, Clerk auth, Gemini & AI proxy
│   ├── configs/            # Prisma (Neon adapter), Socket.IO, & Nodemailer
│   ├── controllers/        # Workspace, Project, Task, Subtask, Attachment, Time, Chat, Audit, AI
│   ├── inngest/            # Event handlers & scheduled due-date reminder jobs
│   ├── middlewares/        # Clerk auth protection & Multer file upload config
│   ├── prisma/             # PostgreSQL schema (15 models, 6 enums)
│   ├── routes/             # REST API routes (43 route handlers + health/inngest)
│   ├── services/           # AI client, feature builder, recommendations, Gemini service
│   ├── tests/              # Node.js unit test suite (5 tests)
│   ├── Dockerfile
│   └── server.js
├── deploy/                 # AWS EC2 & DevOps guides + Nginx reverse proxy config
│   ├── AWS_DEPLOYMENT.md
│   ├── DEVOPS.md
│   └── nginx.conf
├── frontend/               # React 19 + Vite 7 + Tailwind CSS v4 + Redux Toolkit
│   ├── public/             # Nexora SVG favicon
│   └── src/                # 8 pages, 34 reusable components, Socket.IO & Redux slices
├── .github/workflows/      # CI (lint, build, test, ML quality gate, Docker) & CD (GHCR + EC2)
└── docker-compose.prod.yml # Production compose (backend + private ai-service)
```

## Local Development

### Prerequisites
- Node.js 20+
- Python 3.12+ (or Docker Desktop for `ai-service`)
- [Clerk](https://clerk.com) application (with Organizations enabled)
- [Neon](https://neon.tech) PostgreSQL database
- *(Optional)* [Google Gemini API key](https://aistudio.google.com/), [Inngest](https://www.inngest.com), and [Brevo](https://www.brevo.com) SMTP credentials

### 1. AI/ML Service (`ai-service/`)

Create `ai-service/.env`:
```env
AI_SERVICE_API_KEY=   # Optional shared secret (must match backend/.env if set)
ALLOWED_ORIGINS=http://localhost:5000,http://localhost:5173
LOG_LEVEL=INFO
```

Start with Docker (recommended) or local Python:
```bash
cd ai-service
docker compose up --build -d
docker compose exec ai-service pytest -v
```

Health check: `http://localhost:8000/health`

### 2. Backend (`backend/`)

```bash
cd backend
npm install
```

Create `backend/.env`:
```env
NODE_ENV=development
PORT=5000

CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
CLERK_WEBHOOK_SECRET=whsec_...

DATABASE_URL=postgresql://...
DIRECT_URL=postgresql://...

INNGEST_EVENT_KEY=...
INNGEST_SIGNING_KEY=...

SENDER_EMAIL=you@example.com
SMTP_USER=...
SMTP_PASS=...

AI_SERVICE_URL=http://localhost:8000
AI_SERVICE_API_KEY=   # Optional; must match ai-service/.env if set
GEMINI_API_KEY=       # Optional; uses deterministic grounded fallback if omitted
GEMINI_MODEL=gemini-2.5-flash
```

Push schema, generate Prisma client, and start:
```bash
npx prisma db push
npx prisma generate
npm run server
```

### 3. Frontend (`frontend/`)

```bash
cd frontend
npm install
```

Create `frontend/.env`:
```env
VITE_CLERK_PUBLISHABLE_KEY=pk_test_...
VITE_BASEURL=http://localhost:5000
```

Start dev server:
```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

## Model Training, Evaluation & Verification

```bash
# 1. Train & compare models on synthetic baseline (used by CI quality gate)
cd ai-service
python ml/training/train.py --version v1.0.0

# 2. Prepare & retrain on real Jira dataset (after placing train.parquet & test.parquet in ml/data/raw/)
python ml/data/prepare_jira_dataset.py --max-rows 50000
python ml/training/train.py --data ml/data/jira_tasks_v1.csv --version v1.1.0 --real-data

# 3. Run automated tests & checks
python -m pytest -v                 # AI service (6 tests)
cd ../backend && npm run check && npm test   # Backend syntax + unit tests (5 tests)
cd ../frontend && npm run lint && npm run build
```

Versioned artifacts are saved to `ai-service/ml/artifacts/` (`delay_model_<version>.joblib`, `latest_model.joblib`, and `model_metadata.json`).

## API Endpoints

### Workspaces, Projects, Tasks & Collaboration
| Area | Endpoints | Highlights |
| :--- | :--- | :--- |
| **Workspaces** | `GET /api/workspaces`, `POST /api/workspaces/add-member`, `PATCH /api/workspaces/:workspaceId/members/:memberId/role`, `GET /api/workspaces/:workspaceId/audit-logs` | Clerk sync, `project_members` read isolation, role management, workspace audit logs |
| **Projects** | `POST /api/projects`, `PUT /api/projects`, `DELETE /api/projects/:id`, `POST /api/projects/:projectId/addMember`, `PATCH /api/projects/:projectId/members/:memberId/role`, `GET/POST /api/projects/:projectId/messages`, `GET /api/projects/:projectId/files` | Project CRUD with `budget`, per-project roles, live team chat, project-wide files browser |
| **Tasks** | `POST /api/tasks`, `PUT /api/tasks/:id`, `POST /api/tasks/delete`, `GET /api/tasks/:id/activity`, `POST/DELETE /api/tasks/:id/assignees`, `POST/DELETE /api/tasks/:id/dependencies` | 5-stage workflow, co-assignees, dependencies, activity timeline |
| **Subtasks, Files & Time** | `/api/tasks/:taskId/subtasks`, `/api/tasks/:taskId/attachments`, `/api/tasks/:taskId/time-entries` | Checklist CRUD, `multer` uploads + URL links, time tracking |
| **Comments & Notifications** | `POST /api/comments`, `GET /api/comments/:taskId`, `GET /api/notifications`, `PUT /api/notifications/read-all`, `PUT /api/notifications/:id/read` | Task comments with `@mentions`, real-time notifications |

### AI / ML (Clerk-Protected & Workspace-Scoped)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/ai/status` | Health check for FastAPI ML service & Gemini config |
| `GET` | `/api/ai/model-info` | Active ML model metadata, metrics & comparison |
| `GET` | `/api/ai/workspace/:workspaceId/insights` | Combined delay predictions, workload & forecasts |
| `POST` | `/api/ai/workspace/:workspaceId/delay-predictions` | Task delay risk predictions (optional `projectId`) |
| `POST` | `/api/ai/workspace/:workspaceId/duration-predictions` | Task completion duration estimates |
| `GET` | `/api/ai/workspace/:workspaceId/priority-recommendations` | Priority upgrade alerts (deadlines, overdue, blockers) |
| `GET` | `/api/ai/workspace/:workspaceId/workload` | Rule-based team workload & reassignment suggestions |
| `GET` | `/api/ai/project/:projectId/forecast` | Statistical baseline completion forecast |
| `POST` | `/api/ai/project/:projectId/recommend-assignees` | Smart member assignment recommendations |
| `POST` | `/api/ai/project/:projectId/summary` | AI-generated executive project summary |
| `POST` | `/api/ai/assistant` | Grounded AI Project Assistant Q&A |

## Deployment (AWS EC2 + S3/CloudFront or Vercel)

See [deploy/AWS_DEPLOYMENT.md](./deploy/AWS_DEPLOYMENT.md) and [deploy/DEVOPS.md](./deploy/DEVOPS.md) for the complete production deployment and CI/CD guide using `docker-compose.prod.yml`, Nginx, and Certbot HTTPS.

## Author

**Dulshan Chamika** — [dulshanchamika2@gmail.com](mailto:dulshanchamika2@gmail.com)

## License

MIT — see [LICENSE](./LICENSE).
