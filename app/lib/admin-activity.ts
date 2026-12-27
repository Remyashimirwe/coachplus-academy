import type { Prisma } from "@prisma/client";
import { prisma } from "@/app/lib/db";

export interface AdminActor {
  id?: number | null;
  name?: string | null;
  role?: string | null;
}

export interface AdminActivityInput {
  actor?: AdminActor | null;
  action: string;
  resourceType?: string | null;
  resourceId?: string | number | null;
  summary: string;
  metadata?: Prisma.InputJsonValue | null;
}

type ActivityClient = Pick<Prisma.TransactionClient, "adminActivity">;

/**
 * Writes a row to the shared admin activity feed. Runs inside the caller's
 * transaction when one is passed, so an activity record is only stored when
 * the admin action it describes actually committed. Failures are swallowed so
 * an audit entry can never block the action itself.
 */
export async function recordAdminActivity(
  input: AdminActivityInput,
  client: ActivityClient = prisma,
) {
  try {
    await client.adminActivity.create({
      data: {
        actorUserId: input.actor?.id ?? null,
        actorName: input.actor?.name ?? "",
        actorRole: input.actor?.role ?? "",
        action: input.action,
        resourceType: input.resourceType ?? null,
        resourceId: input.resourceId != null ? String(input.resourceId) : null,
        summary: input.summary.slice(0, 500),
        ...(input.metadata != null ? { metadata: input.metadata } : {}),
      },
    });
  } catch (error) {
    console.error("Failed to record admin activity", error);
  }
}

export async function listAdminActivity(limit = 30) {
  const take = Math.min(Math.max(Math.trunc(limit) || 30, 1), 100);
  return prisma.adminActivity.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
  });
}
