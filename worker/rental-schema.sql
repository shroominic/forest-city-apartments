CREATE TABLE IF NOT EXISTS rental_waitlist (
  unit_id TEXT NOT NULL,
  unit_label TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (unit_id, email)
) WITHOUT ROWID;
