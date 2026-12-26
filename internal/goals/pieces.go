package goals

import (
	"context"
	"fmt"
	"slices"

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
		bigs, smalls := match(old, in)
		kept := []string{}
		position := 0
		save := func(id string, parent *string, title string) (string, error) {
			position++
			var err error
			if id == "" {
				err = tx.QueryRow(ctx, `INSERT INTO pieces (goal_id, parent_id, title, position) VALUES ($1::text::uuid, $2::text::uuid, $3, $4) RETURNING id::text`,
					goalID, parent, title, position).Scan(&id)
			} else {
				_, err = tx.Exec(ctx, "UPDATE pieces SET parent_id = $2::text::uuid, title = $3, position = $4 WHERE id::text = $1", id, parent, title, position)
			}
			kept = append(kept, id)
			return id, err
		}
		for i, p := range in {
			if bigs[i] != "" {
				// Whether a big piece is done follows from its small ones, so it takes that over when they go.
				if _, err := tx.Exec(ctx, `UPDATE pieces p SET done_on = CASE
						WHEN $2 THEN NULL
						WHEN EXISTS (SELECT 1 FROM pieces c WHERE c.parent_id = p.id) THEN (SELECT CASE WHEN bool_and(c.done_on IS NOT NULL) THEN max(c.done_on) END FROM pieces c WHERE c.parent_id = p.id)
						ELSE p.done_on END
					WHERE id::text = $1`, bigs[i], len(p.Pieces) > 0); err != nil {
					return err
				}
			}
			id, err := save(bigs[i], nil, p.Title)
			if err != nil {
				return err
			}
			for j, title := range p.Pieces {
				if _, err := save(smalls[i][j], &id, title); err != nil {
					return err
				}
			}
		}
		_, err = tx.Exec(ctx, "DELETE FROM pieces WHERE goal_id::text = $1 AND NOT id::text = ANY($2)", goalID, kept)
		return err
	}))
}

// match finds which earlier piece each new one is, so finished work stays
// finished: first by the same words, then a big piece by its small ones, and
// last by the same place, for a piece that was only reworded.
func match(old []pieceRow, in []PieceInput) (bigs []string, smalls [][]string) {
	children := map[string][]pieceRow{} // under "" are the big ones
	for _, p := range old {
		parent := ""
		if p.ParentID != nil {
			parent = *p.ParentID
		}
		children[parent] = append(children[parent], p)
	}
	used := map[string]bool{}
	byTitle := func(list []pieceRow, title string) string {
		for _, p := range list {
			if !used[p.ID] && p.Title == title {
				used[p.ID] = true
				return p.ID
			}
		}
		return ""
	}
	byPlace := func(list []pieceRow, ids []string) {
		if len(list) != len(ids) {
			return // the same place means nothing
		}
		for i := range ids {
			if ids[i] == "" && !used[list[i].ID] {
				ids[i] = list[i].ID
				used[ids[i]] = true
			}
		}
	}

	bigs, smalls = make([]string, len(in)), make([][]string, len(in))
	for i, p := range in {
		smalls[i] = make([]string, len(p.Pieces))
		bigs[i] = byTitle(children[""], p.Title)
	}
	for i, p := range in {
		for _, big := range children[""] {
			if bigs[i] == "" && !used[big.ID] && slices.ContainsFunc(children[big.ID], func(c pieceRow) bool { return slices.Contains(p.Pieces, c.Title) }) {
				bigs[i] = big.ID
				used[big.ID] = true
			}
		}
	}
	for i, p := range in {
		for j, title := range p.Pieces {
			if bigs[i] != "" {
				smalls[i][j] = byTitle(children[bigs[i]], title)
			}
		}
	}
	// A piece may have moved to another place in the breakdown.
	var single []pieceRow
	for _, p := range old {
		if len(children[p.ID]) == 0 {
			single = append(single, p)
		}
	}
	for i, p := range in {
		if bigs[i] == "" && len(p.Pieces) == 0 {
			bigs[i] = byTitle(single, p.Title)
		}
		for j, title := range p.Pieces {
			if smalls[i][j] == "" {
				smalls[i][j] = byTitle(single, title)
			}
		}
	}
	byPlace(children[""], bigs)
	for i := range in {
		if bigs[i] != "" {
			byPlace(children[bigs[i]], smalls[i])
		}
	}
	return bigs, smalls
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
			// Another piece finished today keeps the day.
			if _, err := tx.Exec(ctx, `UPDATE done_steps d SET piece_id = p.id FROM pieces p
				WHERE d.piece_id::text = $1 AND d.local_date = $2 AND p.goal_id = d.goal_id AND p.done_on = $2 AND p.id <> d.piece_id
				AND NOT EXISTS (SELECT 1 FROM pieces c WHERE c.parent_id = p.id)`, pieceID, today); err != nil {
				return err
			}
			gone, err := tx.Exec(ctx, "DELETE FROM done_steps WHERE piece_id::text = $1 AND local_date = $2", pieceID, today)
			if err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, "UPDATE pieces SET done_on = NULL WHERE id::text = $1", pieceID); err != nil || gone.RowsAffected() == 0 {
				return err
			}
			return keepWeek(ctx, tx, goalID, today, true)
		}
		if err := Finish(ctx, tx, goalID, today, "medium", pieceID); err != nil {
			return err
		}
		// Today's step may have been another piece.
		_, err = tx.Exec(ctx, "UPDATE pieces SET done_on = COALESCE(done_on, $2) WHERE id::text = $1", pieceID, today)
		return err
	}))
}
