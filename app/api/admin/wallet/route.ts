import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { getUserFromRequest } from "@/app/lib/auth";
import { prisma } from "@/app/lib/db";
import { getAdminWalletDashboard, getWalletErrorResponse } from "@/app/lib/wallet-service";
import { requireWalletAccess } from "@/app/lib/wallet-security";
import { NextResponse } from "next/server";

async function handleGET(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  // The Flutter admin app has no wallet passcode flow (passcode setup/unlock
  // stays on the web admin). A Bearer JWT is therefore allowed to read the
  // wallet dashboard — read-only — while browser-session reads and every
  // wallet mutation (PUT, deposits, earnings, withdrawal review) still require
  // the passcode unlock cookie.
  const isMobileBearer = /^bearer\s+/i.test(request.headers.get("authorization") ?? "");
  if (!isMobileBearer) {
    const locked = await requireWalletAccess(user.id, request);
    if (locked) return locked;
  }

  try {
    const cursor = new URL(request.url).searchParams.get("cursor") || undefined;
    return NextResponse.json(await getAdminWalletDashboard(cursor));
  } catch (error) {
    const result = getWalletErrorResponse(error);
    return NextResponse.json({ message: result.message }, { status: result.status });
  }
}

async function handlePUT(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  const locked = await requireWalletAccess(user.id, request);
  if (locked) return locked;

  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ message: "Invalid wallet settings." }, { status: 400 });
    }
    if ("depositCommissionPercent" in body || "withdrawalCommissionPercent" in body) {
      return NextResponse.json({ message: "Commission rates are controlled by system configuration." }, { status: 400 });
    }
    if (typeof body.manualWithdrawalApproval !== "boolean") {
      return NextResponse.json({ message: "Choose whether withdrawals require manual approval." }, { status: 400 });
    }
    await prisma.setting.upsert({
      where: { key: "wallet_manual_withdrawal_approval" },
      update: { value: String(body.manualWithdrawalApproval) },
      create: { key: "wallet_manual_withdrawal_approval", value: String(body.manualWithdrawalApproval) },
    });
    return NextResponse.json({ message: "Wallet settings saved." });
  } catch (error) {
    const result = getWalletErrorResponse(error);
    return NextResponse.json({ message: result.message }, { status: result.status });
  }
}

export const GET = withApiObservability("GET /api/admin/wallet", handleGET);
export const PUT = withApiObservability("PUT /api/admin/wallet", handlePUT);