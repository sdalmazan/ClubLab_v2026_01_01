import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendRegistrationConfirmationEmail } from "@/lib/email/mailer";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const { searchParams } = requestUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  let next = searchParams.get("next") ?? "/dashboard";
  const role = searchParams.get("role");
  const token = searchParams.get("token");
  const preferredChannel = searchParams.get("preferredChannel") ?? "whatsapp";
  const queryPhone = searchParams.get("phone");

  // Dynamic origin fallback to prevent broken localhost / custom domain flows
  const appBaseUrl = requestUrl.origin;

  if (code || tokenHash) {
    const supabase = await createClient();
    
    // Check if user is already logged in
    const { data: { user: existingUser } } = await supabase.auth.getUser();
    let targetUser = existingUser;

    if (!targetUser && code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        console.error("❌ Error in exchangeCodeForSession:", error.message, error);
      }
      targetUser = data?.user ?? null;
    } else if (!targetUser && tokenHash && type) {
      const { data, error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: type as any,
      });
      if (error) {
        console.error("❌ Error in verifyOtp:", error.message, error);
      }
      targetUser = data?.user ?? null;
    }

    if (targetUser) {
      const metadata = targetUser.user_metadata || {};
      const currentRole = metadata.role;
      const assignedRole = role || currentRole || "player";

      if (!currentRole && role) {
        await supabase.auth.updateUser({
          data: { role: assignedRole }
        });
      }

      const email = targetUser.email || metadata.email;
      const fullName = metadata.full_name || metadata.name || [metadata.given_name, metadata.family_name].filter(Boolean).join(" ") || "Jugador";
      const phoneNumber = queryPhone || metadata.phone_number || metadata.phone || null;
      const dateOfBirth = metadata.birthdate || metadata.birthday || metadata.date_of_birth || null;

      try {
        const adminSupabase = createAdminClient();

        // 1. Record RGPD Consent
        const ipAddress = request.headers.get("x-forwarded-for") || "unknown";
        const userAgent = request.headers.get("user-agent") || "unknown";

        await adminSupabase
          .from("user_data_consents")
          .upsert({
            user_id: targetUser.id,
            consent_type: "privacy_policy",
            version: "1.0",
            accepted: true,
            accepted_at: new Date().toISOString(),
            ip_address: ipAddress,
            user_agent: userAgent,
          }, { onConflict: "user_id,consent_type,version" });

        // 2. Process Invitation token if present (strictly pending invitations)
        let invitation: any = null;
        if (token) {
          const { data: inv } = await adminSupabase
            .from("player_invitations")
            .select("*, organizations(name)")
            .eq("token", token)
            .eq("status", "pending")
            .maybeSingle();
          invitation = inv;
        } else if (email) {
          const { data: inv } = await adminSupabase
            .from("player_invitations")
            .select("*, organizations(name)")
            .ilike("email", email.trim())
            .eq("status", "pending")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          invitation = inv;
        }

        const explicitNext = searchParams.get("next");
        const effectiveRole = invitation?.role || assignedRole;

        // If explicit next parameter (such as /reset-password) was provided, NEVER overwrite it!
        if (!explicitNext && invitation && effectiveRole === "player") {
          next = "/player";
        }

        const orgName = (invitation as any)?.organizations?.name || "tu club";

        if (invitation) {
          // Assign user_organization_role
          await adminSupabase
            .from("user_organization_roles")
            .upsert({
              user_id: targetUser.id,
              organization_id: invitation.organization_id,
              role: effectiveRole,
            }, { onConflict: "user_id,organization_id" });

          const playerUpdate: any = {
            user_id: targetUser.id,
            email: email,
            notification_pref_whatsapp: preferredChannel === "whatsapp",
            notification_pref_email: preferredChannel === "email",
          };

          if (phoneNumber) playerUpdate.phone_number = phoneNumber;
          if (dateOfBirth) playerUpdate.date_of_birth = dateOfBirth;

          if (invitation.player_id) {
            await adminSupabase
              .from("players")
              .update(playerUpdate)
              .eq("id", invitation.player_id)
              .eq("organization_id", invitation.organization_id);
          } else {
            await adminSupabase
              .from("players")
              .update(playerUpdate)
              .ilike("email", email.trim())
              .eq("organization_id", invitation.organization_id);
          }

          // Mark invitation accepted
          await adminSupabase
            .from("player_invitations")
            .update({
              status: "accepted",
              accepted_at: new Date().toISOString(),
            })
            .eq("id", invitation.id);

          // 3. Send Registration Confirmation Notification via Email/WhatsApp preference
          await sendRegistrationConfirmationEmail({
            to: email,
            recipientName: fullName,
            orgName: orgName,
            preferredChannel: preferredChannel,
          });
        } else {
          // No invitation: check if user already belongs to an organization.
          // NEVER auto-assign uninvited users to any existing club.
          const { data: existingRole } = await adminSupabase
            .from("user_organization_roles")
            .select("role")
            .eq("user_id", targetUser.id)
            .limit(1)
            .maybeSingle();

          if (!existingRole && !explicitNext?.startsWith("/reset-password")) {
            next = "/onboarding";
          } else if (!explicitNext && existingRole?.role === "player") {
            next = "/player";
          }
        }
      } catch (err: any) {
        console.error("⚠️ Error processing auth callback linking:", err.message);
      }

      return NextResponse.redirect(`${appBaseUrl}${next}`);
    }
  }

  return NextResponse.redirect(`${appBaseUrl}/login?error=auth-callback-failed`);
}
