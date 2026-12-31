-- A sentence about a day with a goal. It stands apart from the step, so taking
-- back a tick never throws away what someone wrote.
CREATE TABLE notes (
	goal_id    uuid NOT NULL REFERENCES goals ON DELETE CASCADE,
	local_date date NOT NULL,
	note       text NOT NULL,
	PRIMARY KEY (goal_id, local_date)
);

-- The secret in the address a calendar app reads. Empty until someone asks for it.
ALTER TABLE users ADD COLUMN calendar_hash bytea UNIQUE;
