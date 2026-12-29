"use client";

import { ReactNode } from "react";
import {
  FiCalendar,
  FiCheckSquare,
  FiDollarSign,
  FiHome,
  FiMessageCircle,
  FiSettings,
  FiUsers,
} from "react-icons/fi";
import AppShell, { type AppNavItem } from "@/app/components/AppShell";
import TeacherFiredBanner from "./TeacherFiredBanner";

const navItems: AppNavItem[] = [
  { id: "home", label: "Home", icon: FiHome, href: "/teacher", section: "Teach" },
  { id: "lessons", label: "Schedule", icon: FiCalendar, href: "/teacher/lessons", section: "Teach" },
  { id: "messages", label: "Messages", icon: FiMessageCircle, href: "/teacher/messages", section: "Teach" },
  { id: "students", label: "My students", shortLabel: "Students", icon: FiUsers, href: "/teacher/students", section: "Teach" },
  { id: "wallet", label: "Wallet", shortLabel: "Earnings", icon: FiDollarSign, href: "/teacher/wallet", section: "Earnings" },
  { id: "attendance", label: "My attendance", shortLabel: "Attendance", icon: FiCheckSquare, href: "/teacher/attendance", section: "Earnings" },
  { id: "settings", label: "Profile & settings", shortLabel: "Profile", icon: FiSettings, href: "/teacher/settings", section: "Account" },
];

export default function TeacherShell({
  children,
  user,
}: {
  children: ReactNode;
  user: { name: string; role: string; email: string; image?: string | null };
}) {
  return (
    <AppShell user={user} navItems={navItems} workspaceLabel="Teacher dashboard">
      <TeacherFiredBanner />
      {children}
    </AppShell>
  );
}
