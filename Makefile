.PHONY: dev build start stop restart logs ps infra infra-stop migrate migrate-info health ready test test-watch typecheck lint

# ── Dev ──────────────────────────────────────────────────────────────────────

dev:
	bun --hot src/index.ts

# ── Docker ───────────────────────────────────────────────────────────────────

build:
	docker compose build

start:
	docker compose up -d

stop:
	docker compose down

restart:
	docker compose down && docker compose up -d

logs:
	docker compose logs -f api

ps:
	docker compose ps

# ── Infra only (sem api) ──────────────────────────────────────────────────────

infra:
	docker compose up -d postgres redis flyway mailhog otel-collector tempo loki prometheus grafana

infra-stop:
	docker compose stop postgres redis mailhog otel-collector tempo loki prometheus grafana

# ── Migrations ───────────────────────────────────────────────────────────────

# Flyway applies ./migrations (V<n>__description.sql). New migration = new file with the next version.
migrate:
	docker compose run --rm flyway migrate

migrate-info:
	docker compose run --rm flyway info

# ── Health ────────────────────────────────────────────────────────────────────

health:
	curl -s http://localhost:3333/health | bun --print "JSON.stringify(JSON.parse(await Bun.stdin.text()), null, 2)"

ready:
	curl -s http://localhost:3333/ready | bun --print "JSON.stringify(JSON.parse(await Bun.stdin.text()), null, 2)"

# ── Tests ─────────────────────────────────────────────────────────────────────

test:
	bun test

test-watch:
	bun test --watch

typecheck:
	bunx tsc --noEmit

lint:
	bunx biome check src test
