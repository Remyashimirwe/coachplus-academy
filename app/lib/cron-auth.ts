import { getUserFromRequest } from "@/app/lib/auth";
import { isCronRequestAllowed } from "@/app/lib/cron-auth-plan";
import { hasAdminPermission } from "@/app/lib/admin-permissions";

/** Authorises cron routes by CRON_SECRET, a real admin session, or (only on Vercel) its cron header. */
export async function isAuthorizedCronRequest(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const vercelCronHeader = request.headers.get("x-vercel-cron");
  const secret = process.env.CRON_SECRET?.trim();
  // Skip the session lookup when the request is already authorised.
  if (isCronRequestAllowed({
    secret,
    authorization,
    vercelCronHeader,
    onVercel: process.env.VERCEL === "1",
    isAdmin: false,
  })) {
    return true;
  }
  const user = await getUserFromRequest(request);
  return Boolean(user && hasAdminPermission(user.role, "settings.manage"));
}
