<h1 align="center">Dimmer</h1>

<p align="center"><b>A vision board that gives you one small step a day, sized to your energy.</b></p>

![A dark board of photos in five columns, with a colored card for each goal: run a 10K, cook at home more, play my first song](docs/board.jpg)

A vision board is nice to look at, but it doesn't tell you what to do today.
Dimmer does. You put up what you want this year. It breaks every goal into small
steps, picks the days, and shows today's.

**Tired? Turn it down.** "Run 3 km" becomes "Walk for 10 minutes", and it counts
just as much.

![Three phone screens: today on medium energy with "Run 3 km, slowly", the same day on low energy with "Walk for 10 minutes", and the week with a row for each goal](docs/today.jpg)

## What it does

| | |
|---|---|
| **One list for today** | One step for each goal planned today, and your own to-dos. At most 3 planned steps a day. |
| **Three energy levels** | Low is the smallest step, Medium the planned one, High a little more. |
| **Room for real life** | Tick what you forgot yesterday, move a step, or take a break. The streak counts weeks, and one quiet week a month is forgiven. |
| **Goals of every kind** | A weekly habit, a project with dated steps, or a number to reach. More than 70 to start from. |
| **"Am I closer?"** | Per week, month, quarter or year: closer, still, or further away, and whether the important goals came first. |
| **A board of your own** | Arrange it, add photos and words, and share it as one picture. |
| **One reminder a day** | With **Done** and **Low energy** on the notification, where the browser can show buttons. |
| **Your calendar** | A private link puts the next four weeks in Google Calendar, Apple Calendar or Outlook. |

It is a web app you can install on a phone, in English and Indonesian.

## Private by design

- **No email, name or password.** A restore link opens your board on another
  phone. Keep it: without the link and the phone, nobody can get the board back.
- **Your data is yours.** Download everything or delete it all in Settings.
- **No AI needed.** The plans are plain code. With an Anthropic API key there is
  also a "Plan it with AI" button. It sends the goal's name, its date and the
  times a week, and only when you press it.

Found a security problem? [SECURITY.md](SECURITY.md) says how to report it in
private.

## Built with

Go and Postgres on the server, React and TypeScript in the browser. One small
program serves the app and the API, and sends the reminders. Every pull request
is tested against a real Postgres, and through the whole app in a real browser.

## Run it yourself

You need [Docker](https://docs.docker.com/get-started/get-docker/) and
[Git](https://git-scm.com/downloads). No account, and nothing to fill in.
Docker Desktop has everything. With Colima on a Mac, also run
`brew install docker-compose docker-buildx`, do what they say under "Caveats",
and start it with `colima start`.

```bash
git clone https://github.com/tanialapalelo/dimmer.git
cd dimmer
docker compose up
```

The first time takes a few minutes. When you see `"msg":"listening"`, open
<http://localhost:8137> on the same computer. Ctrl+C stops Dimmer. With
`docker compose up -d` it keeps running when you close the window, and starts
again together with Docker.

**This is for one computer.** Your phone can't open it: reminders on a phone and
installing the app need an address with https, so a [server](#on-a-server).
Reminders on this computer arrive while Dimmer and your browser are running, and
they pass through the company behind your browser. Everything else stays here.

**Update** (your board stays; make a backup first):

```bash
git pull
docker compose up -d --build
```

<details>
<summary>Backups, moving back to one, and removing Dimmer</summary>

**Back up** everything, photos and notification keys included, into one file
while Dimmer runs. Keep the file private: it holds all you wrote.

```bash
docker compose exec db pg_dump -U dimmer -Fc -f /tmp/dimmer.dump dimmer
docker compose cp db:/tmp/dimmer.dump dimmer.dump
```

**Put a backup back.** This replaces the board you have now:

```bash
docker compose up -d
docker compose stop app
docker compose cp dimmer.dump db:/tmp/dimmer.dump
docker compose exec db dropdb -U dimmer dimmer
docker compose exec db createdb -U dimmer dimmer
docker compose exec db pg_restore -U dimmer -d dimmer /tmp/dimmer.dump
docker compose up -d
```

`docker compose down` removes Dimmer and keeps your board. Adding `-v` deletes
the board too, for good. If something else already uses port 8137, start it with
another one: `APP_PORT=8200 docker compose up`.

</details>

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
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Optional, both or neither. Sign the notifications. Without them Dimmer makes a pair the first time and keeps it in the database. `server -vapid` prints a pair |
| `SITE_URL` | Public address, starting with `https://`, or `http://localhost:…` on your own computer |
| `MAX_PEOPLE` | Default `500`. At `0` nobody new gets in |
| `CONTACT` | Optional. A public `https://` or `mailto:` link for questions, shown under Privacy |
| `UMAMI_WEBSITE_ID` | Optional. Counts visits in your own Umami, see [deploy/README.md](deploy/README.md#counting-visits) |
| `ANTHROPIC_API_KEY` | Optional. Turns on AI plans |
| `TRUST_PROXY` | `true` only when a reverse proxy is the only way in |
| `PORT` | Default `8080` |

## On a server

[deploy/README.md](deploy/README.md) has the steps, with an nginx example,
backups and a check that a backup can be restored. The limits for new boards
and wrong links count per address, so the app has to see the visitor's real address:
set `TRUST_PROXY=true` only when nginx is the only way in and replaces
`X-Forwarded-For`, as in that example.

## Limits

| What | Limit |
|---|---|
| People | 500, or `MAX_PEOPLE` |
| Goals, open to-dos | 20 and 100 per person; 200 new to-dos a day |
| Photos | 1 MB each, 30 of your own on the board, 12 MB together with those of goals, 40 uploads an hour; 2 GB for everyone |
| Changes | 120 a minute per person |
| AI plans | 5 a day per person, 60 a day for everyone |
| Getting in | 20 new boards per address an hour and 60 a day, 10 wrong restore links in 15 minutes |

## License

[MIT](LICENSE). The photos in `web/src/photos` come from Unsplash, under the
Unsplash License.
