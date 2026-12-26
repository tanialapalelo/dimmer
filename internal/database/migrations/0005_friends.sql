-- The language of the notifications.
ALTER TABLE users ADD COLUMN language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'id'));

-- Every AI plan that was asked for. It is written down, so a restart doesn't
-- give a new budget, and it outlives the account for the same reason.
CREATE TABLE plans (
	id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	user_id  uuid REFERENCES users ON DELETE SET NULL,
	asked_at timestamptz NOT NULL
);
CREATE INDEX plans_asked ON plans (asked_at);
CREATE INDEX plans_user ON plans (user_id);
