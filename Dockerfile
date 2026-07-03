# Rapport — MCP networking copilot over streamable HTTP (/mcp) + health check.
FROM node:22

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

ENV PORT=4600
ENV NODE_ENV=production
# The relationship DB. Mount a persistent volume at /data (e.g. a Railway
# Volume) — without one, your memory is wiped on every redeploy.
ENV RAPPORT_DB=/data/rapport.db

EXPOSE 4600
CMD ["node", "src/server.js"]
