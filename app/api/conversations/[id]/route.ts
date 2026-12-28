import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";

/**
 * GET /api/conversations/:id
 * Get a single conversation by ID (participants only).
 */
async function handleGET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const conversationId = Number.parseInt(id, 10);
    if (!conversationId) {
      return NextResponse.json({ message: "Invalid conversation id" }, { status: 400 });
    }

    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        peerA: { select: { id: true, name: true, image: true, email: true } },
        peerB: { select: { id: true, name: true, image: true, email: true } },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 20,
          include: { sender: { select: { id: true, name: true } } },
        },
      },
    });

    if (!conversation) {
      return NextResponse.json({ message: "Conversation not found" }, { status: 404 });
    }

    if (conversation.peerAId !== user.id && conversation.peerBId !== user.id) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const peer = conversation.peerAId === user.id ? conversation.peerB : conversation.peerA;
    const messages = conversation.messages.reverse();

    return NextResponse.json({
      id: conversation.id,
      peer: {
        id: peer.id.toString(),
        name: peer.name,
        photoUrl: peer.image ?? null,
        headline: "",
      },
      messages: messages.map((m) => ({
        id: m.id,
        author: m.senderId === user.id ? "me" : "peer",
        text: m.body,
        sentAt: m.createdAt,
        read: m.read,
      })),
      unreadCount: conversation.messages.filter(
        (m) => m.recipientId === user.id && !m.read,
      ).length,
      lastMessageAt: conversation.lastMessageAt,
    });
  } catch (error) {
    console.error("Conversation GET error:", error);
    return NextResponse.json({ message: "Failed to load conversation" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/conversations/:id", handleGET);
