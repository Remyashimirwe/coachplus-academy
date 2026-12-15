import { requireAdmin } from "@/app/lib/dal";
import { guardWalletPage } from "@/app/lib/wallet-security";
import AdminWalletDashboard from "../components/AdminWalletDashboard";

export const dynamic = "force-dynamic";

export default async function AdminWalletPage() {
  const user = await requireAdmin();
  await guardWalletPage(user.id, "/admin/wallet");
  return <AdminWalletDashboard />;
}
