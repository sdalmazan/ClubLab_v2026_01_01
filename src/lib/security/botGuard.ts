import { checkBotId } from "botid/server";

/**
 * Verifies the incoming request using Vercel BotID.
 * Safe outside Vercel runtime (e.g. local build/self-hosted without OIDC token).
 */
export async function assertNotBot(): Promise<{
  blocked: boolean;
  reason?: string;
}> {
  if (process.env.NODE_ENV !== "production") {
    return { blocked: false };
  }

  try {
    const result = await checkBotId();
    if (result.isBot && !result.bypassed) {
      return { blocked: true, reason: "Automated traffic blocked" };
    }
    return { blocked: false };
  } catch (err: any) {
    console.warn("[BotID] Check unavailable, allowing request:", err?.message || err);
    return { blocked: false };
  }
}
