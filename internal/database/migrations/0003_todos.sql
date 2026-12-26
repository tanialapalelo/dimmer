-- Small things to do that a person adds, with or without a goal.
CREATE TABLE todos (
	id         uuid PRIMARY KEY,
	user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
	goal_id    uuid REFERENCES goals ON DELETE SET NULL,
	title      text NOT NULL,
	created_at timestamptz NOT NULL,
	done_on    date
);
CREATE INDEX todos_user ON todos (user_id, created_at);
CREATE INDEX todos_goal ON todos (goal_id);

-- What a goal is about, when AI planned it. It picks the photos.
ALTER TABLE goals ADD COLUMN topic text NOT NULL DEFAULT '';
