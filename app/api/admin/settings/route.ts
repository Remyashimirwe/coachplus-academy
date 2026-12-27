import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { getAdminSettings, updateAdminSettings } from "@/app/lib/admin-settings";

async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ settings: await getAdminSettings() });
  } catch (error) {
    console.error("Admin settings GET error:", error);
    return NextResponse.json({ message: "Failed to load settings" }, { status: 500 });
  }
}

async function handlePUT(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const body = (await request.json().catch(() => null)) as { teacherApplicationsOpen?: unknown } | null;
    if (!body || typeof body !== "object" || typeof body.teacherApplicationsOpen !== "boolean") {
      return NextResponse.json(
        { message: "Provide teacherApplicationsOpen as true or false." },
        { status: 400 },
      );
    }
    const settings = await updateAdminSettings(
      { teacherApplicationsOpen: body.teacherApplicationsOpen },
      { id: user.id, name: user.name ?? user.email, role: user.role },
    );
    return NextResponse.json({ settings });
  } catch (error) {
    console.error("Admin settings PUT error:", error);
    return NextResponse.json({ message: "Failed to update settings" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/admin/settings", handleGET);
export const PUT = withApiObservability("PUT /api/admin/settings", handlePUT);
