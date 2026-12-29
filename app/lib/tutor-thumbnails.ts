import { prisma } from "./db";

const THUMBNAIL_PREFIX = "tutor-video-thumbnail:";

function thumbnailKey(teacherId: number) {
  return `${THUMBNAIL_PREFIX}${teacherId}`;
}

/** Custom intro-video thumbnail uploaded by a teacher (stored in Setting). */
export async function getTutorThumbnail(teacherId: number): Promise<string | null> {
  const row = await prisma.setting.findUnique({
    where: { key: thumbnailKey(teacherId) },
    select: { value: true },
  });
  const value = row?.value?.trim() || "";
  return value || null;
}

export async function setTutorThumbnail(
  teacherId: number,
  url: string | null,
): Promise<void> {
  const key = thumbnailKey(teacherId);
  const value = (url || "").trim();
  if (!value) {
    await prisma.setting.deleteMany({ where: { key } });
    return;
  }
  await prisma.setting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
}

export async function getTutorThumbnailMap(
  teacherIds: number[],
): Promise<Map<number, string>> {
  const unique = Array.from(new Set(teacherIds));
  if (unique.length === 0) return new Map();
  const rows = await prisma.setting.findMany({
    where: { key: { in: unique.map(thumbnailKey) } },
    select: { key: true, value: true },
  });
  const map = new Map<number, string>();
  for (const row of rows) {
    const id = Number.parseInt(row.key.slice(THUMBNAIL_PREFIX.length), 10);
    const value = row.value?.trim() || "";
    if (Number.isFinite(id) && value) map.set(id, value);
  }
  return map;
}
