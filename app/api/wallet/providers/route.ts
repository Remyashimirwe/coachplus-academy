import { withApiObservability } from "@/app/lib/api-observability";
import { hasAdminPermission } from "@/app/lib/admin-permissions";
import { getUserFromRequest } from "@/app/lib/auth";
import { getPawaProviders, PawaPayError } from "@/app/lib/pawapay";
import { currencyDecimalPlaces, getWalletCurrency } from "@/app/lib/wallet-money";
import { NextResponse } from "next/server";

async function handleGET(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || (!hasAdminPermission(user.role, "finance.manage") && user.role !== "TEACHER")) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const currency = getWalletCurrency();
  const country = process.env.PAWAPAY_COUNTRY?.trim().toUpperCase() || "RWA";
  if (!process.env.PAWAPAY_API_TOKEN?.trim()) {
    return NextResponse.json({ configured: false, country, currency, decimalPlaces: currencyDecimalPlaces(currency), providers: [] });
  }

  try {
    const providers = await getPawaProviders();
    return NextResponse.json({ configured: true, country, currency, decimalPlaces: currencyDecimalPlaces(currency), providers });
  } catch (error) {
    if (error instanceof PawaPayError) {
      return NextResponse.json({ message: error.message }, { status: error.httpStatus ?? 503 });
    }
    return NextResponse.json({ message: "Unable to load payment providers." }, { status: 503 });
  }
}

export const GET = withApiObservability("GET /api/wallet/providers", handleGET);