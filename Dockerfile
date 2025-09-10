FROM node:20-alpine

ENV NODE_ENV=production
WORKDIR /app

# Install dependencies using lockfile if present for reproducible builds
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

# Copy application source
COPY . .

# Run as non-root user provided by the Node image
USER node

EXPOSE 3000
CMD ["node", "server.js"]
