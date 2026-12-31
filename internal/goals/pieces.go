package goals

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// MaxPieces is how many steps and headings one goal can have.
const MaxPieces = 60

// Piece is one step of a goal, or a heading above the steps that follow it.
type Piece struct {
	ID      string  `json:"id"`
	Title   string  `json:"title"`
	Heading bool    `json:"heading"`
	Done    bool    `json:"done"`
	DoneOn  *string `json:"doneOn"`
	Due     *string `json:"due"` // "2027-03-14"
	Own     bool    `json:"own"` // the person chose the date, or that there is none

	due *time.Time
}

// PieceInput is a step as a person writes it down.
type PieceInput struct {
	ID      string  `json:"id,omitempty"` // empty for a new one
	Title   string  `json:"title"`
	Heading bool    `json:"heading,omitempty"`
	Due     *string `json:"due,omitempty"` // only counts when Own is set; Dimmer chooses the others
	Own     bool    `json:"own,omitempty"`
	// Smaller is how the app wrote steps before they were one list. Ignoring it
	// would lose them, so it is refused.
	Smaller json.RawMessage `json:"pieces,omitempty"`
}

// next is the step to work on: the earliest one whose day has come, or else
// the first in the list.
func next(pieces []Piece, today time.Time) *Piece {
	var first, due *Piece
	for i := range pieces {
		p := &pieces[i]
		if p.Heading || p.Done {
			continue
		}
		if first == nil {
			first = p
		}
		if p.due != nil && !p.due.After(today) && (due == nil || p.due.Before(*due.due)) {
			due = p
		}
	}
	if due != nil {
		return due
	}
	return first
}

type pieceRow struct {
	ID, GoalID, Title string
	Heading, Own      bool
	Due, DoneOn       *time.Time
}

const pieceColumns = "SELECT p.id::text, p.goal_id::text, p.title, p.heading, p.due_own, p.due, p.done_on FROM pieces p"

// pieces returns every goal's steps, in order.
func (s *Service) pieces(ctx context.Context, userID string) (map[string][]Piece, error) {
	all, err := collect[pieceRow](ctx, s, pieceColumns+" JOIN goals g ON g.id = p.goal_id WHERE g.user_id = $1 ORDER BY p.position", userID)
	if err != nil {
		return nil, err
	}
	result := map[string][]Piece{}
	for _, p := range all {
		one := Piece{ID: p.ID, Title: p.Title, Heading: p.Heading, Done: p.DoneOn != nil, Own: p.Own, due: p.Due}
		if p.Due != nil {
			one.Due = new(p.Due.Format(time.DateOnly))
		}
		if p.DoneOn != nil {
			one.DoneOn = new(p.DoneOn.Format(time.DateOnly))
		}
		result[p.GoalID] = append(result[p.GoalID], one)
	}
	return result, nil
}

// SetPieces replaces a goal's steps. One that was there before, by its ID or
// else by the same words, stays done.
func (s *Service) SetPieces(ctx context.Context, userID, goalID string, in []PieceInput) error {
	if len(in) > MaxPieces {
		return &InvalidError{"pieces", fmt.Sprintf("Keep it to %d steps.", MaxPieces)}
	}
	for i := range in {
		p := &in[i]
		if len(p.Smaller) > 0 {
			return &InvalidError{"pieces", "Dimmer was updated. Close it and open it again."}
		}
		cleaned, problem := cleanText(p.Title, 120)
		if cleaned == "" && problem == "" {
			problem = "Every step needs a few words."
		}
		if problem != "" {
			return &InvalidError{"pieces", problem}
		}
		p.Title = cleaned
		if p.Heading || !p.Own {
			p.Due, p.Own = nil, false
		}
		if p.Due != nil && !validDate(*p.Due) {
			return &InvalidError{"pieces", "Pick a date."}
		}
	}
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	return wrap("set pieces", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockGoal(ctx, tx, userID, goalID); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, pieceColumns+" WHERE p.goal_id = $1 ORDER BY p.position", goalID)
		if err != nil {
			return err
		}
		old, err := pgx.CollectRows(rows, pgx.RowToStructByPos[pieceRow])
		if err != nil {
			return err
		}
		kept := match(old, in)
		for i, p := range in {
			if kept[i] == "" {
				err = tx.QueryRow(ctx, `INSERT INTO pieces (goal_id, title, heading, due, due_own, position) VALUES ($1::text::uuid, $2, $3, $4::text::date, $5, $6) RETURNING id::text`,
					goalID, p.Title, p.Heading, p.Due, p.Own, i+1).Scan(&kept[i])
			} else {
				// A date that Dimmer chose stays until it is spread again below.
				_, err = tx.Exec(ctx, `UPDATE pieces SET title = $2, heading = $3, due = CASE WHEN $5 OR $3 OR due_own THEN $4::text::date ELSE due END, due_own = $5,
						done_on = CASE WHEN $3 THEN NULL ELSE done_on END, position = $6 WHERE id = $1`,
					kept[i], p.Title, p.Heading, p.Due, p.Own, i+1)
			}
			if err != nil {
				return err
			}
		}
		if _, err := tx.Exec(ctx, "DELETE FROM pieces WHERE goal_id = $1 AND NOT id = ANY($2::text[]::uuid[])", goalID, kept); err != nil {
			return err
		}
		return s.spread(ctx, tx, goalID, today)
	}))
}

// match finds which earlier step each new one is, so finished work stays
// finished. An ID that isn't one of this goal's counts as none.
func match(old []pieceRow, in []PieceInput) []string {
	ids := make([]string, len(in))
	used := map[string]bool{}
	take := func(i int, same func(pieceRow) bool) {
		for _, p := range old {
			if ids[i] == "" && !used[p.ID] && same(p) {
				ids[i] = p.ID
				used[p.ID] = true
			}
		}
	}
	for i, p := range in {
		take(i, func(o pieceRow) bool { return o.ID == p.ID })
	}
	for i, p := range in {
		take(i, func(o pieceRow) bool { return o.Title == p.Title && o.Heading == p.Heading })
	}
	return ids
}

// TickPiece finishes a step, or opens it again. Finishing one is also what
// was done today, so nothing has to be entered twice.
func (s *Service) TickPiece(ctx context.Context, userID, pieceID string, done bool) error {
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	return wrap("tick piece", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		goalID, err := lockPiece(ctx, tx, userID, pieceID)
		if err != nil {
			return err
		}
		if done {
			if err := s.Finish(ctx, tx, goalID, today, "medium", pieceID); err != nil {
				return err
			}
			// Today's step may have been another one.
			if _, err := tx.Exec(ctx, "UPDATE pieces SET done_on = COALESCE(done_on, $2) WHERE id = $1", pieceID, today); err != nil {
				return err
			}
			return s.spread(ctx, tx, goalID, today)
		}
		// Another step finished today keeps the day.
		if _, err := tx.Exec(ctx, `UPDATE done_steps d SET piece_id = p.id FROM pieces p
			WHERE d.piece_id = $1 AND d.local_date = $2 AND d.level <> 'low' AND p.goal_id = d.goal_id AND p.done_on = $2 AND p.id <> d.piece_id`, pieceID, today); err != nil {
			return err
		}
		gone, err := tx.Exec(ctx, "DELETE FROM done_steps WHERE piece_id = $1 AND local_date = $2 AND level <> 'low'", pieceID, today)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "UPDATE pieces SET done_on = NULL WHERE id = $1", pieceID); err != nil {
			return err
		}
		if gone.RowsAffected() > 0 {
			if err := keepWeek(ctx, tx, goalID, today, true); err != nil {
				return err
			}
		}
		return s.spread(ctx, tx, goalID, today)
	}))
}

// lockPiece makes sure the step is the user's, and returns its goal.
func lockPiece(ctx context.Context, tx pgx.Tx, userID, pieceID string) (goalID string, err error) {
	err = tx.QueryRow(ctx, `SELECT g.id::text FROM goals g JOIN pieces p ON p.goal_id = g.id
		WHERE g.user_id = $1 AND p.id = $2 AND NOT p.heading FOR UPDATE OF g`, userID, pieceID).Scan(&goalID)
	return goalID, missing(err)
}
