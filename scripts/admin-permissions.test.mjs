import assert from "node:assert/strict";
import test from "node:test";
import {
  hasAdminPermission,
  isAdminRole,
  normalizeAdminRole,
  permissionsFor,
  requiredAdminPagePermission,
  requiredAdminPermission,
} from "../app/lib/admin-permissions.ts";

test("legacy ADMIN maps to SUPER_ADMIN with full access", () => {
  assert.equal(normalizeAdminRole("ADMIN"), "SUPER_ADMIN");
  assert.equal(isAdminRole("ADMIN"), true);
  assert.equal(hasAdminPermission("ADMIN", "settings.manage"), true);
  assert.equal(permissionsFor("ADMIN").length, permissionsFor("SUPER_ADMIN").length);
});

test("non-admin and unknown roles have no admin access", () => {
  assert.equal(isAdminRole("STUDENT"), false);
  assert.equal(isAdminRole("TEACHER"), false);
  assert.equal(isAdminRole("SOMETHING"), false);
  assert.equal(hasAdminPermission("STUDENT", "finance.view"), false);
});

test("finance, analyst, support, teacher manager and content roles are separated", () => {
  assert.equal(hasAdminPermission("FINANCE_ADMIN", "finance.manage"), true);
  assert.equal(hasAdminPermission("FINANCE_ADMIN", "content.manage"), false);
  assert.equal(hasAdminPermission("ANALYST", "finance.view"), true);
  assert.equal(hasAdminPermission("ANALYST", "finance.manage"), false);
  assert.equal(hasAdminPermission("ANALYST", "credits.adjust"), false);
  assert.equal(hasAdminPermission("ANALYST", "audit.view"), true);
  assert.equal(hasAdminPermission("SUPPORT_ADMIN", "reports.manage"), true);
  assert.equal(hasAdminPermission("SUPPORT_ADMIN", "finance.view"), false);
  assert.equal(hasAdminPermission("TEACHER_MANAGER", "applications.manage"), true);
  assert.equal(hasAdminPermission("TEACHER_MANAGER", "refunds.manage"), false);
  assert.equal(hasAdminPermission("CONTENT_ADMIN", "content.manage"), true);
  assert.equal(hasAdminPermission("CONTENT_ADMIN", "finance.view"), false);
});

test("method-aware API permission mapping protects mutating routes", () => {
  assert.equal(requiredAdminPermission("/api/admin/wallet", "GET"), "finance.view");
  assert.equal(requiredAdminPermission("/api/admin/wallet", "PUT"), "finance.manage");
  assert.equal(requiredAdminPermission("/api/admin/credits", "GET"), "credits.view");
  assert.equal(requiredAdminPermission("/api/admin/credits/adjust", "POST"), "credits.adjust");
  assert.equal(requiredAdminPermission("/api/admin/refunds", "GET"), "refunds.view");
  assert.equal(requiredAdminPermission("/api/admin/refunds/4/decision", "POST"), "refunds.manage");
  assert.equal(requiredAdminPermission("/api/admin/refunds/4/sync", "POST"), "refunds.view");
  assert.equal(requiredAdminPermission("/api/admin/reports/2", "PATCH"), "reports.manage");
  assert.equal(requiredAdminPermission("/api/admin/learning", "GET"), "admin.access");
  assert.equal(requiredAdminPermission("/api/admin/learning", "POST"), "content.manage");
  assert.equal(requiredAdminPermission("/api/admin/insights/revenue", "GET"), "analytics.view");
  assert.equal(requiredAdminPermission("/api/admin/audit", "GET"), "audit.view");
  assert.equal(requiredAdminPermission("/api/admin/settings", "PUT"), "settings.manage");
});

test("page-level permission mapping matches the longest admin route prefix", () => {
  assert.equal(requiredAdminPagePermission("/admin"), "admin.access");
  assert.equal(requiredAdminPagePermission("/admin/settings"), "settings.manage");
  assert.equal(requiredAdminPagePermission("/admin/wallet/security"), "finance.manage");
  assert.equal(requiredAdminPagePermission("/admin/teachers/12"), "applications.manage");
  assert.equal(requiredAdminPagePermission("/admin/requests/9"), "requests.view");
  assert.equal(requiredAdminPagePermission("/admin/programs"), "content.manage");
  assert.equal(requiredAdminPagePermission("/admin/insights"), "analytics.view");
  assert.equal(requiredAdminPagePermission("/admin/audit"), "audit.view");
  assert.equal(requiredAdminPagePermission("/fr/admin/finance"), "finance.view");
  // A non-super admin lacks access to pages outside its permission set.
  assert.equal(hasAdminPermission("ANALYST", requiredAdminPagePermission("/admin/wallet")), false);
  assert.equal(hasAdminPermission("ANALYST", requiredAdminPagePermission("/admin/finance")), true);
  assert.equal(hasAdminPermission("SUPPORT_ADMIN", requiredAdminPagePermission("/admin/settings")), false);
  assert.equal(hasAdminPermission("CONTENT_ADMIN", requiredAdminPagePermission("/admin/programs")), true);
  assert.equal(hasAdminPermission("CONTENT_ADMIN", requiredAdminPagePermission("/admin/insights")), false);
});
