package goals

import (
	"context"
	"time"
)

const (
	// MaxNote is how many characters fit in one note.
	MaxNote = 240
	// maxNotes is how many a review shows; a whole year can have more.
	maxNotes = 100
)

// Note is what someone wrote about one day with a goal.
type Note struct {
	GoalID string `json:"goalId"`
	Date   string `json:"date"` // "2027-01-05"
	Note   string `json:"note"`
}

// SetNote keeps a sentence about today or yesterday. An empty one takes it away.
func (s *Service) SetNote(ctx context.Context, userID, goalID, day, note string) error {
	note, problem := cleanText(note, MaxNote)
	if problem != "" {
		return &InvalidError{"note", problem}
	}
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	date, err := recent(day, today, 1)
	if err != nil {
		return err
	}
	if note == "" {
		_, err := s.pool.Exec(ctx, `DELETE FROM notes USING goals g WHERE g.id = notes.goal_id AND g.user_id = $1 AND g.id = $2 AND notes.local_date = $3`, userID, goalID, date)
		return wrap("delete note", err)
	}
	return s.one(ctx, "set note", `INSERT INTO notes (goal_id, local_date, note) SELECT id, $3, $4 FROM goals WHERE user_id = $1 AND id = $2
		ON CONFLICT (goal_id, local_date) DO UPDATE SET note = excluded.note`, userID, goalID, date, note)
}

// notes returns what was written from one day to another, newest first.
func (s *Service) notes(ctx context.Context, userID string, from, to time.Time) ([]Note, error) {
	return collect[Note](ctx, s, `SELECT n.goal_id::text, to_char(n.local_date, 'YYYY-MM-DD'), n.note FROM notes n JOIN goals g ON g.id = n.goal_id
		WHERE g.user_id = $1 AND n.local_date BETWEEN $2 AND $3 ORDER BY n.local_date DESC, g.position, g.created_at LIMIT $4`, userID, from, to, maxNotes)
}

// Upcoming returns the goals as they are planned in this week and the ones
// after it, one list for each week.
func (s *Service) Upcoming(ctx context.Context, userID string, weeks int) ([][]Goal, error) {
	today, tz, err := s.today(ctx, userID)
	if err != nil {
		return nil, err
	}
	var all [][]Goal
	for day := today; len(all) < weeks; day = Monday(day).AddDate(0, 0, 7) {
		list, err := s.listOn(ctx, userID, tz, day)
		if err != nil {
			return nil, err
		}
		all = append(all, list)
	}
	return all, nil
}
