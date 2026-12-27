import { prisma } from "@/app/lib/db";
import { getWalletCurrency } from "@/app/lib/wallet-money";

export const INSIGHT_TYPES = [
  "platform",
  "revenue",
  "subscriptions",
  "teachers",
  "students",
  "bookings",
  "refunds",
  "withdrawals",
] as const;
export type InsightType = (typeof INSIGHT_TYPES)[number];

export function isInsightType(value: string | null | undefined): value is InsightType {
  return (INSIGHT_TYPES as readonly string[]).includes(value ?? "");
}

export class AdminReportingError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = "AdminReportingError";
  }
}

export interface InsightResult {
  type: InsightType;
  generatedAt: string;
  columns: string[];
  rows: Array<Record<string, string | number | null>>;
  summary: Array<{ label: string; value: string | number }>;
}

function monthKey(date: Date) {
  return date.toISOString().slice(0, 7);
}

function str(value: bigint | null | undefined) {
  return (value ?? BigInt(0)).toString();
}

function iso(value: Date | null | undefined) {
  return value ? value.toISOString() : "";
}

function lastMonths(count: number) {
  const now = new Date();
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    keys.push(d.toISOString().slice(0, 7));
  }
  return keys;
}

async function buildPlatform(): Promise<InsightResult> {
  const currency = getWalletCurrency();
  const since = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);
  const [users, bookings, deposits, refunds, activeSubs, credits] = await Promise.all([
    prisma.user.findMany({ select: { role: true, createdAt: true } }),
    prisma.booking.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true, status: true } }),
    prisma.walletTransaction.findMany({
      where: { type: "PLATFORM_DEPOSIT", status: "SUCCESSFUL" },
      select: { createdAt: true, amount: true },
    }),
    prisma.refundRequest.aggregate({ where: { status: "completed" }, _sum: { amount: true } }),
    prisma.subscription.count({ where: { status: "active" } }),
    prisma.lessonCreditAccount.aggregate({ _sum: { balance: true } }),
  ]);

  const months = lastMonths(6);
  const table = new Map(months.map((m) => [m, { month: m, newUsers: 0, newStudents: 0, newTeachers: 0, bookings: 0, depositsCollected: BigInt(0) }]));
  for (const user of users) {
    const row = table.get(monthKey(user.createdAt));
    if (!row) continue;
    row.newUsers += 1;
    if (user.role === "STUDENT") row.newStudents += 1;
    if (user.role === "TEACHER") row.newTeachers += 1;
  }
  for (const booking of bookings) {
    const row = table.get(monthKey(booking.createdAt));
    if (row) row.bookings += 1;
  }
  for (const deposit of deposits) {
    const row = table.get(monthKey(deposit.createdAt));
    if (row) row.depositsCollected += deposit.amount;
  }
  const byRole = (role: string) => users.filter((u) => u.role === role).length;
  return {
    type: "platform",
    generatedAt: new Date().toISOString(),
    columns: ["month", "newUsers", "newStudents", "newTeachers", "bookings", "depositsCollected"],
    rows: [...table.values()].map((row) => ({ ...row, depositsCollected: row.depositsCollected.toString() })),
    summary: [
      { label: "Total users", value: users.length },
      { label: "Students", value: byRole("STUDENT") },
      { label: "Teachers", value: byRole("TEACHER") },
      { label: "Admin accounts", value: users.filter((u) => ["ADMIN", "SUPER_ADMIN", "FINANCE_ADMIN", "TEACHER_MANAGER", "SUPPORT_ADMIN", "CONTENT_ADMIN", "ANALYST"].includes(u.role)).length },
      { label: `Deposits collected (${currency})`, value: str(deposits.reduce((sum, d) => sum + d.amount, BigInt(0))) },
      { label: `Refunds paid (${currency})`, value: str(refunds._sum.amount) },
      { label: "Active subscriptions", value: activeSubs },
      { label: "Outstanding lesson credits", value: credits._sum.balance ?? 0 },
    ],
  };
}

async function buildRevenue(): Promise<InsightResult> {
  const currency = getWalletCurrency();
  const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
  const [deposits, refunds, cycles] = await Promise.all([
    prisma.walletTransaction.findMany({
      where: { type: "PLATFORM_DEPOSIT", status: "SUCCESSFUL", createdAt: { gte: since } },
      select: { createdAt: true, amount: true, netAmount: true, developerCommissionAmount: true },
    }),
    prisma.refundRequest.findMany({
      where: { status: "completed", createdAt: { gte: since } },
      select: { createdAt: true, amount: true },
    }),
    prisma.subscriptionCycle.findMany({
      where: { status: "paid", createdAt: { gte: since } },
      select: { createdAt: true, amountPaid: true },
    }),
  ]);
  const months = lastMonths(12);
  const table = new Map(months.map((m) => [m, {
    month: m, depositCount: 0, depositsCollected: BigInt(0), commissionCollected: BigInt(0),
    netDeposits: BigInt(0), subscriptionPayments: BigInt(0), refundsPaid: BigInt(0),
  }]));
  let totalDeposits = BigInt(0);
  let totalCommission = BigInt(0);
  let totalNet = BigInt(0);
  let totalSubs = BigInt(0);
  let totalRefunds = BigInt(0);
  for (const d of deposits) {
    totalDeposits += d.amount; totalCommission += d.developerCommissionAmount; totalNet += d.netAmount;
    const row = table.get(monthKey(d.createdAt));
    if (row) {
      row.depositCount += 1; row.depositsCollected += d.amount;
      row.commissionCollected += d.developerCommissionAmount; row.netDeposits += d.netAmount;
    }
  }
  for (const c of cycles) {
    totalSubs += c.amountPaid;
    const row = table.get(monthKey(c.createdAt));
    if (row) row.subscriptionPayments += c.amountPaid;
  }
  for (const r of refunds) {
    totalRefunds += r.amount;
    const row = table.get(monthKey(r.createdAt));
    if (row) row.refundsPaid += r.amount;
  }
  return {
    type: "revenue",
    generatedAt: new Date().toISOString(),
    columns: ["month", "depositCount", "depositsCollected", "commissionCollected", "netDeposits", "subscriptionPayments", "refundsPaid"],
    rows: [...table.values()].map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === "bigint" ? v.toString() : v]))),
    summary: [
      { label: `Deposits collected (${currency})`, value: str(totalDeposits) },
      { label: `Developer commission (${currency})`, value: str(totalCommission) },
      { label: `Net deposits after fees (${currency})`, value: str(totalNet) },
      { label: `Subscription payments (${currency})`, value: str(totalSubs) },
      { label: `Refunds paid (${currency})`, value: str(totalRefunds) },
    ],
  };
}

async function buildSubscriptions(): Promise<InsightResult> {
  const subs = await prisma.subscription.findMany({
    include: {
      student: { include: { user: { select: { name: true, email: true } } } },
      teacher: { include: { user: { select: { name: true } } } },
      cycles: { orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  const counts: Record<string, number> = {};
  for (const s of subs) counts[s.status] = (counts[s.status] ?? 0) + 1;
  return {
    type: "subscriptions",
    generatedAt: new Date().toISOString(),
    columns: ["id", "student", "studentEmail", "teacher", "status", "weeklyLessons", "pricePerPeriod", "currency", "credits", "latestCycleStatus", "latestCycleAmount", "nextBillingAt", "createdAt"],
    rows: subs.map((s) => ({
      id: s.id,
      student: s.student.user.name ?? "Student",
      studentEmail: s.student.user.email,
      teacher: s.teacher.user.name ?? "Teacher",
      status: s.status,
      weeklyLessons: s.weeklyLessons,
      pricePerPeriod: s.pricePerPeriod.toString(),
      currency: s.currency,
      credits: s.credits,
      latestCycleStatus: s.cycles[0]?.status ?? "",
      latestCycleAmount: (s.cycles[0]?.amountPaid ?? BigInt(0)).toString(),
      nextBillingAt: iso(s.nextBillingAt),
      createdAt: iso(s.createdAt),
    })),
    summary: [
      { label: "Total subscriptions", value: subs.length },
      ...Object.entries(counts).map(([status, count]) => ({ label: `Status: ${status}`, value: count })),
    ],
  };
}

async function buildTeachers(): Promise<InsightResult> {
  const teachers = await prisma.teacher.findMany({
    include: {
      user: { select: { name: true, email: true } },
      wallet: true,
      tutorProfile: { select: { rating: true, reviewCount: true } },
      _count: { select: { students: true, courses: true, bookingsAsTeacher: true } },
    },
    orderBy: { id: "asc" },
  });
  const bookingGroups = await prisma.booking.groupBy({
    by: ["teacherId", "status"],
    _count: { _all: true },
  });
  const statusFor = (teacherId: number, status: string) =>
    bookingGroups.find((g) => g.teacherId === teacherId && g.status === status)?._count._all ?? 0;
  let totalEarned = BigInt(0);
  let totalPending = BigInt(0);
  const rows = teachers.map((t) => {
    const earned = t.wallet?.totalEarned ?? BigInt(0);
    const pending = t.wallet?.pendingBalance ?? BigInt(0);
    totalEarned += earned;
    totalPending += pending;
    return {
      teacherId: t.id,
      name: t.user.name ?? "Teacher",
      email: t.user.email,
      status: t.isFired ? "fired" : "active",
      students: t._count.students,
      courses: t._count.courses,
      totalBookings: t._count.bookingsAsTeacher,
      completedBookings: statusFor(t.id, "completed"),
      upcomingBookings: statusFor(t.id, "pending") + statusFor(t.id, "confirmed"),
      cancelledBookings: statusFor(t.id, "cancelled"),
      rating: t.tutorProfile?.rating ? Number(t.tutorProfile.rating) : null,
      reviews: t.tutorProfile?.reviewCount ?? 0,
      availableBalance: str(t.wallet?.availableBalance),
      pendingBalance: str(pending),
      totalEarned: str(earned),
      totalWithdrawn: str(t.wallet?.totalWithdrawn),
    };
  });
  return {
    type: "teachers",
    generatedAt: new Date().toISOString(),
    columns: ["teacherId", "name", "email", "status", "students", "courses", "totalBookings", "completedBookings", "upcomingBookings", "cancelledBookings", "rating", "reviews", "availableBalance", "pendingBalance", "totalEarned", "totalWithdrawn"],
    rows,
    summary: [
      { label: "Teachers", value: teachers.length },
      { label: "Active teachers", value: teachers.filter((t) => !t.isFired).length },
      { label: "Released earnings (all time)", value: str(totalEarned) },
      { label: "Held / pending earnings", value: str(totalPending) },
    ],
  };
}

async function buildStudents(): Promise<InsightResult> {
  const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
  const [students, bookings, enrollments] = await Promise.all([
    prisma.student.findMany({ select: { user: { select: { createdAt: true } } } }),
    prisma.booking.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
    prisma.courseEnrollment.findMany({ where: { enrolledAt: { gte: since } }, select: { enrolledAt: true } }),
  ]);
  const months = lastMonths(12);
  const table = new Map(months.map((m) => [m, { month: m, newStudents: 0, bookings: 0, enrollments: 0 }]));
  for (const s of students) {
    const row = table.get(monthKey(s.user.createdAt));
    if (row) row.newStudents += 1;
  }
  for (const b of bookings) {
    const row = table.get(monthKey(b.createdAt));
    if (row) row.bookings += 1;
  }
  for (const e of enrollments) {
    const row = table.get(monthKey(e.enrolledAt));
    if (row) row.enrollments += 1;
  }
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  return {
    type: "students",
    generatedAt: new Date().toISOString(),
    columns: ["month", "newStudents", "bookings", "enrollments"],
    rows: [...table.values()],
    summary: [
      { label: "Total students", value: students.length },
      { label: "New students (30 days)", value: students.filter((s) => s.user.createdAt.getTime() >= thirtyDaysAgo).length },
      { label: "Bookings (12 months)", value: bookings.length },
      { label: "Course enrollments (12 months)", value: enrollments.length },
    ],
  };
}

async function buildBookings(): Promise<InsightResult> {
  const bookings = await prisma.booking.findMany({
    include: {
      student: { include: { user: { select: { name: true } } } },
      teacher: { include: { user: { select: { name: true } } } },
      walletTransactions: {
        where: { type: "PLATFORM_DEPOSIT" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { status: true },
      },
    },
    orderBy: { scheduledAt: "desc" },
    take: 1000,
  });
  const counts: Record<string, number> = {};
  let totalValue = BigInt(0);
  for (const b of bookings) {
    counts[b.status] = (counts[b.status] ?? 0) + 1;
    totalValue += b.price;
  }
  return {
    type: "bookings",
    generatedAt: new Date().toISOString(),
    columns: ["id", "scheduledAt", "student", "teacher", "subject", "lessonType", "status", "paymentStatus", "price", "currency", "durationMinutes", "deliveryMode", "createdAt"],
    rows: bookings.map((b) => ({
      id: b.id,
      scheduledAt: iso(b.scheduledAt),
      student: b.student.user.name ?? "Student",
      teacher: b.teacher.user.name ?? "Teacher",
      subject: b.subject,
      lessonType: b.lessonType,
      status: b.status,
      paymentStatus: b.walletTransactions[0]?.status ?? "",
      price: b.price.toString(),
      currency: b.currency,
      durationMinutes: b.durationMinutes,
      deliveryMode: b.deliveryMode,
      createdAt: iso(b.createdAt),
    })),
    summary: [
      { label: "Total bookings shown", value: bookings.length },
      ...Object.entries(counts).map(([status, count]) => ({ label: `Status: ${status}`, value: count })),
      { label: "Total lesson value", value: str(totalValue) },
    ],
  };
}

async function buildRefunds(): Promise<InsightResult> {
  const refunds = await prisma.refundRequest.findMany({
    include: {
      events: { select: { action: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 1000,
  });
  const studentIds = [...new Set(refunds.map((r) => r.studentId))];
  const bookingIds = [...new Set(refunds.map((r) => r.bookingId))];
  const [students, bookings] = await Promise.all([
    studentIds.length ? prisma.student.findMany({ where: { id: { in: studentIds } }, select: { id: true, user: { select: { name: true, email: true } } } }) : [],
    bookingIds.length ? prisma.booking.findMany({ where: { id: { in: bookingIds } }, select: { id: true, subject: true } }) : [],
  ]);
  const studentById = new Map(students.map((s) => [s.id, s.user]));
  const bookingById = new Map(bookings.map((b) => [b.id, b]));
  const counts: Record<string, { count: number; amount: bigint }> = {};
  for (const r of refunds) {
    const entry = counts[r.status] ?? { count: 0, amount: BigInt(0) };
    entry.count += 1;
    entry.amount += r.amount;
    counts[r.status] = entry;
  }
  return {
    type: "refunds",
    generatedAt: new Date().toISOString(),
    columns: ["id", "createdAt", "student", "studentEmail", "bookingId", "subject", "amount", "currency", "status", "reason", "decisionNote", "pawaRefundId", "providerTransactionId", "pawaStatus", "completedAt", "eventCount"],
    rows: refunds.map((r) => ({
      id: r.id,
      createdAt: iso(r.createdAt),
      student: studentById.get(r.studentId)?.name ?? "Student",
      studentEmail: studentById.get(r.studentId)?.email ?? "",
      bookingId: r.bookingId,
      subject: bookingById.get(r.bookingId)?.subject ?? "",
      amount: r.amount.toString(),
      currency: r.currency,
      status: r.status,
      reason: r.reason,
      decisionNote: r.decisionNote,
      pawaRefundId: r.pawaRefundId ?? "",
      providerTransactionId: r.providerTransactionId ?? "",
      pawaStatus: r.pawaStatus ?? "",
      completedAt: iso(r.completedAt),
      eventCount: r.events.length,
    })),
    summary: [
      { label: "Total refund requests", value: refunds.length },
      ...Object.entries(counts).flatMap(([status, entry]) => [
        { label: `Refunds ${status} (count)`, value: entry.count },
        { label: `Refunds ${status} (amount)`, value: entry.amount.toString() },
      ]),
    ],
  };
}

async function buildWithdrawals(): Promise<InsightResult> {
  const withdrawals = await prisma.walletTransaction.findMany({
    where: { type: "TEACHER_WITHDRAWAL" },
    include: { teacher: { include: { user: { select: { name: true, email: true } } } } },
    orderBy: { createdAt: "desc" },
    take: 1000,
  });
  const counts: Record<string, { count: number; amount: bigint }> = {};
  for (const w of withdrawals) {
    const entry = counts[w.status] ?? { count: 0, amount: BigInt(0) };
    entry.count += 1;
    entry.amount += w.amount;
    counts[w.status] = entry;
  }
  return {
    type: "withdrawals",
    generatedAt: new Date().toISOString(),
    columns: ["id", "createdAt", "completedAt", "teacher", "teacherEmail", "amount", "netAmount", "currency", "status", "provider", "phoneNumber", "pawaPayId", "providerTransactionId", "pawaPayStatus", "description"],
    rows: withdrawals.map((w) => ({
      id: w.id,
      createdAt: iso(w.createdAt),
      completedAt: iso(w.completedAt),
      teacher: w.teacher?.user.name ?? "",
      teacherEmail: w.teacher?.user.email ?? "",
      amount: w.amount.toString(),
      netAmount: w.netAmount.toString(),
      currency: w.currency,
      status: w.status,
      provider: w.provider ?? "",
      phoneNumber: w.phoneNumber ?? "",
      pawaPayId: w.pawaPayId ?? "",
      providerTransactionId: w.providerTransactionId ?? "",
      pawaPayStatus: w.pawaPayStatus ?? "",
      description: w.description ?? "",
    })),
    summary: [
      { label: "Total withdrawal transactions", value: withdrawals.length },
      ...Object.entries(counts).flatMap(([status, entry]) => [
        { label: `Withdrawals ${status} (count)`, value: entry.count },
        { label: `Withdrawals ${status} (amount)`, value: entry.amount.toString() },
      ]),
    ],
  };
}

export async function buildInsight(type: InsightType): Promise<InsightResult> {
  switch (type) {
    case "platform": return buildPlatform();
    case "revenue": return buildRevenue();
    case "subscriptions": return buildSubscriptions();
    case "teachers": return buildTeachers();
    case "students": return buildStudents();
    case "bookings": return buildBookings();
    case "refunds": return buildRefunds();
    case "withdrawals": return buildWithdrawals();
    default:
      throw new AdminReportingError("Unknown report type.", 400);
  }
}

export async function listAuditEntries(input?: { limit?: number; actor?: string; action?: string }) {
  const take = Math.min(Math.max(Math.trunc(input?.limit ?? 100) || 100, 1), 500);
  const actor = input?.actor?.trim();
  const action = input?.action?.trim();
  return prisma.adminActivity.findMany({
    where: {
      ...(actor ? { actorName: { contains: actor, mode: "insensitive" } } : {}),
      ...(action ? { action: { contains: action, mode: "insensitive" } } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
  });
}
