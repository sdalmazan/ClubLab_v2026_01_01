import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedPlayerContext } from "@/lib/auth/playerContext";

/**
 * Uses Supabase Auth's native email-change flow (double confirmation on old + new address).
 * Never stores fake invitations or hardcoded organization IDs.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const { newEmail } = await request.json();
    if (!newEmail || typeof newEmail !== "string" || !newEmail.includes("@")) {
      return NextResponse.json({ error: "Introduce un correo electrónico válido." }, { status: 400 });
    }

    const normalizedNewEmail = newEmail.trim().toLowerCase();
    const oldEmail = user.email?.trim().toLowerCase();

    if (oldEmail === normalizedNewEmail) {
      return NextResponse.json({ error: "El nuevo correo es idéntico al actual." }, { status: 400 });
    }

    const ctx = await getAuthenticatedPlayerContext(supabase, user);

    // Ensure no duplicate email exists inside the same organization
    if (ctx.organizationId) {
      const { data: existingPlayer } = await supabase
        .from("players")
        .select("id, user_id")
        .eq("organization_id", ctx.organizationId)
        .ilike("email", normalizedNewEmail)
        .limit(1)
        .maybeSingle();

      if (existingPlayer && existingPlayer.user_id !== user.id) {
        return NextResponse.json(
          { error: "Este correo electrónico ya está vinculado a otro jugador en tu club." },
          { status: 409 }
        );
      }
    }

    const appBaseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://clublabapp.com";
    const { error: updateErr } = await supabase.auth.updateUser(
      { email: normalizedNewEmail },
      { emailRedirectTo: `${appBaseUrl}/api/auth/callback?next=/player/profile` }
    );

    if (updateErr) {
      return NextResponse.json(
        { error: updateErr.message || "No se pudo iniciar el cambio de correo." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Hemos enviado un enlace de confirmación a ${normalizedNewEmail} (y a tu correo actual si aplica). Confirma el cambio desde tu bandeja de entrada para completar la actualización.`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Error al procesar la solicitud de cambio de correo." },
      { status: 500 }
    );
  }
}
