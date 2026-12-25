import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getScoutingMatchOverridesMap, upsertScoutingMatchOverride } from "@/lib/scouting/matchOverrides";

export async function GET(request: Request) {
  try {
    const supabase = await createClient();

    // 1. Verificar sesión de usuario
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    // 2. Obtener organización del usuario
    const { data: orgRole, error: orgRoleErr } = await supabase
      .from("user_organization_roles")
      .select("organization_id")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (orgRoleErr || !orgRole) {
      return NextResponse.json({ error: "Organización no encontrada" }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const matchId = searchParams.get("matchId");

    // 3. Cargar overrides desde tabla dedicada (ligero, sin leer 2.76 MB de settings)
    const [matches, { data: org }] = await Promise.all([
      matchId
        ? getScoutingMatchOverridesMap(supabase, orgRole.organization_id, [matchId])
        : getScoutingMatchOverridesMap(supabase, orgRole.organization_id),
      supabase
        .from("organizations")
        .select("settings")
        .eq("id", orgRole.organization_id)
        .single(),
    ]);

    const playerPositions = org?.settings?.scouting?.player_positions || {};
    return NextResponse.json({ player_positions: playerPositions, matches });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();

    // 1. Verificar sesión de usuario
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    // 2. Obtener organización y rol del usuario (bloquear a jugadores)
    const { data: orgRole, error: orgRoleErr } = await supabase
      .from("user_organization_roles")
      .select("organization_id, role")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (orgRoleErr || !orgRole) {
      return NextResponse.json({ error: "Organización no encontrada" }, { status: 404 });
    }

    if (orgRole.role === "player") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const payload = await request.json();
    const { matchId, overrides, staff } = payload;
    if (!matchId || typeof matchId !== "string") {
      return NextResponse.json({ error: "Falta el campo matchId" }, { status: 400 });
    }

    // 3. Upsert atómico de una sola fila en org_scouting_match_overrides
    const { data: updatedNode, error: upsertErr } = await upsertScoutingMatchOverride(
      supabase,
      orgRole.organization_id,
      matchId,
      {
        overrides,
        local_staff: staff?.local_staff,
        visitor_staff: staff?.visitor_staff,
      }
    );

    if (upsertErr || !updatedNode) {
      return NextResponse.json({ error: upsertErr?.message || "Error al guardar overrides" }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      matchId,
      match: updatedNode,
      scouting: { matches: { [matchId]: updatedNode } },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
