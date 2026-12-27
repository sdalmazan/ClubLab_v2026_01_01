import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Records explicit GDPR privacy policy consent for a user.
 * NEVER claims invitations or assigns roles before email ownership is verified
 * (invitation acceptance happens strictly in /api/auth/callback or /api/auth/complete-onboarding).
 */
export async function POST(request: Request) {
  try {
    const { userId, email, consentAccepted } = await request.json();

    if (!userId || !consentAccepted) {
      return NextResponse.json(
        { error: "Se requiere aceptar la Política de Privacidad de Datos para completar el registro." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const serverSupabase = await createClient();
    const { data: { user: sessionUser } } = await serverSupabase.auth.getUser();

    const { data: targetAuthData, error: authLookupErr } = await adminSupabase.auth.admin.getUserById(userId);
    const targetAuthUser = targetAuthData?.user;
    if (authLookupErr || !targetAuthUser) {
      return NextResponse.json({ error: "Usuario no válido." }, { status: 403 });
    }

    const verifiedEmail = (targetAuthUser.email || "").trim().toLowerCase();
    if (sessionUser) {
      if (sessionUser.id !== userId) {
        return NextResponse.json({ error: "No autorizado para registrar consentimiento de otro usuario." }, { status: 403 });
      }
    } else {
      const providedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
      const createdMs = new Date(targetAuthUser.created_at).getTime();
      const isRecentSignup = Number.isFinite(createdMs) && (Date.now() - createdMs) < 15 * 60 * 1000;
      if (!verifiedEmail || providedEmail !== verifiedEmail || !isRecentSignup) {
        return NextResponse.json({ error: "No autorizado." }, { status: 403 });
      }
    }

    const ipAddress = request.headers.get("x-forwarded-for") || "unknown";
    const userAgent = request.headers.get("user-agent") || "unknown";

    const { error: consentErr } = await adminSupabase
      .from("user_data_consents")
      .upsert(
        {
          user_id: userId,
          consent_type: "privacy_policy",
          version: "1.0",
          accepted: true,
          accepted_at: new Date().toISOString(),
          ip_address: ipAddress,
          user_agent: userAgent,
        },
        { onConflict: "user_id,consent_type,version" }
      );

    if (consentErr) {
      throw new Error(consentErr.message);
    }

    return NextResponse.json({ success: true });
  } catch (e: any) {
    console.error("[POST /api/auth/register-consent] Error:", e.message);
    return NextResponse.json({ error: e.message || "Error al registrar consentimiento." }, { status: 500 });
  }
}
