.PHONY: test test-web test-engine lint build up dev-web dev-engine

test: test-engine test-web

test-engine:
	cd engine && go vet ./... && go test -race ./...

test-web:
	cd web && bun run test && bunx tsc --noEmit

lint:
	cd web && bunx ultracite check

build:
	docker build --target web -t ghcr.io/biohazard786/warppulse-web:dev .
	docker build --target engine -t ghcr.io/biohazard786/warppulse-engine:dev .

up: build
	WARPPULSE_VERSION=dev docker compose up -d

dev-web:
	cd web && bun run dev

dev-engine:
	cd engine && go run ./cmd/warppulse-engine -env-file ../.env
