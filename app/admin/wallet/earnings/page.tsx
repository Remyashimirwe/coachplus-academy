import { requireAdmin } from "@/app/lib/dal";
import { guardWalletPage } from "@/app/lib/wallet-security";
import AdminEarningsForm from "../../components/AdminEarningsForm";

export const dynamic = "force-dynamic";

export default async function AdminWalletEarningsPage() {
  const user = await requireAdmin();
  await guardWalletPage(user.id, "/admin/wallet");
  return <AdminEarningsForm />;
}
