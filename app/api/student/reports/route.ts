import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from 'next/server';
import { prisma } from '@/app/lib/db';
import { getUserFromRequest } from '@/app/lib/auth';
import { sendReportSubmittedEmail } from '@/app/lib/email';
import { notifyAdmins, notifyUsers } from '@/app/lib/notifications';

const VALID_CATEGORIES = [
  'Teaching Quality',
  'Behavior / Conduct',
  'Attendance Issue',
  'Communication',
  'Other',
];

async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== 'STUDENT') {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const student = await prisma.student.findUnique({
      where: { userId: user.id },
      include: { teacher: { include: { user: true } } },
    });

    if (!student) return NextResponse.json({ reports: [], teacher: null });

    const reports = await prisma.report.findMany({
      where: { studentId: student.id },
      include: {
        teacher: { include: { user: true } },
        // Students only ever see public history: status changes and public
        // replies. Internal admin notes are filtered out here, not in the UI.
        events: {
          where: { isInternal: false },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({
      reports,
      teacher: student.teacher
        ? { id: student.teacher.id, name: student.teacher.user.name, email: student.teacher.user.email }
        : null,
    });
  } catch (error: any) {
    return NextResponse.json({ message: "Something went wrong. Please try again.", code: "INTERNAL_ERROR" }, { status: 500 });
  }
}

async function handlePOST(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== 'STUDENT') {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const { category, message } = await request.json();

    if (!message || !message.trim()) {
      return NextResponse.json({ message: 'Please describe the issue' }, { status: 400 });
    }

    const finalCategory = VALID_CATEGORIES.includes(category) ? category : 'Other';

    const student = await prisma.student.findUnique({
      where: { userId: user.id },
      include: { user: true, teacher: { include: { user: true } } },
    });

    if (!student) {
      return NextResponse.json({ message: 'Student profile not found' }, { status: 404 });
    }

    const report = await prisma.report.create({
      data: {
        studentId: student.id,
        teacherId: student.teacherId ?? null,
        category: finalCategory,
        message: message.trim(),
        // History starts with the submission itself so admins can see when
        // the report arrived even before the first triage action.
        events: {
          create: {
            actorUserId: user.id,
            actorName: student.user.name ?? "Student",
            kind: "created",
            content: message.trim(),
            isInternal: false,
          },
        },
      },
      include: { teacher: { include: { user: true } } },
    });

    const adminEmail = process.env.ADMIN_EMAIL;
    if (adminEmail) {
      await sendReportSubmittedEmail({
        to: adminEmail,
        studentName: student.user.name,
        category: finalCategory,
        message: message.trim(),
        teacherName: student.teacher?.user.name ?? null,
      });
    }

    // Reports are triaged by people, so the admins are pinged the moment one
    // arrives — the bell works even when the email service is not configured.
    // The assigned teacher is told too, since a report will often concern them.
    await notifyAdmins({
      title: 'New report submitted',
      message: `${student.user.name} submitted a report: ${finalCategory}.`,
      type: 'warning',
      exceptUserId: user.id,
    });

    await notifyUsers({
      userIds: [student.teacher?.user.id ?? null],
      title: 'A student submitted a report',
      message: `${student.user.name} submitted a report (${finalCategory}).`,
      type: 'info',
      exceptUserId: user.id,
    });

    return NextResponse.json({ message: 'Your report has been submitted to the admin team.', report });
  } catch (error: any) {
    return NextResponse.json({ message: "Something went wrong. Please try again.", code: "INTERNAL_ERROR" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/student/reports", handleGET);
export const POST = withApiObservability("POST /api/student/reports", handlePOST);
