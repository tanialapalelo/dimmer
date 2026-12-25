# Dimmer

A vision board that sends you one small step a day, sized to your energy.

Pick up to three goals, write a low, medium and full-energy step for each, and
choose the days. Once a day Dimmer sends one step. Tap **Done**, or **Low
energy** to get the smaller one. Every finished step adds color to the goal's
photo, and the low step counts as much as the full one.

## Development

Needs Go 1.27, Node 24, pnpm and Docker.

```bash
git config core.hooksPath .githooks
make try     # the whole app on http://localhost:8137
make e2e     # the full journey in a browser, against `make try`
make db      # Postgres on localhost:5446
make check   # lint, vet and every test
make vuln    # known vulnerabilities in Go and web packages
```

## Settings

All settings come from the environment.

| Name | What it is |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `INVITE_CODE` | Lets a new person in; at least 12 characters |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Sign the notifications; `server -vapid` makes a pair |
| `SITE_URL` | Public address, starting with `https://` |
| `TRUST_PROXY` | `true` only when a reverse proxy is the only way in |
| `PORT` | Default `8080` |
