// Package ratelimit counts attempts per key in fixed windows.
package ratelimit

import (
	"sync"
	"time"
)

// Limiter counts attempts per key in fixed windows. It lives in memory: the
// app is a single instance, and a restart resetting the counts is acceptable.
type Limiter struct {
	mu      sync.Mutex
	limit   int
	window  time.Duration
	entries map[string]*window
	cleaned time.Time
}

type window struct {
	start time.Time
	count int
}

// New allows limit attempts per key in each window w.
func New(limit int, w time.Duration) *Limiter {
	return &Limiter{limit: limit, window: w, entries: map[string]*window{}}
}

// Full reports whether key has used up its attempts, without recording one.
func (l *Limiter) Full(key string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	w, ok := l.entries[key]
	return ok && now.Sub(w.start) < l.window && w.count >= l.limit
}

// Allow records one attempt for key and reports whether it is within the limit.
func (l *Limiter) Allow(key string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()

	// Drop expired windows so the map cannot grow without bound.
	if now.Sub(l.cleaned) >= l.window {
		l.cleaned = now
		for k, w := range l.entries {
			if now.Sub(w.start) >= l.window {
				delete(l.entries, k)
			}
		}
	}
	w, ok := l.entries[key]
	if !ok || now.Sub(w.start) >= l.window {
		w = &window{start: now}
		l.entries[key] = w
	}
	w.count++
	return w.count <= l.limit
}
