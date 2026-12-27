/**
 * Granular admin permissions shared by the web admin, the API routes and the
 * request proxy. Pure and dependency-free so it can be unit tested directly.
 *
 * The legacy `ADMIN` role is equivalent to `SUPER_ADMIN` (full access).
 */

export const ADMIN_ROLES = [
  "SUPER_ADMIN",
  "FINANCE_ADMIN",
  "TEACHER_MANAGER",
  "SUPPORT_ADMIN",
  "CONTENT_ADMIN",
  "ANALYST",
] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_PERMISSIONS = [
  "admin.access",
  "analytics.view",
  "audit.view",
  "finance.view",
  "finance.manage",
  "refunds.view",
  "refunds.manage",
  "credits.view",
  "credits.adjust",
  "reports.view",
  "reports.manage",
  "requests.view",
  "requests.manage",
  "applications.manage",
  "teachers.manage",
  "students.view",
  "students.manage",
  "users.manage",
  "content.manage",
  "settings.manage",
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

const ALL: readonly AdminPermission[] = ADMIN_PERMISSIONS;

const ROLE_PERMISSIONS: Record<AdminRole, readonly AdminPermission[]> = {
  SUPER_ADMIN: ALL,
  FINANCE_ADMIN: [
    "admin.access",
    "analytics.view",
    "finance.view",
    "finance.manage",
    "credits.view",
    "credits.adjust",
    "refunds.view",
    "refunds.manage",
    "students.view",
  ],
  TEACHER_MANAGER: [
    "admin.access",
    "analytics.view",
    "applications.manage",
    "teachers.manage",
    "requests.view",
    "requests.manage",
    "students.view",
    "reports.view",
  ],
  SUPPORT_ADMIN: [
    "admin.access",
    "analytics.view",
    "reports.view",
    "reports.manage",
    "requests.view",
    "requests.manage",
    "students.view",
    "students.manage",
    "refunds.view",
    "credits.view",
  ],
  CONTENT_ADMIN: [
    "admin.access",
    "content.manage",
    "reports.view",
  ],
  ANALYST: [
    "admin.access",
    "analytics.view",
    "audit.view",
    "finance.view",
    "refunds.view",
    "credits.view",
    "reports.view",
    "requests.view",
    "students.view",
  ],
};

/** Maps any role string (including legacy ADMIN) to a normalized admin role, or null. */
export function normalizeAdminRole(role: string | null | undefined): AdminRole | null {
  const value = (role ?? "").trim().toUpperCase();
  if (value === "ADMIN") return "SUPER_ADMIN";
  return (ADMIN_ROLES as readonly string[]).includes(value) ? (value as AdminRole) : null;
}

export function isAdminRole(role: string | null | undefined): boolean {
  return normalizeAdminRole(role) !== null;
}

export function hasAdminPermission(role: string | null | undefined, permission: AdminPermission): boolean {
  const normalized = normalizeAdminRole(role);
  if (!normalized) return false;
  return ROLE_PERMISSIONS[normalized].includes(permission);
}

export function permissionsFor(role: string | null | undefined): readonly AdminPermission[] {
  const normalized = normalizeAdminRole(role);
  return normalized ? ROLE_PERMISSIONS[normalized] : [];
}

/**
 * Page-level permissions for the web admin. Checked in the proxy (server-side
 * redirect) and in AdminLayout (client navigation) as well as in the API so
 * hiding a sidebar link is never the only barrier.
 */
export const ADMIN_PAGE_PERMISSIONS: ReadonlyArray<{
  prefix: string;
  permission: AdminPermission;
}> = [
  { prefix: "/admin/users/add", permission: "users.manage" },
  { prefix: "/admin/users/assign", permission: "users.manage" },
  { prefix: "/admin/attendance", permission: "students.view" },
  { prefix: "/admin/wallet", permission: "finance.manage" },
  { prefix: "/admin/programs", permission: "content.manage" },
  { prefix: "/admin/requests", permission: "requests.view" },
  { prefix: "/admin/teachers", permission: "applications.manage" },
  { prefix: "/admin/approved-teachers", permission: "teachers.manage" },
  { prefix: "/admin/refunds", permission: "refunds.view" },
  { prefix: "/admin/subscriptions", permission: "finance.view" },
  { prefix: "/admin/bookings", permission: "students.view" },
  { prefix: "/admin/credits", permission: "credits.view" },
  { prefix: "/admin/payments", permission: "finance.view" },
  { prefix: "/admin/earnings", permission: "finance.view" },
  { prefix: "/admin/withdrawals", permission: "finance.view" },
  { prefix: "/admin/commissions", permission: "finance.view" },
  { prefix: "/admin/finance", permission: "finance.view" },
  { prefix: "/admin/insights", permission: "analytics.view" },
  { prefix: "/admin/audit", permission: "audit.view" },
  { prefix: "/admin/reports", permission: "reports.view" },
  { prefix: "/admin/terms", permission: "content.manage" },
  { prefix: "/admin/settings", permission: "settings.manage" },
  { prefix: "/admin/analytics", permission: "analytics.view" },
  { prefix: "/admin", permission: "admin.access" },
];

/**
 * Resolves the permission required to open an /admin page. Longest matching
 * prefix wins so nested routes inherit the right permission.
 */
export function requiredAdminPagePermission(pathname: string): AdminPermission {
  const withoutLocale = pathname.replace(/^\/(en|fr)(?=\/|$)/, "") || "/";
  const path = withoutLocale.length > 1 ? withoutLocale.replace(/\/+$/, "") : withoutLocale;
  let match: { prefix: string; permission: AdminPermission } = {
    prefix: "/admin",
    permission: "admin.access",
  };
  for (const entry of ADMIN_PAGE_PERMISSIONS) {
    if (path === entry.prefix || path.startsWith(`${entry.prefix}/`)) {
      if (entry.prefix.length >= match.prefix.length) {
        match = entry;
      }
    }
  }
  return match.permission;
}

/**
 * Resolves the permission required for an /api/admin/* request. Method-aware so
 * read-only roles (ANALYST, SUPPORT) cannot call mutating endpoints even on
 * resources they can view.
 */
export function requiredAdminPermission(pathname: string, method: string): AdminPermission {
  const path = pathname.replace(/\/+$/, "");
  const verb = method.toUpperCase();
  const isRead = verb === "GET" || verb === "HEAD";

  // Escalation path for any admin endpoint not explicitly mapped below.
  if (!path.startsWith("/api/admin")) return "admin.access";

  if (path.startsWith("/api/admin/wallet")) {
    return isRead ? "finance.view" : "finance.manage";
  }
  if (path.startsWith("/api/admin/finance")) return "finance.view";
  if (path.startsWith("/api/admin/insights")) return "analytics.view";
  if (path.startsWith("/api/admin/audit")) return "audit.view";
  if (path.startsWith("/api/admin/activity")) return "admin.access";
  if (path.startsWith("/api/admin/credits/legacy-review")) return "credits.view";
  if (path.startsWith("/api/admin/credits/adjust")) return "credits.adjust";
  if (path.startsWith("/api/admin/credits")) return isRead ? "credits.view" : "credits.adjust";
  if (path.startsWith("/api/admin/refunds")) {
    if (isRead) return "refunds.view";
    if (path.endsWith("/sync")) return "refunds.view";
    return "refunds.manage";
  }
  if (path.startsWith("/api/admin/reports")) return isRead ? "reports.view" : "reports.manage";
  if (path.startsWith("/api/admin/requests")) return isRead ? "requests.view" : "requests.manage";
  if (path.startsWith("/api/admin/teacher-applications")) return "applications.manage";
  if (path.startsWith("/api/admin/teachers")) return "teachers.manage";
  if (path.startsWith("/api/admin/students")) return isRead ? "students.view" : "students.manage";
  if (path.startsWith("/api/admin/users")) return isRead ? "students.view" : "users.manage";
  if (path.startsWith("/api/admin/learning")) return isRead ? "admin.access" : "content.manage";
  if (path.startsWith("/api/admin/terms")) return isRead ? "content.manage" : "content.manage";
  if (path.startsWith("/api/admin/settings")) return isRead ? "admin.access" : "settings.manage";
  if (path.startsWith("/api/admin/analytics")) return "analytics.view";
  if (path.startsWith("/api/admin/bulk-email")) return "users.manage";
  if (path.startsWith("/api/admin/cron")) return "settings.manage";
  return isRead ? "admin.access" : "settings.manage";
}
