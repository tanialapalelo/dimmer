-- Someone who picks a later time today gets a reminder then, also when today's
-- was sent already. The earlier one steps aside but stays, so its buttons work.
ALTER TABLE reminders ADD COLUMN replaced boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX reminders_current ON reminders (user_id, local_date) WHERE follows IS NULL AND NOT replaced;
DROP INDEX reminders_first;
