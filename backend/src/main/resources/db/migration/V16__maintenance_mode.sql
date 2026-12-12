-- Maintenance mode: staff clean, defrost or repair a machine and mute its alarms meanwhile, so
-- planned work does not cause false alarms. Based on how monitoring systems "pause" a sensor
-- (readings keep being stored, alarms are suppressed, the pause is logged) and on ISA-18.2, which
-- requires suppressed alarms to be time-limited and tracked (docs/sources.md).
--
-- Rules:
--   * a person with the TECHNICIAN or ADMIN role starts it, with a reason and a planned end;
--   * it ends by itself at the planned end (it can never be forgotten "on");
--   * readings keep being stored and shown; only NEW alarms are not opened;
--   * alarms that were already open stay open;
--   * start, early end and expiry are written to the append-only audit_log.

CREATE TABLE maintenance_windows (
    id UUID PRIMARY KEY,
    machine_id VARCHAR(100) NOT NULL REFERENCES equipment (machine_id),
    reason VARCHAR(300) NOT NULL CHECK (length(trim(reason)) > 0),
    started_by VARCHAR(100) NOT NULL,
    started_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    ended_at TIMESTAMPTZ,
    ended_by VARCHAR(100),
    CONSTRAINT maintenance_window_ends_after_start CHECK (ends_at > started_at),
    CONSTRAINT maintenance_window_end_consistent CHECK ((ended_at IS NULL) = (ended_by IS NULL))
);

-- At most one running maintenance window per machine.
CREATE UNIQUE INDEX maintenance_windows_one_running_idx
    ON maintenance_windows (machine_id)
    WHERE ended_at IS NULL;
