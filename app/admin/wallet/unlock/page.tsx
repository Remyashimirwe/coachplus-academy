import { redirect } from "next/navigation";
import { requireAdmin } from "@/app/lib/dal";
import { getWalletSecurityState } from "@/app/lib/wallet-security";
import WalletUnlockForm from "@/app/components/wallet/WalletUnlockForm";
import { countWalletCredentials } from "@/app/lib/wallet-webauthn";

export const dynamic = "force-dynamic";

export default async function AdminWalletUnlockPage() {
  const user = await requireAdmin();
  const [state, credentialCount] = await Promise.all([
    getWalletSecurityState(user.id),
    countWalletCredentials(user.id),
  ]);
  if (!state.configured) redirect("/admin/wallet/security?setup=1");

  return (
    <WalletUnlockForm
      basePath="/admin/wallet"
      nextPath="/admin/wallet"
      lockedOutUntil={state.lockedOutUntil}
      hasBiometric={credentialCount > 0}
    />
  );
}
