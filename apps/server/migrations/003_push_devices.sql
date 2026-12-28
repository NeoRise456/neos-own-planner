-- The phone (docs/PLAN.md §7a): a signed-in Android device, reached through Google's push (FCM).
ALTER TABLE devices DROP CONSTRAINT devices_kind_check;
ALTER TABLE devices ADD CONSTRAINT devices_kind_check CHECK (kind IN ('desktop', 'android'));

-- Google's address for the app on that phone. Null: no push (a desktop, or notifications not
-- allowed). Whoever has it can't send without our credential, but it still never goes in a log.
ALTER TABLE devices ADD COLUMN push_token text;

-- One phone is in one session: a reminder must never reach an account that left it.
CREATE UNIQUE INDEX devices_push_token ON devices (push_token);
