CREATE TABLE IF NOT EXISTS wirewise_visitors (
  visitor TEXT PRIMARY KEY,
  first_day TEXT NOT NULL
) WITHOUT ROWID;

-- puzzle is the date of the daily set. level is the puzzle's place in it, 1 to 4.
-- rating counts down from the best: 0 Perfect, 1 Great, 2 Good, 3 Solved.
CREATE TABLE IF NOT EXISTS wirewise_activity (
  event_key TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  visitor TEXT NOT NULL,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  puzzle TEXT,
  level INTEGER,
  rating INTEGER,
  over_par INTEGER,
  seconds INTEGER,
  hints INTEGER,
  restarts INTEGER,
  highlights INTEGER
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS wirewise_activity_day ON wirewise_activity (day, kind);
