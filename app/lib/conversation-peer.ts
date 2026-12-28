/** Shared Prisma selection + serializer for conversation participants. */
export const conversationPeerSelect = {
  id: true,
  name: true,
  image: true,
  email: true,
  role: true,
  teacherProfile: {
    select: {
      subjects: true,
      tutorProfile: { select: { headline: true } },
    },
  },
  studentProfile: {
    select: {
      program: true,
      subjects: true,
    },
  },
} as const;

type ConversationPeerRecord = {
  id: number;
  name: string;
  image: string | null;
  role?: string | null;
  teacherProfile?: {
    subjects?: string | null;
    tutorProfile?: { headline?: string | null } | null;
  } | null;
  studentProfile?: {
    program?: string | null;
    subjects?: string | null;
  } | null;
};

function clean(value: string | null | undefined): string {
  return (value ?? "").trim();
}

export function conversationPeerHeadline(peer: ConversationPeerRecord): string {
  const role = clean(peer.role).toUpperCase();
  if (role === "TEACHER") {
    return (
      clean(peer.teacherProfile?.tutorProfile?.headline) ||
      clean(peer.teacherProfile?.subjects) ||
      "Teacher"
    );
  }
  if (role === "STUDENT") {
    return (
      clean(peer.studentProfile?.subjects) ||
      clean(peer.studentProfile?.program) ||
      "Student"
    );
  }
  return clean(peer.role);
}

export function serializeConversationPeer(peer: ConversationPeerRecord) {
  return {
    id: peer.id.toString(),
    name: peer.name,
    photoUrl: peer.image ?? null,
    headline: conversationPeerHeadline(peer),
  };
}
