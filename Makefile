.PHONY: test test-web test-engine lint build up dev-web dev-engine

test: test-engine test-web

test-engine:
	cd engine && go vet ./... && go test -race ./...

test-web:
	cd web && bun run test && bunx tsc --noEmit

lint:
	cd web && bunx ultracite check

build:
	docker compose build

up:
	docker compose up -d --build

dev-web:
	cd web && bun run dev

dev-engine:
	cd engine && go run ./cmd/warppulse-engine -env-file ../.env
