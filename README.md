# Nexora — AI-Powered Project Management Platform

A full-stack workspace and project management platform built with **React**, **Tailwind CSS**, **Express**, **Clerk**, **Neon PostgreSQL (Prisma)**, **Inngest**, **Nodemailer**, a **Python FastAPI AI/ML microservice**, and **Google Gemini**.

## Features

### Core Project Management
- **Authentication & Multi-Workspace Organizations** — Sign up/in with Clerk, create and switch workspaces, and invite members with `ADMIN` / `MEMBER` roles.
- **Automatic Clerk → Neon Sync** — Users, workspaces, and memberships sync via Inngest webhooks and on-demand via `clerkClient`.
- **Projects & Tasks (List + Kanban Board)** — Create, edit, filter, bulk delete, and drag-and-drop tasks across `To Do`, `In Progress`, and `Done`.
- **Calendar, Analytics & Discussions** — Due-date calendar, Recharts analytics, global search, task comment threads, and dark/light mode.
- **Background Jobs & Email Notifications** — Inngest workflows send task assignment and reminder emails via Nodemailer/Brevo.

### Hybrid AI/ML & Generative AI
- **Task Delay Prediction (ML)** — Compares **Logistic Regression**, **Random Forest**, and **XGBoost** with 5-fold Stratified Cross-Validation in leakage-safe scikit-learn pipelines. Serves delay probabilities, `Low` / `Medium` / `High` risk badges, and contributing factors. *(Initially trained on clearly labelled synthetic data until sufficient historical records exist.)*
- **Intelligent Workload Analysis (Rule-Based)** — Transparent priority/overdue scoring that identifies overloaded members, available capacity, overdue tasks, and reassignment suggestions.
- **Project Completion Forecasting (Statistical Baseline)** — Velocity-based completion date estimates adjusted for team overload, with delay risk, health status, confidence, and 6-week trends.
- **Nexora AI Assistant (Google Gemini)** — Context-grounded chat assistant (floating drawer + `/ai-insights` tab) and one-click executive project summaries using authorized workspace data only, with deterministic fallback when `GEMINI_API_KEY` is not set.

## Architecture

```text
React Frontend (Vite) ──▶ Express Backend (Clerk Auth + Prisma/Neon + Gemini) ──▶ Python FastAPI AI/ML Service
```

## Project Structure

```text
├── ai-service/             # Python FastAPI AI/ML microservice (Docker: python:3.12-slim)
│   ├── app/                # FastAPI entrypoint, routes, schemas, ML/analytics services
│   ├── ml/                 # Synthetic data, preprocessing, training, evaluation, artifacts
│   ├── tests/              # pytest suite
│   ├── Dockerfile
│   ├── docker-compose.yml  # Local AI service compose
│   ├── pytest.ini
│   └── requirements.txt
├── backend/                # Express 5 API, Prisma ORM, Clerk auth, Gemini & AI proxy
│   ├── configs/            # Prisma (Neon adapter) & Nodemailer
│   ├── controllers/        # Workspace, Project, Task, Comment, AI controllers
│   ├── inngest/            # Event handlers & scheduled jobs
│   ├── middlewares/        # Clerk auth protection
│   ├── prisma/             # PostgreSQL schema
│   ├── routes/             # REST API routes
│   ├── services/           # AI client, feature builder, Gemini service
│   ├── Dockerfile
│   └── server.js
├── deploy/                 # AWS EC2 deployment guide & Nginx reverse proxy config
│   ├── AWS_DEPLOYMENT.md
│   └── nginx.conf
├── frontend/               # React 19 + Vite + Tailwind CSS v4 + Redux Toolkit
│   ├── public/             # Nexora SVG favicon
│   └── src/                # Pages, components (including AI Insights & Assistant), slices
└── docker-compose.prod.yml # Production compose (backend + private ai-service)
```

## Local Development

### Prerequisites
- Node.js 20+
- Docker Desktop (recommended for `ai-service`, avoiding host Python wheel issues)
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

Start with Docker:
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

Push schema and start:
```bash
npx prisma db push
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

## Model Training, Evaluation & Retraining

```bash
# Train & compare Logistic Regression, Random Forest, and XGBoost (synthetic)
python ml/training/train.py --version v1.0.0

# Retrain on exported historical CSV task records
python ml/training/train.py --data ml/data/historical_tasks.csv --version v2.0.0 --real-data

# Evaluate saved artifact
python ml/evaluation/evaluate.py --model ml/artifacts/latest_model.joblib --data ml/data/synthetic_tasks_v1.csv
```

Versioned artifacts are saved to `ai-service/ml/artifacts/` (`delay_model_<version>.joblib`, `latest_model.joblib`, and `model_metadata.json`).

## API Endpoints

### Core
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/workspaces` | Fetch & sync workspaces for the signed-in user |
| `POST` | `/api/workspaces/add-member` | Add a member to a workspace |
| `POST` | `/api/projects` | Create a project |
| `PUT` | `/api/projects` | Update a project |
| `DELETE` | `/api/projects/:id` | Delete a project |
| `POST` | `/api/projects/:projectId/addMember` | Add a workspace member to a project |
| `POST` | `/api/tasks` | Create a task and trigger assignment email |
| `PUT` | `/api/tasks/:id` | Update a task |
| `POST` | `/api/tasks/delete` | Bulk delete tasks |
| `POST` | `/api/comments` | Add a comment |
| `GET` | `/api/comments/:taskId` | Get task comments |

### AI / ML (Clerk-Protected & Workspace-Scoped)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/ai/status` | Health check for FastAPI ML service & Gemini config |
| `GET` | `/api/ai/model-info` | Active ML model metadata, metrics & comparison |
| `GET` | `/api/ai/workspace/:workspaceId/insights` | Combined delay predictions, workload & forecasts |
| `POST` | `/api/ai/workspace/:workspaceId/delay-predictions` | Task delay risk predictions (optional `projectId`) |
| `GET` | `/api/ai/workspace/:workspaceId/workload` | Rule-based team workload & reassignment suggestions |
| `GET` | `/api/ai/project/:projectId/forecast` | Statistical baseline completion forecast |
| `POST` | `/api/ai/project/:projectId/summary` | AI-generated executive project summary |
| `POST` | `/api/ai/assistant` | Grounded AI Project Assistant Q&A |

## Deployment (AWS EC2 + S3/CloudFront or Vercel)

See [deploy/AWS_DEPLOYMENT.md](./deploy/AWS_DEPLOYMENT.md) for the complete production deployment guide using `docker-compose.prod.yml`, Nginx, and Certbot HTTPS.

## Author

**Dulshan Chamika** — [dulshanchamika2@gmail.com](mailto:dulshanchamika2@gmail.com)

## License

MIT — see [LICENSE](./LICENSE).
