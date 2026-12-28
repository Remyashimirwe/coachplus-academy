import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { z } from "zod";

const conversationSchema = z.object({
  peerId: z.number().int().positive(),
});

/**
 * GET /api/conversations
 * List conversations for the authenticated user.
 * Query: ?limit= (default 50)
 */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const limit = Math.min(
      Math.max(Number.parseInt(searchParams.get("limit") ?? "50", 10) || 50, 1),
      100,
    );

    const conversations = await prisma.conversation.findMany({
      where: {
        OR: [{ peerAId: user.id }, { peerBId: user.id }],
      },
      include: {
        peerA: { select: { id: true, name: true, image: true, email: true } },
        peerB: { select: { id: true, name: true, image: true, email: true } },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          include: { sender: { select: { id: true, name: true } } },
        },
      },
      orderBy: { lastMessageAt: "desc" },
      take: limit,
    });

    const conversationIds = conversations.map((c) => c.id);
    const unreadRows = conversationIds.length
      ? await prisma.message.groupBy({
          by: ["conversationId"],
          where: {
            conversationId: { in: conversationIds },
            recipientId: user.id,
            read: false,
          },
          _count: { _all: true },
        })
      : [];
    const unreadByConversation = new Map(
      unreadRows.map((row) => [row.conversationId, row._count._all]),
    );

    return NextResponse.json({
      conversations: conversations.map((c) => {
        const peer =
          c.peerAId === user.id ? c.peerB : c.peerA;
        const last = c.messages[0];
        return {
          id: c.id,
          peer: {
            id: peer.id.toString(),
            name: peer.name,
            photoUrl: peer.image ?? null,
            headline: "",
          },
          lastMessage: last
            ? {
                id: last.id,
                author: last.senderId === user.id ? "me" : "peer",
                text: last.body,
                sentAt: last.createdAt,
                read: last.read,
              }
            : null,
          unreadCount: unreadByConversation.get(c.id) ?? 0,
          lastMessageAt: c.lastMessageAt,
        };
      }),
    });
  } catch (error) {
    console.error("Conversations GET error:", error);
    return NextResponse.json({ message: "Failed to load conversations" }, { status: 500 });
  }
}

/**
 * POST /api/conversations
 * Create or find an existing conversation between the authenticated user and a peer.
 */
async function handlePOST(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = conversationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid conversation data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { peerId } = parsed.data;

    // Prevent self-conversation.
    if (peerId === user.id) {
      return NextResponse.json({ message: "Cannot start a conversation with yourself" }, { status: 400 });
    }

    // Verify the peer exists.
    const peer = await prisma.user.findUnique({ where: { id: peerId } });
    if (!peer) {
      return NextResponse.json({ message: "Peer not found" }, { status: 404 });
    }

    // Find existing conversation between these two users.
    const existing = await prisma.conversation.findFirst({
      where: {
        OR: [
          { peerAId: user.id, peerBId: peerId },
          { peerAId: peerId, peerBId: user.id },
        ],
      },
      include: {
        peerA: { select: { id: true, name: true, image: true } },
        peerB: { select: { id: true, name: true, image: true } },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    if (existing) {
      const peerData = existing.peerAId === user.id ? existing.peerB : existing.peerA;
      const last = existing.messages[0];
      const unreadCount = await prisma.message.count({
        where: {
          conversationId: existing.id,
          recipientId: user.id,
          read: false,
        },
      });
      return NextResponse.json({
        id: existing.id,
        peer: {
          id: peerData.id.toString(),
          name: peerData.name,
          photoUrl: peerData.image ?? null,
          headline: "",
        },
        lastMessage: last
          ? {
              id: last.id,
              author: last.senderId === user.id ? "me" : "peer",
              text: last.body,
              sentAt: last.createdAt,
              read: last.read,
            }
          : null,
        unreadCount,
        lastMessageAt: existing.lastMessageAt,
      });
    }

    // Create new conversation.
    const conversation = await prisma.conversation.create({
      data: {
        peerAId: user.id,
        peerBId: peerId,
        lastMessageAt: new Date(),
      },
      include: {
        peerA: { select: { id: true, name: true, image: true } },
        peerB: { select: { id: true, name: true, image: true } },
      },
    });

    const peerData = conversation.peerAId === user.id ? conversation.peerB : conversation.peerA;
    return NextResponse.json({
      id: conversation.id,
      peer: {
        id: peerData.id.toString(),
        name: peerData.name,
        photoUrl: peerData.image ?? null,
        headline: "",
      },
      lastMessage: null,
      unreadCount: 0,
      lastMessageAt: conversation.lastMessageAt,
    });
  } catch (error) {
    console.error("Conversation POST error:", error);
    return NextResponse.json({ message: "Failed to create conversation" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/conversations", handleGET);
export const POST = withApiObservability("POST /api/conversations", handlePOST);
