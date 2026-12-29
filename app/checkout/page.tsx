import Link from "next/link";
import { requireStudent } from "@/app/lib/dal";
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
    <main className="min-h-screen bg-[#f8f7fb] pb-16 text-[#16121A]">
      <header className="border-b border-slate-100 bg-white">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <img src="/festive.png" alt="CoachPlus Academy" className="size-9 object-contain" />
            <span className="text-lg font-bold tracking-[-0.04em]">
              CoachPlus <span className="text-[#E91E63]">Academy</span>
            </span>
          </Link>
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
            Secure checkout
          </span>
        </div>
      </header>
      <CheckoutClient teacherId={teacherId || ""} studentName={user.name || "Student"} />
    </main>
  );
}
