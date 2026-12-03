# Pinned by digest: a re-pushed tag cannot change what is built.
FROM oven/bun:1.3.10@sha256:b86c67b531d87b4db11470d9b2bd0c519b1976eee6fcd71634e73abfa6230d2e AS deps

WORKDIR /app

COPY package.json bun.lock ./

RUN bun install --frozen-lockfile --production

# Runs the TypeScript sources with Bun instead of `bun build --compile`: pino transports
# (pino-pretty, pino-opentelemetry-transport) run in worker threads that load packages from
# node_modules at runtime, which does not work from inside a compiled single-file binary.
FROM oven/bun:1.3.10-slim@sha256:5d5863f35ad9b3acceee8dc134fb2b89f07831129eaeec81af2b19a23dabe3e0 AS runtime

WORKDIR /app

ENV NODE_ENV=production

COPY --from=deps /app/node_modules node_modules
COPY package.json tsconfig.json ./
COPY src ./src

USER bun

EXPOSE 3333

CMD ["bun", "src/index.ts"]
