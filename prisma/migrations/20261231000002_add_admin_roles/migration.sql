-- Granular administrative roles for the web admin console.
-- Additive: adds enum values only; existing ADMIN users keep full access
-- (ADMIN is treated as SUPER_ADMIN everywhere).
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'SUPER_ADMIN';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'FINANCE_ADMIN';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'TEACHER_MANAGER';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'SUPPORT_ADMIN';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'CONTENT_ADMIN';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'ANALYST';
