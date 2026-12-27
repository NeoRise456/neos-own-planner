-- The app's synced tables: the same columns as packages/data/src/schema.ts, plus the owner.
--
-- * Primary key (owner_id, id): ids only have to be unique inside an account. The settings
--   row is "settings" in every one, and two copies of a database may sign in to different
--   accounts. A device only ever receives its own account's rows.
-- * No foreign keys between these tables: replaying a device's queue can bring a task
--   before its routine or its tag (docs/PLAN.md §7). They refer to each other by id only.
-- * core checks every change before it's written; the checks here are the last line.

CREATE TABLE tasks (
  owner_id         text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  id               text NOT NULL,
  title            text NOT NULL,
  notes            text,
  tag_ids          text,
  duration         integer,
  start_date       text,
  start_time       text,
  due_date         text,
  due_time         text,
  protocol_id      text,
  done_at          text,
  logged_at        text,
  cancelled_at     text,
  let_go_at        text,
  state_at         text,
  remind_start     text,
  remind_due       text,
  routine_entry_id text,
  occurrence_date  text,
  occurrence_slot  integer,
  created_at       text,
  updated_at       text,
  PRIMARY KEY (owner_id, id),
  CONSTRAINT tasks_done_or_cancelled CHECK (done_at IS NULL OR cancelled_at IS NULL)
);

CREATE TABLE tags (
  owner_id   text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  id         text NOT NULL,
  name       text NOT NULL,
  color      text,
  created_at text,
  updated_at text,
  PRIMARY KEY (owner_id, id)
);

CREATE TABLE routines (
  owner_id     text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  id           text NOT NULL,
  title        text NOT NULL,
  purpose      text,
  color        text,
  start_date   text NOT NULL,
  end_date     text NOT NULL,
  cloned_from  text,
  lineage      text,
  published_at text,
  created_at   text,
  updated_at   text,
  PRIMARY KEY (owner_id, id)
);

CREATE TABLE routine_entries (
  owner_id     text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  id           text NOT NULL,
  routine_id   text NOT NULL,
  versions     text NOT NULL,
  removed_from text,
  position     integer,
  created_at   text,
  updated_at   text,
  PRIMARY KEY (owner_id, id)
);

CREATE TABLE protocols (
  owner_id   text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  id         text NOT NULL,
  title      text NOT NULL,
  steps      text,
  created_at text,
  updated_at text,
  PRIMARY KEY (owner_id, id)
);

CREATE TABLE settings (
  owner_id     text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  id           text NOT NULL,
  utc_offset   integer,
  before_start integer,
  before_due   integer,
  summary_on   integer,
  summary_at   text,
  updated_at   text,
  PRIMARY KEY (owner_id, id),
  CONSTRAINT settings_one_row CHECK (id = 'settings'),
  CONSTRAINT settings_summary_on CHECK (summary_on IN (0, 1))
);
