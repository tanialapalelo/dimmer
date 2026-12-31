-- The keys that sign notifications, when the settings have none. They are made
-- once: with new ones every browser has to turn reminders on again.
CREATE TABLE push_keys (
	only_one    boolean PRIMARY KEY DEFAULT true CHECK (only_one),
	public_key  text NOT NULL,
	private_key text NOT NULL
);
