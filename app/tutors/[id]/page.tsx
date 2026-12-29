import TutorProfileClient from "./TutorProfileClient";

export const dynamic = "force-dynamic";

export default async function TutorProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TutorProfileClient id={id} />;
}
