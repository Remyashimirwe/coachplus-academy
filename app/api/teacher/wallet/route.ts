import { teacherDashboardGate } from "@/app/lib/teacher-gate";
import { withApiObservability } from "@/app/lib/api-observability";
import { getUserFromRequest } from "@/app/lib/auth";
import { getWalletErrorResponse, getTeacherWallet } from "@/app/lib/wallet-service";
import { requireWalletAccess } from "@/app/lib/wallet-security";
import { NextResponse } from "next/server";

async function handleGET(request: Request) {
  const teacherGate = await teacherDashboardGate(request);
  if (teacherGate) return teacherGate;
  const user = await getUserFromRequest(request);
  if (!user || user.role !== "TEACHER") {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  const locked = await requireWalletAccess(user.id);
  if (locked) return locked;

  try {
    const cursor = new URL(request.url).searchParams.get("cursor") || undefined;
    return NextResponse.json(await getTeacherWallet(user.id, cursor));
  } catch (error) {
    const result = getWalletErrorResponse(error);
    return NextResponse.json({ message: result.message }, { status: result.status });
  }
}

export const GET = withApiObservability("GET /api/teacher/wallet", handleGET);
