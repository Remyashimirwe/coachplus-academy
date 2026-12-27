-- Refund tracking fields + database-level immutability for refund audit events.
-- Additive: new nullable columns and a guard trigger; no existing rows change.

-- AlterTable
ALTER TABLE "RefundRequest" ADD COLUMN "providerTransactionId" TEXT;
ALTER TABLE "RefundRequest" ADD COLUMN "completedAt" TIMESTAMP(3);

-- RefundRequestEvent is an append-only audit trail: rows may be inserted but
-- never updated or deleted.
CREATE OR REPLACE FUNCTION prevent_refund_request_event_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'RefundRequestEvent rows are immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "RefundRequestEvent_immutable"
BEFORE UPDATE OR DELETE ON "RefundRequestEvent"
FOR EACH ROW EXECUTE FUNCTION prevent_refund_request_event_mutation();
