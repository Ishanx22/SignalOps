BEGIN;

CREATE OR REPLACE FUNCTION capture_dead_letter()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status = 'dead_letter'
       AND OLD.status IS DISTINCT FROM NEW.status THEN

        INSERT INTO dead_letter_outbox (
            event_id,
            error_message,
            attempts,
            failed_at
        )
        VALUES (
            NEW.id,
            COALESCE(NEW.error_message, 'Unknown error'),
            NEW.attempts,
            NOW()
        )
        ON CONFLICT (event_id) DO NOTHING;

    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_capture_dead_letter ON events;

CREATE TRIGGER trg_capture_dead_letter
AFTER UPDATE OF status ON events
FOR EACH ROW
EXECUTE FUNCTION capture_dead_letter();

COMMIT;
