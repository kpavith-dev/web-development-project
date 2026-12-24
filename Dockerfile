# Build stage (Node 22 LTS; mongoose 9, nodemailer 11, and Vite 8 require Node 20.19+)
FROM node:22-alpine AS builder

WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev

WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci

# Build client
COPY client/ .
ARG VITE_API_URL=/api
ARG VITE_SOCKET_URL=
ENV VITE_API_URL=$VITE_API_URL \
    VITE_SOCKET_URL=$VITE_SOCKET_URL
RUN npm run build

# Runtime stage
FROM node:22-alpine

RUN apk add --no-cache tzdata
ENV NODE_ENV=production \
    TZ=Asia/Colombo

WORKDIR /app

# Copy server
COPY server/ ./server/
COPY --from=builder /app/server/node_modules ./server/node_modules

# Copy built client
COPY --from=builder /app/client/dist ./client/dist

# Health check. It must exit as soon as the answer arrives: an unread keep-alive response kept
# the old check running past its timeout, so the container always reported unhealthy. The start
# period covers the server waiting up to 30 s for MongoDB to have a writable primary.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
CMD node -e "require('http').get('http://127.0.0.1:5000/api/health', (res) => { res.resume(); process.exit(res.statusCode === 200 ? 0 : 1); }).on('error', () => process.exit(1)).setTimeout(4000, () => process.exit(1))"

EXPOSE 5000

WORKDIR /app/server

CMD ["node", "server.js"]
