-- Reminders (docs/PLAN.md §7a). Neither table is synced: never add them to the publication.

-- A signed-in device that connected for reminders. One session = one device, so signing out
-- (or ending the session from anywhere) removes it.
CREATE TABLE devices (
  session_id   text PRIMARY KEY REFERENCES "session" (id) ON DELETE CASCADE,
  owner_id     text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('desktop')),
  -- The computer's IANA zone ("America/Bogota"): what times mean while the time zone setting is unset.
  time_zone    text NOT NULL,
  connected_at timestamptz NOT NULL
);
CREATE INDEX devices_owner ON devices (owner_id);

-- What already went out, by core's key (kind + task + moment), so nothing goes out twice.
CREATE TABLE reminders_sent (
  owner_id text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  key      text NOT NULL,
  sent_at  timestamptz NOT NULL,
  PRIMARY KEY (owner_id, key)
);
