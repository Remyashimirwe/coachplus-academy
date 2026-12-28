import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { z } from "zod";

const messageSchema = z.object({
  body: z.string().min(1).max(4000),
});

/**
 * GET /api/conversations/:id/messages
 * List messages in a conversation.
 * Query: ?limit= (default 50), ?cursor=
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

    // Verify the user is a participant in this conversation.
    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { peerAId: true, peerBId: true },
    });
    if (!conversation) {
      return NextResponse.json({ message: "Conversation not found" }, { status: 404 });
    }
    if (conversation.peerAId !== user.id && conversation.peerBId !== user.id) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const limit = Math.min(
      Math.max(Number.parseInt(searchParams.get("limit") ?? "50", 10) || 50, 1),
      100,
    );
    const cursorIdRaw = searchParams.get("cursor");
    const cursorId = cursorIdRaw ? Number.parseInt(cursorIdRaw, 10) : undefined;

    const messages = await prisma.message.findMany({
      where: { conversationId },
      include: { sender: { select: { id: true, name: true, image: true } } },
      orderBy: { createdAt: "desc" },
      take: limit + 1,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
    });

    const hasMore = messages.length > limit;
    const items = messages.slice(0, limit).reverse();

    // Mark messages as read when the user fetches them.
    await prisma.message.updateMany({
      where: {
        conversationId,
        recipientId: user.id,
        read: false,
      },
      data: { read: true },
    });

    return NextResponse.json({
      messages: items.map((m) => ({
        id: m.id,
        author: m.senderId === user.id ? "me" : "peer",
        text: m.body,
        sentAt: m.createdAt,
        read: m.read,
        sender: {
          id: m.sender.id.toString(),
          name: m.sender.name,
          photoUrl: m.sender.image ?? null,
        },
      })),
      nextCursor: hasMore ? items[items.length - 1]?.id.toString() ?? null : null,
    });
  } catch (error) {
    console.error("Messages GET error:", error);
    return NextResponse.json({ message: "Failed to load messages" }, { status: 500 });
  }
}

/**
 * POST /api/conversations/:id/messages
 * Send a message in a conversation.
 */
async function handlePOST(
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

    // Verify the user is a participant in this conversation.
    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { peerAId: true, peerBId: true },
    });
    if (!conversation) {
      return NextResponse.json({ message: "Conversation not found" }, { status: 404 });
    }
    if (conversation.peerAId !== user.id && conversation.peerBId !== user.id) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const recipientId = conversation.peerAId === user.id ? conversation.peerBId : conversation.peerAId;

    const body = await request.json();
    const parsed = messageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid message data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const message = await prisma.message.create({
      data: {
        conversationId,
        senderId: user.id,
        recipientId,
        body: parsed.data.body,
        read: false,
      },
      include: { sender: { select: { id: true, name: true, image: true } } },
    });

    // Update the conversation's lastMessageAt.
    await prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: new Date() },
    });

    return NextResponse.json({
      id: message.id,
      author: message.senderId === user.id ? "me" : "peer",
      text: message.body,
      sentAt: message.createdAt,
      read: message.read,
      sender: {
        id: message.sender.id.toString(),
        name: message.sender.name,
        photoUrl: message.sender.image ?? null,
      },
    });
  } catch (error) {
    console.error("Message POST error:", error);
    return NextResponse.json({ message: "Failed to send message" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/conversations/:id/messages", handleGET);
export const POST = withApiObservability("POST /api/conversations/:id/messages", handlePOST);
