import TutorDirectory from "@/app/components/TutorDirectory";

export default function StudentFindTutorPage() {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#E91E63]">
            Find a tutor
          </p>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-slate-500">
            Browse verified coaches, compare prices and message a tutor without leaving your dashboard.
          </p>
        </div>
      </div>
      <div className="rounded-2xl border border-[#F1E4EA] bg-white p-4 sm:p-6">
        <TutorDirectory embedded profileBasePath="/student/tutors" />
      </div>
    </div>
  );
}
