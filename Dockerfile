# One image that serves the API, the websockets and the built React app on a single port.
# Build:  docker build -t live-collab-board .
# Run with a database: see docker-compose.yml

FROM node:22-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY client/package.json client/package-lock.json client/
RUN cd client && npm ci

COPY server/package.json server/package-lock.json server/
COPY server/prisma server/prisma
RUN cd server && npm ci

COPY client client
COPY server server
RUN cd client && npm run build
RUN cd server && npx prisma generate && npm run build

FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=4000 \
    CLIENT_DIST=/app/client/dist
WORKDIR /app/server
COPY --from=build /app/server ./
COPY --from=build /app/client/dist /app/client/dist
EXPOSE 4000
# Apply any new migrations (and reload demo data if SEED_DEMO_ON_START=true), then start.
CMD ["sh", "scripts/start.sh"]
