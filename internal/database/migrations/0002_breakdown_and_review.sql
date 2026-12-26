-- One reminder time for everything; Dimmer picks the days itself.
ALTER TABLE users
	ADD COLUMN remind_at   text NOT NULL DEFAULT '19:30', -- in the user's time zone
	ADD COLUMN board_lines text[] NOT NULL DEFAULT ARRAY['I keep promises to myself.', 'I have time for what matters.', 'Small steps count.'];
UPDATE users u SET remind_at = g.remind_at
	FROM (SELECT DISTINCT ON (user_id) user_id, remind_at FROM goals ORDER BY user_id, position, created_at) g
	WHERE g.user_id = u.id;

ALTER TABLE goals
	ADD COLUMN line         text NOT NULL DEFAULT '', -- the sentence on the vision board
	ADD COLUMN per_week     smallint CHECK (per_week BETWEEN 1 AND 7),
	ADD COLUMN deadline     date,
	ADD COLUMN start_value  double precision,
	ADD COLUMN target_value double precision,
	ADD COLUMN unit         text NOT NULL DEFAULT '';
UPDATE goals SET per_week = greatest(1, least(7, cardinality(days)));
ALTER TABLE goals
	ALTER COLUMN per_week SET NOT NULL,
	DROP COLUMN days,
	DROP COLUMN remind_at;

-- A goal broken down: big pieces, each with smaller ones under it.
CREATE TABLE pieces (
	id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	goal_id   uuid NOT NULL REFERENCES goals ON DELETE CASCADE,
	parent_id uuid REFERENCES pieces ON DELETE CASCADE,
	title     text NOT NULL,
	position  integer NOT NULL,
	done_on   date
);
CREATE INDEX pieces_goal ON pieces (goal_id, position);
CREATE INDEX pieces_parent ON pieces (parent_id);

-- "Not today": the plan moves the step to another day.
CREATE TABLE skips (
	goal_id    uuid NOT NULL REFERENCES goals ON DELETE CASCADE,
	local_date date NOT NULL,
	PRIMARY KEY (goal_id, local_date)
);

-- Where a goal stands: a number, or how it feels when there is none.
CREATE TABLE checkins (
	goal_id    uuid NOT NULL REFERENCES goals ON DELETE CASCADE,
	local_date date NOT NULL,
	value      double precision,
	feeling    smallint CHECK (feeling BETWEEN -1 AND 1),
	PRIMARY KEY (goal_id, local_date),
	CHECK ((value IS NULL) <> (feeling IS NULL))
);

ALTER TABLE done_steps ADD COLUMN piece_id uuid REFERENCES pieces ON DELETE SET NULL;
ALTER TABLE reminders ADD COLUMN piece_id uuid REFERENCES pieces ON DELETE SET NULL;
CREATE INDEX done_steps_piece ON done_steps (piece_id);
CREATE INDEX reminders_piece ON reminders (piece_id);
ALTER TABLE reminders DROP CONSTRAINT reminders_answer_check;
ALTER TABLE reminders ADD CONSTRAINT reminders_answer_check CHECK (answer IN ('done', 'low', 'later'));
