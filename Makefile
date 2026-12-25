COMPOSE := $(shell docker compose version >/dev/null 2>&1 && echo docker compose || echo docker-compose)

# Run `make check` before every commit: it is what CI runs.
.PHONY: check vuln go-check web-check web db test lint try e2e down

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
	$(COMPOSE) up -d --wait db

# The whole app on http://localhost:8137, with an invite code to join.
try: db
	./scripts/try.sh

# The full journey in a real browser, against the app started by `make try`.
e2e:
	cd web && pnpm e2e

down:
	$(COMPOSE) down
