package goals

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// MaxPieces is how many pieces, big and small, one goal can have.
const MaxPieces = 60

// Piece is a part of a goal. A big piece is done when all its small ones are.
type Piece struct {
	ID     string  `json:"id"`
	Title  string  `json:"title"`
	Done   bool    `json:"done"`
	Pieces []Piece `json:"pieces"`
}

// PieceInput is a piece as a person writes it down.
type PieceInput struct {
	Title  string   `json:"title"`
	Pieces []string `json:"pieces"`
}

// next is the first piece to work on: not done, and without smaller ones.
func next(pieces []Piece) *Piece {
	for i := range pieces {
		p := &pieces[i]
		if p.Done {
			continue
		}
		if len(p.Pieces) > 0 {
			return next(p.Pieces)
		}
		return p
	}
	return nil
}

type pieceRow struct {
	ID, GoalID string
	ParentID   *string
	Title      string
	Done       bool
}

// pieces returns every goal's pieces, in order.
func (s *Service) pieces(ctx context.Context, userID string) (map[string][]Piece, error) {
	rows, err := s.pool.Query(ctx, `SELECT p.id::text, p.goal_id::text, p.parent_id::text, p.title, p.done_on IS NOT NULL
		FROM pieces p JOIN goals g ON g.id = p.goal_id WHERE g.user_id = $1 ORDER BY p.position`, userID)
	if err != nil {
		return nil, wrap("pieces", err)
	}
	all, err := pgx.CollectRows(rows, pgx.RowToStructByPos[pieceRow])
	if err != nil {
		return nil, wrap("pieces", err)
	}
	small := map[string][]Piece{}
	for _, p := range all {
		if p.ParentID != nil {
			small[*p.ParentID] = append(small[*p.ParentID], Piece{ID: p.ID, Title: p.Title, Done: p.Done, Pieces: []Piece{}})
		}
	}
	result := map[string][]Piece{}
	for _, p := range all {
		if p.ParentID != nil {
			continue
		}
		big := Piece{ID: p.ID, Title: p.Title, Done: p.Done, Pieces: append([]Piece{}, small[p.ID]...)}
		if len(big.Pieces) > 0 {
			big.Done = next(big.Pieces) == nil
		}
		result[p.GoalID] = append(result[p.GoalID], big)
	}
	return result, nil
}

// SetPieces replaces a goal's breakdown. Pieces that were there before, with the
// same words or in the same place, stay done.
func (s *Service) SetPieces(ctx context.Context, userID, goalID string, in []PieceInput) error {
	count := 0
	for i := range in {
		for _, text := range append([]*string{&in[i].Title}, pointers(in[i].Pieces)...) {
			count++
			cleaned, problem := cleanText(*text, 120)
			if cleaned == "" && problem == "" {
				problem = "Every piece needs a few words."
			}
			if problem != "" {
				return &InvalidError{"pieces", problem}
			}
			*text = cleaned
		}
	}
	if count > MaxPieces {
		return &InvalidError{"pieces", fmt.Sprintf("Keep it to %d pieces.", MaxPieces)}
	}
	return wrap("set pieces", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockGoal(ctx, tx, userID, goalID); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT id::text, goal_id::text, parent_id::text, title, done_on IS NOT NULL FROM pieces
			WHERE goal_id::text = $1 ORDER BY position`, goalID)
		if err != nil {
			return err
		}
		old, err := pgx.CollectRows(rows, pgx.RowToStructByPos[pieceRow])
		if err != nil {
			return err
		}
		kept := []string{}
		position := 0
		// save writes one level of the breakdown and returns the ids.
		save := func(parent *string, titles []string) ([]string, error) {
			var before []pieceRow
			for _, p := range old {
				if (p.ParentID == nil && parent == nil) || (p.ParentID != nil && parent != nil && *p.ParentID == *parent) {
					before = append(before, p)
				}
			}
			ids := match(before, titles)
			for i, title := range titles {
				position++
				if ids[i] == "" {
					err = tx.QueryRow(ctx, `INSERT INTO pieces (goal_id, parent_id, title, position) VALUES ($1::text::uuid, $2::text::uuid, $3, $4) RETURNING id::text`,
						goalID, parent, title, position).Scan(&ids[i])
				} else {
					_, err = tx.Exec(ctx, "UPDATE pieces SET title = $2, position = $3 WHERE id::text = $1", ids[i], title, position)
				}
				if err != nil {
					return nil, err
				}
				kept = append(kept, ids[i])
			}
			return ids, nil
		}
		titles := make([]string, len(in))
		for i, p := range in {
			titles[i] = p.Title
		}
		ids, err := save(nil, titles)
		if err != nil {
			return err
		}
		for i, p := range in {
			if _, err := save(&ids[i], p.Pieces); err != nil {
				return err
			}
		}
		_, err = tx.Exec(ctx, "DELETE FROM pieces WHERE goal_id::text = $1 AND NOT id::text = ANY($2)", goalID, kept)
		return err
	}))
}

// match finds which earlier piece each title is: the one with the same words,
// or else the one in the same place, which was only reworded.
func match(before []pieceRow, titles []string) []string {
	ids := make([]string, len(titles))
	used := make([]bool, len(before))
	for i, title := range titles {
		for j, p := range before {
			if !used[j] && p.Title == title {
				ids[i], used[j] = p.ID, true
				break
			}
		}
	}
	// With another number of pieces, the same place means nothing.
	if len(before) == len(titles) {
		for i := range titles {
			if ids[i] == "" && !used[i] {
				ids[i], used[i] = before[i].ID, true
			}
		}
	}
	return ids
}

func pointers(texts []string) []*string {
	all := make([]*string, len(texts))
	for i := range texts {
		all[i] = &texts[i]
	}
	return all
}

// TickPiece finishes a small piece, or opens it again. Finishing one is also
// today's step, so nothing has to be entered twice.
func (s *Service) TickPiece(ctx context.Context, userID, pieceID string, done bool) error {
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	return wrap("tick piece", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var goalID string
		err := tx.QueryRow(ctx, `SELECT g.id::text FROM goals g JOIN pieces p ON p.goal_id = g.id WHERE g.user_id = $1 AND p.id::text = $2
			AND NOT EXISTS (SELECT 1 FROM pieces c WHERE c.parent_id = p.id) FOR UPDATE OF g`, userID, pieceID).Scan(&goalID)
		if err != nil {
			return missing(err)
		}
		if !done {
			if _, err := tx.Exec(ctx, "DELETE FROM done_steps WHERE piece_id::text = $1 AND local_date = $2", pieceID, today); err != nil {
				return err
			}
			_, err := tx.Exec(ctx, "UPDATE pieces SET done_on = NULL WHERE id::text = $1", pieceID)
			return err
		}
		if err := Finish(ctx, tx, goalID, today, "medium", pieceID); err != nil {
			return err
		}
		// Today's step may have been another piece.
		_, err = tx.Exec(ctx, "UPDATE pieces SET done_on = COALESCE(done_on, $2) WHERE id::text = $1", pieceID, today)
		return err
	}))
}
