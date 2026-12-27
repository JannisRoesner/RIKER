FROM node:24.24.0-slim AS build
WORKDIR /app

RUN apt-get update && apt-get install -y python3 make g++ && rm -rf /var/lib/apt/lists/*

# Copy entire server and client directories so build can access source files
COPY server/ ./server/
COPY client/ ./client/

# Install server deps.
# Build sqlite3 from source so its native binding links against this image's
# glibc. The published prebuilt binaries require GLIBC_2.38, which the
# Debian Bookworm runtime (glibc 2.36) does not provide.
WORKDIR /app/server
RUN npm ci --omit=dev --build-from-source=sqlite3

# Install and build client
WORKDIR /app/client
RUN npm ci
RUN npm run build

FROM node:24.24.0-slim
WORKDIR /app

# Copy server
COPY --from=build /app/server /app/server
# Copy built client into server/public
RUN rm -rf /app/server/public
COPY --from=build /app/client/dist /app/server/public
COPY docker-entrypoint.sh /usr/local/bin/riker-entrypoint
RUN chmod 755 /usr/local/bin/riker-entrypoint

WORKDIR /app/server
ENV NODE_ENV=production
EXPOSE 3000

RUN mkdir -p /app/data /app/prints

# Startet als root, übernimmt bestehende Volumes und läuft dann als "node"
ENTRYPOINT ["riker-entrypoint"]
CMD ["node", "index.js"]
