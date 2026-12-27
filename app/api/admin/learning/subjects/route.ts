import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";

/** POST → add a subject to a program. Body: { programId, name } */
async function handlePOST(request: NextRequest) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const programId = Number(body?.programId);
    const name = String(body?.name ?? "").trim();
    const image = body?.image ? String(body?.image).trim() : null;

    if (!Number.isFinite(programId) || !name) {
      return NextResponse.json(
        { message: "Program id and subject name are required." },
        { status: 400 }
      );
    }

    const sortOrder = await db.subject.count({ where: { programId } });
    const subject = await db.subject.create({
      data: {
        name,
        image,
        programId,
        sortOrder,
      },
      include: { topics: true },
    });

    return NextResponse.json({ subject }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { message: "Something went wrong. Please try again.", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}

export const POST = withApiObservability("POST /api/admin/learning/subjects", handlePOST);
