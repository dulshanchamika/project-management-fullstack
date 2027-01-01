FROM node:22-alpine

ENV NODE_ENV=production

WORKDIR /app

# Install dependencies first for Docker layer caching
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy Prisma schema and generate client
COPY prisma ./prisma
RUN npx prisma generate

# Copy application source
COPY . .

EXPOSE 5000

CMD ["node", "server.js"]
