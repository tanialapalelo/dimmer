# Run `make check` before every commit: it is what CI runs.
.PHONY: check vuln go-check web-check web db test lint run up down

check: go-check web-check

# Known vulnerabilities in Go code and web packages.
vuln:
	go run golang.org/x/vuln/cmd/govulncheck@v1.11.0 ./...
	cd web && pnpm audit --audit-level=moderate

go-check: lint test
	go vet ./...

lint:
	golangci-lint run ./...

test:
	go test -race ./...

web-check:
	cd web && pnpm install --frozen-lockfile && pnpm typecheck && pnpm lint && pnpm test

web:
	cd web && pnpm install --frozen-lockfile && pnpm build

db:
	docker compose up -d --wait db

run: web db
	DATABASE_URL=postgres://dimmer:dimmer-dev@localhost:5446/dimmer?sslmode=disable go run ./cmd/server

up:
	docker compose up -d --build --wait

down:
	docker compose down
