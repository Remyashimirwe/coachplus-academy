import Link from "next/link";
import TutorDirectory from "../components/TutorDirectory";
import { pageMetadata } from "../lib/seo";

export const metadata = pageMetadata({
  title: "Find Online & In-Person Tutors",
  description:
    "Browse verified tutors in Rwanda for English, mathematics, sciences, languages, exam preparation and more. Book a one-on-one trial lesson with Airtel Money or MTN Mobile Money.",
  path: "/tutors",
});

export default async function TutorsPage({
  searchParams,
}: {
  searchParams: Promise<{ program?: string; subject?: string; topic?: string }>;
}) {
  const params = await searchParams;
  return (
    <main className="min-h-screen bg-[#f8f7fb] pt-[72px] font-poppins">
      <div className="border-b border-slate-100 bg-white">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-6 lg:px-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#E91E63]">CoachPlus tutors</p>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              One-on-one lessons built around your goals, schedule and learning style.
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Link href="/programs" className="font-semibold text-slate-600 hover:text-[#21121f]">
              Browse programs
            </Link>
            <span className="text-slate-300">/</span>
            <Link href="/tutors" className="font-semibold text-[#E91E63] hover:underline">
              All tutors
            </Link>
          </div>
        </div>
      </div>
      <TutorDirectory
        initialProgram={params.program || ""}
        initialSubject={params.subject || ""}
        initialTopic={params.topic || ""}
      />
    </main>
  );
}
