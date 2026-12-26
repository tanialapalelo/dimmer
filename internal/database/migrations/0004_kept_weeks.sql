-- Weeks in which at least half of the plan was done. They are written down
-- because the plan changes later, and that must not break an old streak.
CREATE TABLE kept_weeks (
	user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
	monday  date NOT NULL,
	PRIMARY KEY (user_id, monday)
);
INSERT INTO kept_weeks (user_id, monday)
SELECT done.user_id, done.monday
FROM (SELECT g.user_id, date_trunc('week', d.local_date)::date AS monday, count(*) AS steps
	FROM done_steps d JOIN goals g ON g.id = d.goal_id GROUP BY 1, 2) done
CROSS JOIN LATERAL (SELECT ceil(sum(greatest(1, round(t.per_week * least(7, done.monday + 7 - t.started) / 7.0))) / 2) AS steps
	FROM (SELECT g.per_week, (g.created_at AT TIME ZONE u.timezone)::date AS started FROM goals g JOIN users u ON u.id = g.user_id
		WHERE g.user_id = done.user_id ORDER BY g.position, g.created_at LIMIT 3) t
	WHERE t.started < done.monday + 7) needed
WHERE done.steps >= needed.steps;
