import WalletSecuritySettingsPage from "@/app/components/wallet/WalletSecuritySettingsPage";
import { requireTeacher } from "@/app/lib/dal";

export const dynamic = "force-dynamic";

export default async function TeacherWalletBiometricsPage() {
  const user = await requireTeacher();
  return <WalletSecuritySettingsPage userId={user.id} basePath="/teacher/wallet" section="biometrics" />;
}