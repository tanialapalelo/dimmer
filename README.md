# Dimmer

A vision board that sends you one small step a day, sized to your energy.

- **Today**: a list to tick off. It holds one step for each goal planned today
  and the to-dos you add yourself. Your energy decides its size: Low is the
  smallest step, Medium the planned one, High adds a little more.
- **This week**: under the list, a row for each goal and a column for each day.
  Today and yesterday can be tapped, for a step you forgot to tick.
- **Streak**: counted in weeks. Half of a week's plan keeps it, low steps
  included, and one quiet week a month is forgiven. During a break the streak waits. A whole year of
  steps, day by day, stands under "Am I closer?".
- **Timer and notes**: a timer of 5, 15 or 25 minutes for a step that is hard to
  start, and a short note about how it went. "Am I closer?" shows the notes
  again.
- **Your own calendar**: a private link shows the planned steps of the next four
  weeks in Google Calendar, Apple Calendar or Outlook.
- **Goals**: there are three kinds. Something you do every week, on days that
  Dimmer picks or that you choose. Something you finish step by step, where
  every step has a date: Dimmer spreads them until the deadline, a date you
  change yourself stays, and the others move along. Or a number to reach, where
  you type what you added and Dimmer splits the rest into quarters, months and
  weeks. A step can always move to tomorrow, the weekend or another day.
  "Am I closer?" shows per week, month, quarter or year whether each goal came
  closer, stood still or moved away, and whether the important ones came first.
  A goal you reached stays on your board and asks for nothing more.
- **Board**: pictures, sentences and progress in columns to scroll through,
  arranged anew every day or when you mix it up. Or arrange it yourself: trade
  places, change sizes, take things off, add your own photos and sentences, and
  put words on any photo. Then it stays as you leave it. Tap a picture to open its goal. Dimmer picks photos
  that fit; your own are toned to match. Share the board as one picture:
  all of it, or the top of it for a phone, a post, a square or a laptop. Both
  have the same arrangement, and a goal can be hidden from the picture only.

A new board starts with more than 70 goals to choose from, in ten groups and in
English and Indonesian. After one or two quick questions, such as how often you
do it now or how much can go in each month, you see your plan: the days, dates,
amounts and steps. You can type over every line or ask for another suggestion.
After the first week Dimmer asks once whether it is too much, just right or too
little. All of this is plain code, without AI. You can also write a goal of your
own. With an Anthropic
API key, "Plan it with AI" breaks it into steps that you check before saving.
It sends the goal's name, its date and the times a week to Claude, only when
you press the button. Without a key, Dimmer suggests steps from the words in
the name.

You choose one time for the reminder. Dimmer picks the days that you leave open,
with at most 3 steps on a day and at least one day a week for every goal. It
sends one notification a day, with **Done** and **Low energy** on it. The most
important goal comes first, and after Done the next one of that day takes its
place. The low step counts as much as the full one. A goal can also rest: it stays on the board without days. Dimmer is a web
app you can install, and the board opens without a connection. On Sunday it also
invites you to look back on your week.

The app speaks English and Indonesian. Every text is written in English in the
code; `web/src/lib/indonesian.ts` has the translations, and TypeScript refuses a
text without one.

The front page explains Dimmer to people without a board. The server fills in
its title, description and share picture, and serves `robots.txt` and
`sitemap.xml` from `SITE_URL`. Everything private stays out of search engines.

There are no names, emails or passwords: a restore link opens a board on another
phone. In Settings people can download everything they saved, sign out, or
delete their account.

The photos in `web/src/photos` come from Unsplash, under the Unsplash License.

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
