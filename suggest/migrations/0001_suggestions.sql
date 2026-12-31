CREATE TABLE suggestions (
  id TEXT PRIMARY KEY, -- random UUID, the only key to the status page
  word TEXT NOT NULL,
  swap TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('both', 'gb', 'us')),
  example TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'suggestion' CHECK (status IN ('suggestion', 'in progress', 'done', 'declined')),
  votes INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), -- UTC
  UNIQUE (word, swap, direction)
);

CREATE INDEX suggestions_created_at ON suggestions (created_at);
