# Bun builds and runs the app; bun:sqlite is built in, so there is no native addon to compile.
FROM oven/bun:1-slim AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM oven/bun:1-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    WARPPULSE_DB_PATH=/data/warppulse.db \
    MIGRATIONS_DIR=/app/drizzle
COPY --from=build /app/.output ./.output
COPY --from=build /app/drizzle ./drizzle
# Owned by uid 1000 so a fresh named volume is writable by both containers (engine runs as 1000 too).
RUN mkdir /data && chown bun:bun /data
USER bun
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s CMD ["bun", "-e", "fetch('http://127.0.0.1:3000/api/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["bun", ".output/server/index.mjs"]
