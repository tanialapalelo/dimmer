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
   | `INVITE_CODE` | from `openssl rand -hex 16` |
   | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | from step 1 |
   | `SITE_URL` | the public address |
   | `ANTHROPIC_API_KEY` | optional; set a monthly limit at the provider too |
   | `APP_PORT` | optional, 8137 when left out |

3. Start it, from the root of the repo:

   ```bash
   docker compose --env-file SETTINGS_FILE -f deploy/compose.yml up -d --build
   ```

4. Adapt `nginx.conf.example`, run `nginx -t` and reload nginx.
5. Open the site, join with the invite code, turn on reminders and send a test
   notification from Settings.

## Backups

`backup.sh` saves the whole database, photos included, and keeps 14 days. Run it
every night, and set `BACKUP_REMOTE` so a copy leaves the server:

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

## Inviting people

Everyone with the invite code can join, up to 50 people. To close the door,
change `INVITE_CODE` and start again; those who joined stay.
