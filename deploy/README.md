# Running Dimmer on a server

Needs Docker with Compose, nginx and a domain with HTTPS. Notifications and
installing only work over HTTPS.

1. Build once with `docker build -t dimmer:live .`, and make the notification
   keys with `docker run --rm dimmer:live -vapid`. Keep those keys: with new
   ones every phone has to turn reminders on again.
2. Put these settings in a file outside the repo that only root can read. The
   [main README](../README.md#settings) explains them.

   | Name | Value |
   |---|---|
   | `POSTGRES_PASSWORD` | from `openssl rand -hex 24` |
   | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | from step 1 |
   | `SITE_URL` | the public address |
   | `ANTHROPIC_API_KEY` | optional; set a monthly limit at the provider too |
   | `CONTACT` | where people can ask about their data: `https://…` or `mailto:…`. It is public, on the privacy page |
   | `UMAMI_WEBSITE_ID` | optional, counts visits in your own Umami, see below |
   | `MAX_PEOPLE` | optional, 500 when left out |
   | `APP_PORT` | optional, 8137 when left out |

3. Start it, from the root of the repo:

   ```bash
   docker compose --env-file SETTINGS_FILE -f deploy/compose.yml up -d --build
   ```

4. Adapt `nginx.conf.example`, run `nginx -t` and reload nginx.
5. Open the site on a phone, start a board, turn on reminders and send a test
   notification from Settings. Do this before telling anyone about it.
6. Do the restore check below after the first night.

## Counting visits

Optional, with an [Umami](https://umami.is) of your own. The page sends its
counts to `/count` on its own address and nginx passes them on, so no script of
Umami is loaded. What can be counted is written out in `web/src/lib/count.ts`,
and the privacy page says so as soon as it is on.

1. Add a website in Umami, put its id in `UMAMI_WEBSITE_ID` and run step 3.
2. In nginx, take the two parts about `/count` from `nginx.conf.example`, with
   the local port of Umami.

## Backups

`backup.sh` saves the whole database, photos included, and keeps 14 days. It
stops when the disk has too little room. Run it every night, and set
`BACKUP_REMOTE` so a copy leaves the server. A backup holds everything people
wrote, so make that an [encrypted](https://rclone.org/crypt/) remote of rclone:

```cron
0 2 * * * root BACKUP_REMOTE=remote:dimmer /path/to/dimmer/deploy/backup.sh
```

`restore-check.sh FILE` restores a backup into a separate database, counts what
is in it and removes it again. Do this after the first night, and now and then
later.

To really go back to a backup, put it into an empty database. Save the current
state first, in case the backup is older than you thought:

```bash
deploy/backup.sh
docker stop dimmer-live-app-1
docker exec dimmer-live-db-1 dropdb -U dimmer dimmer
docker exec dimmer-live-db-1 createdb -U dimmer dimmer
docker exec -i dimmer-live-db-1 pg_restore -U dimmer -d dimmer --exit-on-error < FILE
docker start dimmer-live-app-1
```

## Updating

Back up, `git pull`, then run the command of step 3 again. The database is
brought up to date when the server starts.

## Who can join

Everyone who finds the site can start a board, until there are `MAX_PEOPLE`.
A board that nothing was ever put on is removed after a day. From one address
20 new boards an hour and 60 a day are accepted, and 150 a day from one IPv6
site (/48). That slows a script down; someone with many addresses can still
fill the places, so look at the number below now and then.

- **No more new people:** set `MAX_PEOPLE=0` and run step 3 again. Those who
  have a board keep it.
- **More room:** raise it, but look at the disk first. One person can fill at
  most 12 MB with photos and everyone together 2 GB. Every backup holds all of
  them, so 14 backups need at most about 28 GB.

See how many people there are and what they take:

```bash
docker exec dimmer-live-db-1 psql -U dimmer -c "SELECT count(*) AS boards, count(*) FILTER (WHERE started) AS used, pg_size_pretty(pg_database_size('dimmer')) AS size FROM users"
```
