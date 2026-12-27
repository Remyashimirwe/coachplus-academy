import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextResponse } from 'next/server';
import { prisma } from '@/app/lib/db';
import { getUserFromRequest } from '@/app/lib/auth';

async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const count = await prisma.teacherApplication.count({ where: { status: 'pending' } });

    return NextResponse.json({ count });
  } catch (error: any) {
    return NextResponse.json({ message: "Something went wrong. Please try again.", code: "INTERNAL_ERROR" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/admin/teacher-applications/pending-count", handleGET);
