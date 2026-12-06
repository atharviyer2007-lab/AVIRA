import { adminAuditLog } from "../drizzle/schema";

export type AuditEvent = {
  actorUserId: number;
  action: string;
  entityType: string;
  entityId: number;
};

type AuditWriter = {
  insert: (table: typeof adminAuditLog) => {
    values: (event: AuditEvent) => unknown;
  };
};

/** Writes only the four approved audit fields; form contents and PII are excluded by type and construction. */
export async function writeAdminAudit(tx: AuditWriter, event: AuditEvent): Promise<void> {
  if (!Number.isInteger(event.actorUserId) || !Number.isInteger(event.entityId)) throw new Error("Invalid audit identity");
  if (!event.action || event.action.length > 80 || !event.entityType || event.entityType.length > 40) throw new Error("Invalid audit metadata");
  await tx.insert(adminAuditLog).values(event);
}
