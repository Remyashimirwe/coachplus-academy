import TutorProfileClient from "@/app/tutors/[id]/TutorProfileClient";

export const dynamic = "force-dynamic";

export default async function StudentTutorProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TutorProfileClient id={id} embedded backHref="/student/find-tutor" />;
}
