import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedPlayerContext } from "@/lib/auth/playerContext";

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx.player) {
      return NextResponse.json({ error: "Perfil de jugador no encontrado." }, { status: 404 });
    }

    const { type, id, completed = true } = await request.json();
    if (!id || typeof id !== "string" || (type !== "recommendation" && type !== "task")) {
      return NextResponse.json({ error: "Parámetros inválidos." }, { status: 400 });
    }

    const adminSb = createAdminClient();

    if (type === "recommendation") {
      const { error } = await adminSb
        .from("player_recommendations")
        .update({ is_completed: Boolean(completed) })
        .eq("id", id)
        .eq("player_id", ctx.player.id)
        .eq("organization_id", ctx.organizationId);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json({ success: true });
    }

    const { error } = await adminSb
      .from("player_tasks")
      .update({ status: completed ? "completed" : "assigned" })
      .eq("id", id)
      .eq("player_id", ctx.player.id)
      .eq("organization_id", ctx.organizationId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
