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

    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'student';

    if (type === 'teacher') {
      const attendances = await prisma.teacherAttendance.findMany({
        include: {
          teacher: { include: { user: true } },
        },
        orderBy: { date: 'desc' },
      });
      return NextResponse.json(attendances);
    }

    if (type === 'self') {
      const attendances = await prisma.studentAttendance.findMany({
        include: {
          student: { include: { user: true } },
        },
        orderBy: { date: 'desc' },
      });
      return NextResponse.json(attendances);
    }

    const attendances = await prisma.attendance.findMany({
      include: {
        student: {
          include: { user: true }
        },
        teacher: {
          include: { user: true }
        }
      },
      orderBy: { date: 'desc' }
    });

    return NextResponse.json(attendances);
  } catch (error) {
    return NextResponse.json({ message: "Something went wrong. Please try again.", code: "INTERNAL_ERROR" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/admin/attendance", handleGET);
