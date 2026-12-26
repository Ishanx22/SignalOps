BEGIN;

CREATE TABLE IF NOT EXISTS dead_letter_outbox (
    event_id UUID PRIMARY KEY REFERENCES events(id),
    error_message TEXT NOT NULL,
    attempts INTEGER NOT NULL,
    failed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ,
    publish_attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT
);

CREATE INDEX IF NOT EXISTS idx_dlq_outbox_pending
ON dead_letter_outbox(failed_at)
WHERE published_at IS NULL;

INSERT INTO dead_letter_outbox (
    event_id,
    error_message,
    attempts,
    failed_at
)
SELECT
    id,
    COALESCE(error_message, 'Unknown error'),
    attempts,
    updated_at
FROM events
WHERE status = 'dead_letter'
ON CONFLICT (event_id) DO NOTHING;

COMMIT;
