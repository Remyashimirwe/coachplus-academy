import { requireAdmin } from "@/app/lib/dal";
import WalletSecuritySettingsPage from "@/app/components/wallet/WalletSecuritySettingsPage";

export const dynamic = "force-dynamic";

export default async function AdminWalletSecurityPage() {
  const user = await requireAdmin();
  return <WalletSecuritySettingsPage userId={user.id} basePath="/admin/wallet" section="overview" />;
}
