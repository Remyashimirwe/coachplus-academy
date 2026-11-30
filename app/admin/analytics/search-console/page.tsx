import { requireAdmin } from "@/app/lib/dal";
import SearchConsoleDashboard from "./SearchConsoleDashboard";

export const dynamic = "force-dynamic";

export default async function SearchConsolePage() {
  await requireAdmin();
  return <SearchConsoleDashboard />;
}
