-- Every goal gets days now, not only the first three. 0 is a goal that rests:
-- it stays on the board without days.
ALTER TABLE goals DROP CONSTRAINT goals_per_week_check;
ALTER TABLE goals ADD CONSTRAINT goals_per_week_check CHECK (per_week BETWEEN 0 AND 7);

-- How someone arranged the board, in order. Empty means Dimmer arranges it.
ALTER TABLE users ADD COLUMN board_pins jsonb;

-- Photos on the board that belong to no goal. The phone makes the ID, so
-- sending a photo again after a lost answer doesn't add it twice.
CREATE TABLE board_photos (
	user_id  uuid NOT NULL REFERENCES users ON DELETE CASCADE,
	id       uuid NOT NULL,
	photo    bytea NOT NULL,
	added_at timestamptz NOT NULL,
	PRIMARY KEY (user_id, id)
);
