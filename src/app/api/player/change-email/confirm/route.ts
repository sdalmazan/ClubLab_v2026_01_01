import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Email changes are now handled by Supabase Auth's native confirmation flow
 * (redirecting through /api/auth/callback). This endpoint syncs players.email
 * when an authenticated user lands here after confirming their change.
 */
export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const appBaseUrl = requestUrl.origin;

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user || !user.email) {
      return NextResponse.redirect(`${appBaseUrl}/login?message=correo-actualizado`);
    }

    const normalizedEmail = user.email.trim().toLowerCase();
    const adminSupabase = createAdminClient();

    await adminSupabase
      .from("players")
      .update({
        email: normalizedEmail,
        email_verified: true,
        email_verified_at: new Date().toISOString(),
      })
      .eq("user_id", user.id);

    return NextResponse.redirect(`${appBaseUrl}/player/profile?message=correo-actualizado`);
  } catch (err) {
    console.error("[GET /api/player/change-email/confirm] Error:", err);
    return NextResponse.redirect(`${appBaseUrl}/login?error=error-actualizacion-correo`);
  }
}
