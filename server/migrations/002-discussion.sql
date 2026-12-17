-- Up
CREATE TABLE comments (
  id         INTEGER PRIMARY KEY,
  poll_id    TEXT NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  text       TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_comments_poll ON comments (poll_id, id);

CREATE TABLE questions (
  id         INTEGER PRIMARY KEY,
  poll_id    TEXT NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  text       TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_questions_poll ON questions (poll_id);

CREATE TABLE question_upvotes (
  question_id INTEGER NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  PRIMARY KEY (question_id, user_id)
);

-- Down
DROP TABLE question_upvotes;
DROP TABLE questions;
DROP TABLE comments;
