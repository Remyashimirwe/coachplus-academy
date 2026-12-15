import { requireTeacher } from "@/app/lib/dal";
import { guardWalletPage } from "@/app/lib/wallet-security";
import TeacherWalletView from "./TeacherWalletView";

export const dynamic = "force-dynamic";

export default async function TeacherWalletPage() {
  const user = await requireTeacher();
  await guardWalletPage(user.id, "/teacher/wallet");
  return <TeacherWalletView />;
}
