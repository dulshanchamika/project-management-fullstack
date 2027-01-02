# Deploying Nexora on AWS (EC2 + Docker Compose + Neon + S3/CloudFront or Vercel)

This guide deploys **Nexora** with zero database migration:
- **Backend (Express 5 + Prisma)** & **AI/ML Service (FastAPI)** → Single **Ubuntu EC2** instance via Docker Compose.
- **Database** → Existing **Neon PostgreSQL**.
- **Frontend (React + Vite)** → **AWS S3 + CloudFront** (or **Vercel**).

> Security highlight: In `docker-compose.prod.yml`, `ai-service` is **not** exposed to the public internet—only the Express backend can reach it over the private Docker network (`http://ai-service:8000`) with `X-AI-Service-Key`.

---

## Step 1: Launch an AWS EC2 Instance

1. Open **AWS Console → EC2 → Launch Instance**.
2. Settings:
   - **Name:** `nexora-api`
   - **AMI:** Ubuntu Server 24.04 LTS (64-bit x86)
   - **Instance type:** `t3.small` (recommended; 2 GB RAM handles XGBoost/scikit-learn builds comfortably) or `t3.micro` with a 2 GB swap file.
   - **Key pair:** Create/select an `.pem` SSH key.
   - **Storage:** `20 GB gp3` (recommended for Docker images & ML layers).
3. **Security Group (Inbound Rules):**
   - `SSH` (TCP `22`) — **My IP**
   - `HTTP` (TCP `80`) — `0.0.0.0/0`
   - `HTTPS` (TCP `443`) — `0.0.0.0/0`
   - *(Do NOT open ports `5000` or `8000` publicly.)*
4. *(Recommended)* Allocate an **Elastic IP** and associate it with your EC2 instance so its IP never changes.

---

## Step 2: Install Docker, Git & Nginx on EC2

SSH into your instance:

```bash
ssh -i path/to/your-key.pem ubuntu@<EC2_PUBLIC_IP>
```

Install Docker, Compose plugin, Nginx, and Certbot:

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git nginx certbot python3-certbot-nginx ca-certificates curl

# Install Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu
newgrp docker

# Verify
docker --version
docker compose version
```

*(If using `t3.micro`, add a 2 GB swap file so Docker builds don't run out of memory:)*

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

---

## Step 3: Clone the Repo & Configure Environment Variables

```bash
git clone <YOUR_REPO_URL> nexora
cd nexora
```

Create `ai-service/.env`:

```env
AI_SERVICE_API_KEY=<generate-a-strong-random-hex-key>
ALLOWED_ORIGINS=http://backend:5000
LOG_LEVEL=INFO
```

Create `backend/.env` (use your production Clerk/Neon/Inngest/SMTP keys and the **same** `AI_SERVICE_API_KEY`):

```env
NODE_ENV=production
PORT=5000

CLERK_PUBLISHABLE_KEY=pk_...
CLERK_SECRET_KEY=sk_...
CLERK_WEBHOOK_SECRET=whsec_...

DATABASE_URL=postgresql://...
DIRECT_URL=postgresql://...

INNGEST_EVENT_KEY=...
INNGEST_SIGNING_KEY=...

SENDER_EMAIL=you@example.com
SMTP_USER=...
SMTP_PASS=...

AI_SERVICE_URL=http://ai-service:8000
AI_SERVICE_API_KEY=<same-key-as-ai-service>
GEMINI_API_KEY=<your-gemini-api-key>
GEMINI_MODEL=gemini-2.5-flash
FRONTEND_URL=https://your-frontend-domain.com
```

Generate a random shared secret if needed:

```bash
openssl rand -hex 32
```

---

## Step 4: Build & Start Backend + AI Service

```bash
cd ~/nexora
docker compose -f docker-compose.prod.yml up --build -d
docker compose -f docker-compose.prod.yml ps
```

Check logs & health:

```bash
docker compose -f docker-compose.prod.yml logs -f
curl http://127.0.0.1:5000/
```

Run the AI service test suite inside the container:

```bash
docker compose -f docker-compose.prod.yml exec -e AI_SERVICE_API_KEY= ai-service pytest -v
```

---

## Step 5: Configure Nginx & Free HTTPS (Certbot)

1. Point your domain's DNS **A record** (e.g. `api.yourdomain.com`) to your EC2 **Elastic IP**.
2. Copy the Nginx config:

```bash
sudo cp ~/nexora/deploy/nginx.conf /etc/nginx/sites-available/nexora
sudo nano /etc/nginx/sites-available/nexora   # replace api.yourdomain.com
sudo ln -sf /etc/nginx/sites-available/nexora /etc/nginx/sites-enabled/nexora
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

3. Enable HTTPS with Let's Encrypt:

```bash
sudo certbot --nginx -d api.yourdomain.com
```

Verify: `https://api.yourdomain.com/` should return `Server is live!`.

---

## Step 6: Deploy the Frontend

Set `frontend/.env.production` (or build environment variables):

```env
VITE_CLERK_PUBLISHABLE_KEY=pk_...
VITE_BASEURL=https://api.yourdomain.com
```

### Option A: AWS S3 + CloudFront
1. Build locally:
   ```bash
   cd frontend && npm ci && npm run build
   ```
2. Create an S3 bucket and upload `frontend/dist/`.
3. Create a **CloudFront** distribution pointing to the S3 bucket with **Origin Access Control (OAC)** and Default Root Object `index.html`.
4. Add a **Custom Error Response** in CloudFront (`403` and `404` → `/index.html`, HTTP `200`) so React Router routes like `/ai-insights` work on refresh.

### Option B: Vercel (Fastest)
Import `frontend/` in Vercel, set `VITE_CLERK_PUBLISHABLE_KEY` and `VITE_BASEURL=https://api.yourdomain.com`, and deploy.

---

## Step 7: Post-Deploy Checklist

- Add your frontend production domain to **Clerk → Domains / Allowed Origins**.
- Ensure `FRONTEND_URL` in `backend/.env` matches your deployed frontend URL (for Socket.IO CORS).
- Push any Prisma schema updates to Neon (`cd backend && npx prisma db push`) when deploying schema changes.
- Sync `https://api.yourdomain.com/api/inngest` in the **Inngest** dashboard.
- To deploy future updates on EC2:
  ```bash
  cd ~/nexora
  git pull
  docker compose -f docker-compose.prod.yml up --build -d
  ```
