import { requireTeacher } from "@/app/lib/dal";
import WalletSecuritySettingsPage from "@/app/components/wallet/WalletSecuritySettingsPage";

export const dynamic = "force-dynamic";

export default async function TeacherWalletSecurityPage() {
  const user = await requireTeacher();
  return <WalletSecuritySettingsPage userId={user.id} basePath="/teacher/wallet" section="overview" />;
}
