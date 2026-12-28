-- When it last went out, in the account's local time ("2026-12-16T17:50"), like the times it's
-- compared with: a reminder changed to a later time goes out again (docs/TASK.md "Reminders").
-- Null: sent before this column, or a summary's; those never go out again.
ALTER TABLE reminders_sent ADD COLUMN sent_local text;
