import { redirect } from "next/navigation";
import { requireTeacher } from "@/app/lib/dal";
import { getWalletSecurityState } from "@/app/lib/wallet-security";
import WalletUnlockForm from "@/app/components/wallet/WalletUnlockForm";
import { countWalletCredentials } from "@/app/lib/wallet-webauthn";

export const dynamic = "force-dynamic";

export default async function TeacherWalletUnlockPage() {
  const user = await requireTeacher();
  const [state, credentialCount] = await Promise.all([
    getWalletSecurityState(user.id),
    countWalletCredentials(user.id),
  ]);
  if (!state.configured) redirect("/teacher/wallet/security?setup=1");

  return (
    <WalletUnlockForm
      basePath="/teacher/wallet"
      nextPath="/teacher/wallet"
      lockedOutUntil={state.lockedOutUntil}
      hasBiometric={credentialCount > 0}
    />
  );
}
