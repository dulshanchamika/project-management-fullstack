FROM node:22-alpine

ENV NODE_ENV=production

WORKDIR /app

# Install dependencies first for Docker layer caching (skip postinstall until prisma schema is copied)
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

# Copy Prisma schema, generate client using locked prisma CLI, then drop devDependencies
COPY prisma ./prisma
RUN npx prisma generate && npm prune --omit=dev

# Copy application source
COPY . .

EXPOSE 5000

CMD ["node", "server.js"]
