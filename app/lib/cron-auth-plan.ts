/**
 * Decides whether a cron request may run. Pure so the rule can be tested.
 *
 * - A matching `Authorization: Bearer <CRON_SECRET>` is always allowed.
 * - The `x-vercel-cron` header is only trusted when the app is actually running
 *   on Vercel (`VERCEL=1`); on Railway or any other host it is just a
 *   client-supplied header and must not authorise anything.
 * - An admin session is allowed for manual runs.
 */
export function isCronRequestAllowed(input: {
  secret: string | undefined;
  authorization: string;
  vercelCronHeader: string | null;
  onVercel: boolean;
  isAdmin: boolean;
}) {
  const secret = input.secret?.trim();
  if (secret && input.authorization === `Bearer ${secret}`) return true;
  if (input.onVercel && input.vercelCronHeader === "1") return true;
  return input.isAdmin;
}
