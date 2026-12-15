import { requireAdmin } from "@/app/lib/dal";
import { guardWalletPage } from "@/app/lib/wallet-security";
import AdminDepositForm from "../../components/AdminDepositForm";

export const dynamic = "force-dynamic";

export default async function AdminWalletDepositPage() {
  const user = await requireAdmin();
  await guardWalletPage(user.id, "/admin/wallet");
  return <AdminDepositForm />;
}
