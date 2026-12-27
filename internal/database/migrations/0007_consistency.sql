-- The day someone said a goal is reached. It stays on the board, without days.
ALTER TABLE goals ADD COLUMN reached_on date;

-- Days off: nothing is planned, nobody is reminded, and the streak waits.
CREATE TABLE breaks (
	user_id   uuid NOT NULL REFERENCES users ON DELETE CASCADE,
	first_day date NOT NULL,
	last_day  date NOT NULL CHECK (last_day >= first_day),
	PRIMARY KEY (user_id, first_day)
);

-- After Done, a reminder goes on with the next goal of that day. Still only the
-- first one of a day is sent; each later one follows exactly one other.
ALTER TABLE reminders ADD COLUMN follows uuid UNIQUE REFERENCES reminders ON DELETE CASCADE;
ALTER TABLE reminders DROP CONSTRAINT reminders_user_id_local_date_key;
CREATE UNIQUE INDEX reminders_first ON reminders (user_id, local_date) WHERE follows IS NULL;
