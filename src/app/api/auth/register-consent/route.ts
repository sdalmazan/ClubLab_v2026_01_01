import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendWhatsAppWelcome } from "@/lib/whatsapp/service";

export async function POST(request: Request) {
  try {
    const { userId, email, consentAccepted, token, preferredChannel = "whatsapp", phoneNumber } = await request.json();

    if (!userId || !consentAccepted) {
      return NextResponse.json(
        { error: "Se requiere aceptar la Política de Privacidad de Datos para completar el registro." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const serverSupabase = await createClient();
    const { data: { user: sessionUser } } = await serverSupabase.auth.getUser();

    // Verify caller identity:
    // - If authenticated, userId MUST match session user.
    // - If not yet authenticated (email confirmation pending after signUp),
    //   require matching email and a freshly created Auth user (< 15 min).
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

    // 1. Record GDPR Privacy Policy Consent in user_data_consents
    const ipAddress = request.headers.get("x-forwarded-for") || "unknown";
    const userAgent = request.headers.get("user-agent") || "unknown";

    await adminSupabase
      .from("user_data_consents")
      .upsert({
        user_id: userId,
        consent_type: "privacy_policy",
        version: "1.0",
        accepted: true,
        accepted_at: new Date().toISOString(),
        ip_address: ipAddress,
        user_agent: userAgent,
      }, { onConflict: "user_id,consent_type,version" });

    // 2. Link ONLY when a valid pending invitation exists (by exact token or verified email)
    let invitationData = null;

    if (token && typeof token === "string") {
      const { data: inv } = await adminSupabase
        .from("player_invitations")
        .select("*")
        .eq("token", token)
        .eq("status", "pending")
        .maybeSingle();
      invitationData = inv;
    } else if (verifiedEmail) {
      const { data: inv } = await adminSupabase
        .from("player_invitations")
        .select("*")
        .ilike("email", verifiedEmail)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      invitationData = inv;
    }

    if (invitationData) {
      const { organization_id, role, player_id, id: invId } = invitationData;

      // Trigger WhatsApp welcome/confirmation message only for legitimately invited users
      if (preferredChannel === "whatsapp" && phoneNumber && typeof phoneNumber === "string") {
        try {
          await sendWhatsAppWelcome({
            phoneNumber: phoneNumber.trim(),
            recipientName: verifiedEmail ? verifiedEmail.split("@")[0] : "Usuario",
          });
        } catch (wsErr) {
          console.error("[WhatsApp Dispatch Error]", wsErr);
        }
      }

      // Assign user_organization_role
      await adminSupabase
        .from("user_organization_roles")
        .upsert({
          user_id: userId,
          organization_id: organization_id,
          role: role || "player",
        }, { onConflict: "user_id,organization_id" });

      const playerUpdateData: any = {
        user_id: userId,
        notification_pref_whatsapp: preferredChannel === "whatsapp",
        notification_pref_email: preferredChannel === "email",
      };
      if (phoneNumber) playerUpdateData.phone_number = phoneNumber;

      // Link player record if applicable
      if (player_id) {
        await adminSupabase
          .from("players")
          .update({
            ...playerUpdateData,
            email: verifiedEmail || invitationData.email,
          })
          .eq("id", player_id)
          .eq("organization_id", organization_id);
      } else if (verifiedEmail) {
        // Find by verified email in players table and link within the invited organization
        await adminSupabase
          .from("players")
          .update(playerUpdateData)
          .ilike("email", verifiedEmail)
          .eq("organization_id", organization_id);
      }

      // Mark invitation as accepted
      await adminSupabase
        .from("player_invitations")
        .update({
          status: "accepted",
          accepted_at: new Date().toISOString(),
        })
        .eq("id", invId);

      return NextResponse.json({
        success: true,
        linked: true,
        organizationId: organization_id,
        role: role,
      });
    }

    // No valid pending invitation: NEVER auto-assign to any existing club.
    // The user will complete onboarding to create their own organization/space.
    return NextResponse.json({ success: true, linked: false });
  } catch (e: any) {
    console.error("[POST /api/auth/register-consent] Error:", e.message);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
