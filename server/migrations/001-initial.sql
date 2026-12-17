-- Up
CREATE TABLE users (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE polls (
  id         TEXT PRIMARY KEY,
  owner_id   INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  question   TEXT NOT NULL,
  starts_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ends_at    TEXT,
  closed_at  TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_polls_owner ON polls (owner_id);

CREATE TABLE options (
  id       INTEGER PRIMARY KEY,
  poll_id  TEXT NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
  text     TEXT NOT NULL,
  position INTEGER NOT NULL,
  UNIQUE (id, poll_id)
);
CREATE INDEX idx_options_poll ON options (poll_id);

CREATE TABLE votes (
  id         INTEGER PRIMARY KEY,
  poll_id    TEXT NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
  option_id  INTEGER NOT NULL,
  voter_key  TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (poll_id, voter_key),
  FOREIGN KEY (option_id, poll_id) REFERENCES options (id, poll_id)
);
CREATE INDEX idx_votes_option ON votes (option_id, poll_id);

-- Down
DROP TABLE votes;
DROP TABLE options;
DROP TABLE polls;
DROP TABLE users;
