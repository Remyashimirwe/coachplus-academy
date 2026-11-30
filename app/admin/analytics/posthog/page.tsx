import { requireAdmin } from "@/app/lib/dal";
import PostHogDashboard from "./PostHogDashboard";

export const dynamic = "force-dynamic";

export default async function PostHogPage() {
  await requireAdmin();
  return <PostHogDashboard />;
}
