"use client";

import { ReactNode } from "react";
import {
  FiCalendar,
  FiFlag,
  FiHome,
  FiMessageCircle,
  FiSearch,
  FiSettings,
  FiCheckSquare,
  FiCreditCard,
} from "react-icons/fi";
import AppShell, { type AppNavItem } from "@/app/components/AppShell";

const navItems: AppNavItem[] = [
  { id: "home", label: "Home", icon: FiHome, href: "/student", section: "Learn" },
  {
    id: "tutors",
    label: "Find a tutor",
    icon: FiSearch,
    href: "/student/find-tutor",
    section: "Learn",
    aliases: ["/student/tutors"],
  },
  {
    id: "lessons",
    label: "Schedule",
    icon: FiCalendar,
    href: "/student/lessons",
    section: "Learn",
    aliases: ["/checkout"],
  },
  { id: "messages", label: "Messages", icon: FiMessageCircle, href: "/student/messages", section: "Learn" },
  { id: "settings", label: "Profile & settings", shortLabel: "Profile", icon: FiSettings, href: "/student/settings", section: "Learn" },
  { id: "subscriptions", label: "My subscriptions", icon: FiCreditCard, href: "/student/subscriptions", section: "Account" },
  { id: "attendance", label: "Attendance", icon: FiCheckSquare, href: "/student/attendance", section: "Academy" },
  { id: "report", label: "Report a teacher", icon: FiFlag, href: "/student/report", section: "Academy" },
];

export default function StudentShell({
  children,
  user,
}: {
  children: ReactNode;
  user: { name: string; role: string; email: string; image?: string | null };
}) {
  return (
    <AppShell user={user} navItems={navItems} workspaceLabel="Student dashboard">
      {children}
    </AppShell>
  );
}
