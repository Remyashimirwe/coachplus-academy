import { getCachedPrograms } from "@/app/lib/db";
import { isTeacherApplicationsOpen } from "@/app/lib/admin-settings";
import { getTeacherTerms } from "@/app/lib/teacherTermsServer";
import BecomeTeacherForm from "./BecomeTeacherForm";
import Footer from "../components/Footer";
import BecomeTeacherIntro from "./BecomeTeacherIntro";
import { pageMetadata } from "@/app/lib/seo";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata({
  title: "Teach with CoachPlus Academy",
  description:
    "Join CoachPlus Academy's network of trusted educators and connect with students seeking personalized home and online coaching in Rwanda.",
  path: "/become-a-teacher",
});

export default async function BecomeTeacherPage() {
  const isOpen = await isTeacherApplicationsOpen();
  const terms = await getTeacherTerms();
  const rawPrograms = await getCachedPrograms({ onlyForTeacherForm: true });
  const programs = rawPrograms.map((p) => ({
    id: p.id,
    title: p.title,
    titleFr: p.titleFr,
    subjects: p.subjects.map((s) => ({
      id: s.id,
      name: s.name,
      nameFr: s.nameFr,
      topics: s.topics.map((t) => ({ id: t.id, name: t.name, nameFr: t.nameFr })),
    })),
  }));

  return (
    <main className="min-h-screen bg-white text-[#121826]">
      <BecomeTeacherIntro />

      <BecomeTeacherForm isOpen={isOpen} programs={programs} terms={terms} />
      <Footer />
    </main>
  );
}
