-- 1. At most one open subscription (checkout in progress or running) per user, enforced by the
--    database: two concurrent checkouts can no longer both create a pending subscription and both be
--    paid. Older pending checkouts that would violate it are expired first. Two RUNNING subscriptions
--    of one user cannot be fixed here (one must be canceled and refunded at the gateway): the index
--    creation then fails and lists the user, which must be resolved by hand before migrating.
UPDATE subscriptions s
SET status = 'expired', updated_at = NOW()
WHERE s.status = 'incomplete'
  AND EXISTS (
      SELECT 1 FROM subscriptions o
      WHERE o.user_id = s.user_id
        AND o.id <> s.id
        AND o.status IN ('incomplete', 'active', 'trialing', 'past_due')
        AND (o.status <> 'incomplete' OR o.id > s.id)
  );

CREATE UNIQUE INDEX uq_subscriptions_one_open_per_user
    ON subscriptions(user_id)
    WHERE status IN ('incomplete', 'active', 'trialing', 'past_due');

-- 2. Gateways deliver webhooks out of order: the creation time of the newest event applied lets the
--    application ignore older ones.
ALTER TABLE subscriptions ADD COLUMN last_gateway_event_at TIMESTAMPTZ;

COMMENT ON COLUMN subscriptions.last_gateway_event_at IS 'Criacao (no gateway) do evento mais recente aplicado';
