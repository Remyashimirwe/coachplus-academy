import WalletSecuritySettingsPage from "@/app/components/wallet/WalletSecuritySettingsPage";
import { requireAdmin } from "@/app/lib/dal";

export const dynamic = "force-dynamic";

export default async function AdminWalletBiometricsPage() {
  const user = await requireAdmin();
  return <WalletSecuritySettingsPage userId={user.id} basePath="/admin/wallet" section="biometrics" />;
}