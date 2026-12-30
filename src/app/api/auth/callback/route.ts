import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendRegistrationConfirmationEmail } from "@/lib/email/mailer";
import { sanitizeRelativeNextUrl } from "@/lib/auth/playerContext";
import { acceptInvitationForUser, isInvitationExpired } from "@/lib/auth/invitations";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const { searchParams } = requestUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const explicitNext = searchParams.get("next");
  let next = sanitizeRelativeNextUrl(explicitNext, "/dashboard");
  const token = searchParams.get("token");
  const appBaseUrl = requestUrl.origin;

  if (code || tokenHash) {
    const supabase = await createClient();

    const { data: { user: existingUser } } = await supabase.auth.getUser();
    let targetUser = existingUser;

    if (!targetUser && code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        console.error("[auth/callback] exchangeCodeForSession error:", error.message);
      }
      targetUser = data?.user ?? null;
    } else if (!targetUser && tokenHash && type) {
      const { data, error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: type as any,
      });
      if (error) {
        console.error("[auth/callback] verifyOtp error:", error.message);
      }
      targetUser = data?.user ?? null;
    }

    if (targetUser) {
      const isPasswordRecovery = type === "recovery" || next.startsWith("/reset-password");
      const metadata = targetUser.user_metadata || {};
      const email = (targetUser.email || metadata.email || "").trim().toLowerCase();
      const fullName =
        metadata.full_name ||
        metadata.name ||
        [metadata.given_name, metadata.family_name].filter(Boolean).join(" ") ||
        email.split("@")[0] ||
        "Usuario";

      if (!isPasswordRecovery) {
        try {
          const adminSupabase = createAdminClient();
          const nowIso = new Date().toISOString();

          // 1. Only accept a valid, unexpired pending invitation after email ownership is confirmed
          let invitation: any = null;
          if (token) {
            const { data: inv } = await adminSupabase
              .from("player_invitations")
              .select("*, organizations(name)")
              .eq("token", token)
              .eq("status", "pending")
              .gt("expires_at", nowIso)
              .maybeSingle();
            if (inv && !isInvitationExpired(inv.expires_at)) {
              invitation = inv;
            }
          } else if (email) {
            const { data: inv } = await adminSupabase
              .from("player_invitations")
              .select("*, organizations(name)")
              .ilike("email", email)
              .eq("status", "pending")
              .gt("expires_at", nowIso)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (inv && !isInvitationExpired(inv.expires_at)) {
              invitation = inv;
            }
          }

          if (invitation) {
            const orgName = (invitation as any)?.organizations?.name || "ClubLab";
            const result = await acceptInvitationForUser({
              adminSupabase,
              invitation,
              userId: targetUser.id,
              email,
              fullName,
              recordConsent: false, // consent already recorded on signup form checkbox
            });

            if (!explicitNext) {
              next = result.redirectUrl;
            }

            if (email) {
              await sendRegistrationConfirmationEmail({
                to: email,
                recipientName: fullName,
                orgName,
                preferredChannel: "email",
              });
            }
          } else {
            // No pending invitation: route strictly by verified DB role
            const { data: existingRole } = await adminSupabase
              .from("user_organization_roles")
              .select("role, organization_id")
              .eq("user_id", targetUser.id)
              .order("created_at", { ascending: true })
              .limit(1)
              .maybeSingle();

            if (!existingRole) {
              next = "/onboarding";
            } else {
              // Sync players.email if the user just confirmed an email change
              if (email) {
                await adminSupabase
                  .from("players")
                  .update({
                    email,
                    email_verified: true,
                    email_verified_at: nowIso,
                  })
                  .eq("user_id", targetUser.id)
                  .eq("organization_id", existingRole.organization_id);
              }
              if (!explicitNext) {
                next = existingRole.role === "player"
                  ? "/player"
                  : existingRole.role === "physio" || existingRole.role === "medical_director"
                    ? "/injuries"
                    : "/dashboard";
              }
            }
          }
        } catch (err: any) {
          console.error("[auth/callback] Linking error:", err.message);
        }
      }

      return NextResponse.redirect(`${appBaseUrl}${next}`);
    }
  }

  return NextResponse.redirect(`${appBaseUrl}/login?error=auth-callback-failed`);
}
