import { requireStudent } from "@/app/lib/dal";
import StudentShell from "../student/components/StudentShell";
import CheckoutClient from "./CheckoutClient";

export const dynamic = "force-dynamic";

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ teacherId?: string }>;
}) {
  const user = await requireStudent();
  const { teacherId } = await searchParams;

  return (
    <StudentShell
      user={{
        name: user.name || "Student",
        email: user.email || "",
        role: user.role || "STUDENT",
        image: (user as { image?: string | null }).image ?? null,
      }}
    >
      <CheckoutClient teacherId={teacherId || ""} studentName={user.name || "Student"} />
    </StudentShell>
  );
}
