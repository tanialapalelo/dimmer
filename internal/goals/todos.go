package goals

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// MaxTodos is how many unfinished to-dos a person can have.
const MaxTodos = 100

// MaxTodosADay keeps one account from filling the database with finished ones.
const MaxTodosADay = 200

// ErrTooManyTodos means the list is full.
var ErrTooManyTodos = errors.New("goals: too many to-dos")

// Todo is something a person added to do once. It doesn't count as a goal's step.
type Todo struct {
	// ID is a UUID the app makes, so adding it again after a lost answer
	// doesn't make a second one.
	ID     string  `json:"id"`
	Title  string  `json:"title"`
	GoalID *string `json:"goalId"` // nil when it belongs to no goal
	Done   bool    `json:"done"`
}

// Todos returns what is still to do, and what was finished today.
func (s *Service) Todos(ctx context.Context, userID string) ([]Todo, error) {
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return nil, err
	}
	return collect[Todo](ctx, s, `SELECT id::text, title, goal_id::text, done_on IS NOT NULL FROM todos
		WHERE user_id = $1 AND (done_on IS NULL OR done_on = $2) ORDER BY created_at, id`, userID, today)
}

// AddTodo saves a new to-do.
func (s *Service) AddTodo(ctx context.Context, userID string, t Todo) error {
	var id pgtype.UUID
	if err := id.Scan(t.ID); err != nil {
		return &InvalidError{"id", "must be a UUID"}
	}
	title, problem := cleanText(t.Title, 120)
	if title == "" && problem == "" {
		problem = "Write down what to do."
	}
	if problem != "" {
		return &InvalidError{"title", problem}
	}
	return wrap("add to-do", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockUser(ctx, tx, userID); err != nil {
			return err
		}
		if t.GoalID != nil {
			if err := lockGoal(ctx, tx, userID, *t.GoalID); err != nil {
				return err
			}
		}
		var open, today int
		if err := tx.QueryRow(ctx, `SELECT count(*) FILTER (WHERE done_on IS NULL), count(*) FILTER (WHERE created_at > $3)
			FROM todos WHERE user_id = $1 AND id <> $2`, userID, id, s.now().Add(-24*time.Hour)).Scan(&open, &today); err != nil {
			return err
		}
		if open >= MaxTodos || today >= MaxTodosADay {
			return ErrTooManyTodos
		}
		_, err := tx.Exec(ctx, `INSERT INTO todos (id, user_id, goal_id, title, created_at) VALUES ($1, $2, $3::text::uuid, $4, $5)
			ON CONFLICT (id) DO UPDATE SET title = excluded.title, goal_id = excluded.goal_id WHERE todos.user_id = excluded.user_id`, id, userID, t.GoalID, title, s.now())
		return err
	}))
}

// TickTodo finishes a to-do, or opens it again.
func (s *Service) TickTodo(ctx context.Context, userID, id string, done bool) error {
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	return s.one(ctx, "tick to-do", "UPDATE todos SET done_on = CASE WHEN $3 THEN COALESCE(done_on, $4::date) END WHERE user_id = $1 AND id = $2",
		userID, id, done, today)
}

// DeleteTodo removes a to-do.
func (s *Service) DeleteTodo(ctx context.Context, userID, id string) error {
	return s.one(ctx, "delete to-do", "DELETE FROM todos WHERE user_id = $1 AND id = $2", userID, id)
}
