-- A board that nothing was ever put on is removed after a day, so it can't take
-- someone's place. Boards from before this count as started.
ALTER TABLE users ADD COLUMN started boolean NOT NULL DEFAULT true;
