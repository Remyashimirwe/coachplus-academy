"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  FiGrid,
  FiBook,
  FiUsers,
  FiMessageSquare,
  FiSettings,
  FiUserPlus,
  FiUserCheck,
  FiCalendar,
  FiFlag,
  FiFileText,
  FiDollarSign,
  FiRefreshCw,
  FiCreditCard,
  FiLayers,
  FiTrendingUp,
  FiPercent,
  FiPieChart,
} from "react-icons/fi";
import DashboardLayout from "@/app/components/DashboardLayout";
import { hasAdminPermission, type AdminPermission } from "@/app/lib/admin-permissions";

const PAGE_PERMISSIONS: Record<string, AdminPermission> = {
  "/admin": "admin.access",
  "/admin/users/add": "users.manage",
  "/admin/users/assign": "users.manage",
  "/admin/attendance": "students.view",
  "/admin/wallet": "finance.view",
  "/admin/programs": "admin.access",
  "/admin/requests": "requests.view",
  "/admin/teachers": "applications.manage",
  "/admin/approved-teachers": "teachers.manage",
  "/admin/refunds": "refunds.view",
  "/admin/subscriptions": "finance.view",
  "/admin/bookings": "students.view",
  "/admin/credits": "credits.view",
  "/admin/payments": "finance.view",
  "/admin/earnings": "finance.view",
  "/admin/withdrawals": "finance.view",
  "/admin/commissions": "finance.view",
  "/admin/finance": "finance.view",
  "/admin/insights": "analytics.view",
  "/admin/audit": "audit.view",
  "/admin/reports": "reports.view",
  "/admin/terms": "content.manage",
  "/admin/settings": "settings.manage",
};

const baseNavItems = [
  { id: "overview", label: "Overview", icon: FiGrid, href: "/admin" },
  { id: "users-add", label: "Invite User", icon: FiUserPlus, href: "/admin/users/add" },
  { id: "users-assign", label: "Assign Student", icon: FiUserCheck, href: "/admin/users/assign" },
  { id: "attendance", label: "View Attendance", icon: FiCalendar, href: "/admin/attendance" },
  { id: "wallet", label: "Wallet Management", icon: FiDollarSign, href: "/admin/wallet" },
  { id: "programs", label: "Manage Learning", icon: FiBook, href: "/admin/programs" },
  { id: "requests", label: "Teacher Requests", icon: FiMessageSquare, href: "/admin/requests" },
  { id: "teachers", label: "Teacher Applications", icon: FiUsers, href: "/admin/teachers" },
  { id: "approved-teachers", label: "Approved Teachers", icon: FiUserCheck, href: "/admin/approved-teachers" },
  { id: "refunds", label: "Refunds", icon: FiRefreshCw, href: "/admin/refunds" },
  { id: "subscriptions", label: "Subscriptions", icon: FiLayers, href: "/admin/subscriptions" },
  { id: "bookings", label: "Bookings & Lessons", icon: FiCalendar, href: "/admin/bookings" },
  { id: "credits", label: "Lesson Credits", icon: FiCreditCard, href: "/admin/credits" },
  { id: "payments", label: "Payments", icon: FiDollarSign, href: "/admin/payments" },
  { id: "earnings", label: "Teacher Earnings", icon: FiTrendingUp, href: "/admin/earnings" },
  { id: "withdrawals", label: "Withdrawals", icon: FiPercent, href: "/admin/withdrawals" },
  { id: "commissions", label: "Commissions", icon: FiPercent, href: "/admin/commissions" },
  { id: "finance", label: "Financial Report", icon: FiPieChart, href: "/admin/finance" },
  { id: "reports", label: "Student Reports", icon: FiFlag, href: "/admin/reports" },
  { id: "insights", label: "Reports & Analytics", icon: FiTrendingUp, href: "/admin/insights" },
  { id: "audit", label: "Audit Log", icon: FiFileText, href: "/admin/audit" },
  { id: "terms", label: "Terms & Agreement", icon: FiFileText, href: "/admin/terms" },
  { id: "settings", label: "Settings", icon: FiSettings, href: "/admin/settings" },
];

export default function AdminLayout({ children, user }: {
  children: React.ReactNode;
  user: { name: string; role: string; email: string; image?: string | null };
}) {
  const pathname = usePathname();
  const isLoginPage = pathname === "/admin/login";
  const [pendingCount, setPendingCount] = useState(0);
  const [pendingReports, setPendingReports] = useState(0);
  const [newRequestsCount, setNewRequestsCount] = useState(0);

  useEffect(() => {
    if (isLoginPage) return;
    let cancelled = false;
    async function loadPendingCounts() {
      try {
        const [appsRes, reportsRes, requestsRes] = await Promise.all([
          fetch("/api/admin/teacher-applications/pending-count"),
          fetch("/api/admin/reports/pending-count"),
          fetch("/api/admin/requests/new-count"),
        ]);
        if (appsRes.ok) {
          const data = await appsRes.json();
          if (!cancelled) setPendingCount(data.count || 0);
        }
        if (reportsRes.ok) {
          const data = await reportsRes.json();
          if (!cancelled) setPendingReports(data.count || 0);
        }
        if (requestsRes.ok) {
          const data = await requestsRes.json();
          if (!cancelled) setNewRequestsCount(data.count || 0);
        }
      } catch {
        // ignore, badge is a non-critical enhancement
      }
    }
    loadPendingCounts();
    const interval = setInterval(loadPendingCounts, 30000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isLoginPage, pathname]);

  if (isLoginPage) {
    return (
      <div className="min-h-screen bg-[#F8FAFC]">
        <main>
          {children}
        </main>
      </div>
    );
  }

  const navItems = baseNavItems
    .filter((item) => hasAdminPermission(user.role, PAGE_PERMISSIONS[item.href] ?? "admin.access"))
    .map((item) => {
      if (item.id === "teachers" && pendingCount > 0) return { ...item, badge: pendingCount };
      if (item.id === "reports" && pendingReports > 0) return { ...item, badge: pendingReports };
      if (item.id === "requests" && newRequestsCount > 0) return { ...item, badge: newRequestsCount };
      return item;
    });

  const currentNavItem = navItems.find(item => item.href === pathname)
    ?? navItems.find(item => item.href !== "/admin" && pathname.startsWith(`${item.href}/`));
  const title = currentNavItem ? currentNavItem.label : "Admin Dashboard";

  return (
    <DashboardLayout
      navItems={navItems}
      user={user}
      title={title}
    >
      {children}
    </DashboardLayout>
  );
}
