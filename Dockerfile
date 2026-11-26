FROM oven/bun:1.3.10 AS deps

WORKDIR /app

COPY package.json bun.lock ./

RUN bun install --frozen-lockfile --production

# Runs the TypeScript sources with Bun instead of `bun build --compile`: pino transports
# (pino-pretty, pino-opentelemetry-transport) run in worker threads that load packages from
# node_modules at runtime, which does not work from inside a compiled single-file binary.
FROM oven/bun:1.3.10-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production

COPY --from=deps /app/node_modules node_modules
COPY package.json tsconfig.json ./
COPY src ./src

USER bun

EXPOSE 3333

CMD ["bun", "src/index.ts"]
