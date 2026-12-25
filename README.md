# Dimmer

A vision board that sends you one small step a day, sized to your energy.

Add your goals, write a low, medium and full-energy step for each, and choose
the days. Once a day Dimmer sends one step from your first three goals. Tap
**Done**, or **Low energy** to get the smaller one. A goal's photo is grey until
today's step is done, and every finished step fills its day in your photo
calendar. The low step counts as much as the full one.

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

## Behind nginx and Cloudflare

Invite codes are protected by a limit per address, so the app has to see the
visitor's real address. Accept connections only from Cloudflare, and set:

```nginx
# One set_real_ip_from line for each range on https://www.cloudflare.com/ips/
set_real_ip_from 173.245.48.0/20;
real_ip_header CF-Connecting-IP;

client_max_body_size 3m;   # photos are up to 2 MB
add_header Strict-Transport-Security "max-age=31536000" always;

location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;   # replaces whatever the visitor sent
}
```

Then set `TRUST_PROXY=true`, and make the invite code with `openssl rand -hex 16`.
