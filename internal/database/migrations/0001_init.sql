CREATE TABLE users (
	id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	restore_hash bytea NOT NULL UNIQUE,
	timezone     text NOT NULL,
	created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
	token_hash bytea PRIMARY KEY,
	user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
	expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE goals (
	id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	user_id          uuid NOT NULL REFERENCES users ON DELETE CASCADE,
	title            text NOT NULL,
	why              text NOT NULL,
	step_low         text NOT NULL,
	step_medium      text NOT NULL,
	step_full        text NOT NULL,
	days             smallint[] NOT NULL, -- 1 = Monday ... 7 = Sunday
	remind_at        text NOT NULL,       -- "19:30", in the user's time zone
	position         integer NOT NULL,
	photo            bytea,
	photo_updated_at timestamptz,
	created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX goals_user ON goals (user_id, position);

CREATE TABLE done_steps (
	goal_id    uuid NOT NULL REFERENCES goals ON DELETE CASCADE,
	local_date date NOT NULL,
	level      text NOT NULL CHECK (level IN ('low', 'medium', 'full')),
	PRIMARY KEY (goal_id, local_date)
);

CREATE TABLE reminders (
	id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
	-- Kept when the goal is deleted, so deleting one never sends a second reminder that day.
	goal_id    uuid REFERENCES goals ON DELETE SET NULL,
	local_date date NOT NULL,
	level      text NOT NULL CHECK (level IN ('low', 'medium', 'full')),
	sent_at    timestamptz NOT NULL,          -- the latest attempt
	attempts     integer NOT NULL DEFAULT 1,
	leased_until timestamptz NOT NULL,        -- no other attempt may start before this
	delivered_at timestamptz,                 -- set once a push service accepts it
	answer     text CHECK (answer IN ('done', 'low')),
	UNIQUE (user_id, local_date)
);
CREATE INDEX reminders_goal ON reminders (goal_id, local_date DESC);

CREATE TABLE push_subscriptions (
	endpoint text PRIMARY KEY,
	user_id  uuid NOT NULL REFERENCES users ON DELETE CASCADE,
	-- The phone that asked for reminders: signing it out ends them too.
	session_hash bytea REFERENCES sessions ON DELETE CASCADE,
	p256dh   text NOT NULL,
	auth     text NOT NULL,
	saved_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX push_subscriptions_user ON push_subscriptions (user_id);
CREATE INDEX push_subscriptions_session ON push_subscriptions (session_hash);
