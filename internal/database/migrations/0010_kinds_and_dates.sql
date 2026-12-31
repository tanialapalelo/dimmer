-- What kind of goal it is: something for every week, something with steps to
-- finish, or a number to reach. days are the days someone chose themselves,
-- 1 = Monday; empty lets Dimmer choose per_week of them.
ALTER TABLE goals
	ADD COLUMN kind text CHECK (kind IN ('habit', 'project', 'number')),
	ADD COLUMN days smallint[] CHECK (cardinality(days) BETWEEN 1 AND 7 AND days <@ '{1,2,3,4,5,6,7}'::smallint[]);

-- One flat list of steps. A part with smaller steps becomes a heading above
-- them, and a part without any becomes a step.
ALTER TABLE pieces
	ADD COLUMN heading boolean NOT NULL DEFAULT false,
	ADD COLUMN due     date,                           -- empty: no date, or not chosen yet
	ADD COLUMN due_own boolean NOT NULL DEFAULT false; -- the person chose it, also when that is "no date"
UPDATE pieces p SET heading = true, done_on = NULL WHERE EXISTS (SELECT 1 FROM pieces c WHERE c.parent_id = p.id);
UPDATE pieces p SET position = flat.n, parent_id = NULL
FROM (SELECT p.id, row_number() OVER (PARTITION BY p.goal_id
		ORDER BY COALESCE(b.position, p.position), COALESCE(b.id, p.id), p.parent_id IS NOT NULL, p.position, p.id) AS n
	FROM pieces p LEFT JOIN pieces b ON b.id = p.parent_id) flat
WHERE flat.id = p.id;

-- A goal whose steps are all done went on with its weekly step, so it is one for every week.
UPDATE goals g SET kind = CASE
	WHEN target_value IS NOT NULL THEN 'number'
	WHEN EXISTS (SELECT 1 FROM pieces p WHERE p.goal_id = g.id AND NOT p.heading AND p.done_on IS NULL) THEN 'project'
	ELSE 'habit' END;
ALTER TABLE goals ALTER COLUMN kind SET NOT NULL;

-- Where a step went that was put off. Empty lets Dimmer find another day.
ALTER TABLE skips ADD COLUMN moved_to date CHECK (moved_to <> local_date);

-- What was added to a goal with a number. The phone makes the ID, so sending
-- one again after a lost answer doesn't count it twice.
CREATE TABLE amounts (
	id         uuid PRIMARY KEY,
	goal_id    uuid NOT NULL REFERENCES goals ON DELETE CASCADE,
	local_date date NOT NULL,
	amount     double precision NOT NULL CHECK (amount > 0),
	added_at   timestamptz NOT NULL
);
CREATE INDEX amounts_goal ON amounts (goal_id, added_at DESC);
