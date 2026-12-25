import { NextResponse, type NextRequest } from "next/server";
import crypto from "crypto";
import { updateWhatsAppMessageStatus, maskPhoneNumber } from "@/lib/whatsapp/service";

export const dynamic = "force-dynamic";

/**
 * GET /api/webhooks/whatsapp
 * Meta initial webhook verification (hub.mode, hub.verify_token, hub.challenge)
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedVerifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!expectedVerifyToken) {
    console.error("[WhatsApp Webhook GET] Missing WHATSAPP_VERIFY_TOKEN environment variable.");
    return NextResponse.json({ error: "Webhook verification not configured" }, { status: 500 });
  }

  if (mode === "subscribe" && token === expectedVerifyToken) {
    console.log("[WhatsApp Webhook GET] Verification successful from Meta.");
    return new Response(challenge || "OK", {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  console.warn("[WhatsApp Webhook GET] Verification failed. Token mismatch or mode invalid.");
  return NextResponse.json({ error: "Forbidden - Invalid verify token" }, { status: 403 });
}

/**
 * Validate Meta X-Hub-Signature-256 HMAC
 */
function verifyMetaSignature(rawBody: string, signatureHeader: string | null, appSecret: string): boolean {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const signature = signatureHeader.slice(7);
  const expectedHash = crypto
    .createHmac("sha256", appSecret)
    .update(rawBody, "utf8")
    .digest("hex");

  const sigBuf = Buffer.from(signature, "utf8");
  const expectedBuf = Buffer.from(expectedHash, "utf8");
  if (sigBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

/**
 * POST /api/webhooks/whatsapp
 * Handles Meta status updates (sent, delivered, read, failed) and incoming messages.
 */
export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const appSecret = process.env.WHATSAPP_APP_SECRET;

    // 1. Require Meta Signature verification in production
    if (!appSecret) {
      if (process.env.NODE_ENV === "production") {
        console.error("[WhatsApp Webhook POST Error] WHATSAPP_APP_SECRET not configured.");
        return NextResponse.json({ error: "Webhook secret not configured" }, { status: 500 });
      }
    } else {
      const signatureHeader = request.headers.get("x-hub-signature-256");
      const isValid = verifyMetaSignature(rawBody, signatureHeader, appSecret);
      if (!isValid) {
        console.error("[WhatsApp Webhook POST Error] Invalid X-Hub-Signature-256 header.");
        return NextResponse.json({ error: "Unauthorized signature" }, { status: 401 });
      }
    }

    const body = JSON.parse(rawBody);

    if (body.object === "whatsapp_business_account") {
      const entries = body.entry || [];

      for (const entry of entries) {
        const changes = entry.changes || [];

        for (const change of changes) {
          if (change.field === "messages") {
            const value = change.value || {};

            // A. Process Outbound Message Status Updates
            if (value.statuses && Array.isArray(value.statuses)) {
              for (const statusObj of value.statuses) {
                const wamid = statusObj.id;
                const status = statusObj.status; // 'sent' | 'delivered' | 'read' | 'failed'
                const timestamp = statusObj.timestamp;
                const recipientId = statusObj.recipient_id;

                let errorPayload = null;
                if (status === "failed" && statusObj.errors && statusObj.errors.length > 0) {
                  const primaryErr = statusObj.errors[0];
                  errorPayload = {
                    code: primaryErr.code,
                    title: primaryErr.title,
                    message: primaryErr.message,
                    details: primaryErr.error_data?.details || primaryErr.message || "Unknown Meta failure",
                  };
                }

                console.log(`[WhatsApp Status Event] WAMID: ${wamid} | Target: ${maskPhoneNumber(recipientId)} | Status: ${status}`);
                if (errorPayload) {
                  console.error(`[WhatsApp Failure Details] Code: ${errorPayload.code} | Title: ${errorPayload.title} | Details: ${errorPayload.details}`);
                }

                await updateWhatsAppMessageStatus({
                  wamid,
                  status,
                  timestamp,
                  recipientId,
                  error: errorPayload,
                  rawWebhookEvent: statusObj,
                });
              }
            }
          }
        }
      }
    }

    // Always respond 200 OK to Meta to acknowledge receipt
    return NextResponse.json({ status: "SUCCESS" }, { status: 200 });
  } catch (error: any) {
    console.error("[WhatsApp Webhook POST Exception]", error.message);
    return NextResponse.json({ status: "ERROR_HANDLED", message: error.message }, { status: 200 });
  }
}
