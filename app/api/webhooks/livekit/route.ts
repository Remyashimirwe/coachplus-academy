import { WebhookReceiver } from "livekit-server-sdk";
import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { recordLessonParticipantEvent } from "@/app/lib/lesson-attendance";

/**
 * POST /api/webhooks/livekit
 *
 * Receives LiveKit room webhooks (configured in the LiveKit Cloud dashboard
 * or in a self-hosted LiveKit server) and records lesson attendance. The
 * `Authorization` header is verified against LIVEKIT_API_KEY/SECRET.
 */
async function handlePOST(request: Request) {
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!apiKey || !apiSecret) {
    return NextResponse.json({ message: "LiveKit webhooks are not configured." }, { status: 503 });
  }

  const body = await request.text();
  if (body.length > 65_536) {
    return NextResponse.json({ message: "Webhook payload is too large." }, { status: 413 });
  }

  let event;
  try {
    const receiver = new WebhookReceiver(apiKey, apiSecret);
    event = await receiver.receive(body, request.headers.get("authorization") ?? undefined);
  } catch {
    return NextResponse.json({ message: "Invalid webhook signature." }, { status: 401 });
  }

  try {
    if (event.event !== "participant_joined" && event.event !== "participant_left") {
      return NextResponse.json({ received: true, recorded: false });
    }
    const result = await recordLessonParticipantEvent({
      event: event.event,
      roomName: event.room?.name,
      identity: event.participant?.identity,
    });
    return NextResponse.json({ received: true, ...result });
  } catch (error) {
    console.error("LiveKit webhook error:", error);
    return NextResponse.json({ message: "Failed to record the classroom event" }, { status: 500 });
  }
}

export const POST = withApiObservability("POST /api/webhooks/livekit", handlePOST);
