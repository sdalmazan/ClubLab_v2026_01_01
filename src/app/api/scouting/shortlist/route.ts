import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const STAFF_ROLES = new Set([
  "super_admin",
  "club_admin",
  "head_coach",
  "coach",
  "physical_coach",
  "physio",
  "sporting_director",
  "academy_director",
  "academy_coordinator",
]);

async function getCallerOrg(supabase: any, userId: string) {
  const { data } = await supabase
    .from("user_organization_roles")
    .select("organization_id, role")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();
  return data;
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();
    if (authErr || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const orgRole = await getCallerOrg(supabase, user.id);
    if (!orgRole?.organization_id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { data, error } = await supabase
      .from("org_scouting_shortlist")
      .select("*")
      .eq("organization_id", orgRole.organization_id)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ items: data || [] });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();
    if (authErr || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const orgRole = await getCallerOrg(supabase, user.id);
    if (!orgRole?.organization_id || !orgRole.role || !STAFF_ROLES.has(orgRole.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const playerName = String(body?.player_name || "").trim();
    const season = String(body?.season || "").trim();
    if (!playerName || !season) {
      return NextResponse.json(
        { error: "player_name y season son obligatorios" },
        { status: 400 }
      );
    }

    const priority = ["high", "medium", "watch"].includes(body?.priority)
      ? body.priority
      : "medium";

    const { data, error } = await supabase
      .from("org_scouting_shortlist")
      .upsert(
        {
          organization_id: orgRole.organization_id,
          player_name: playerName,
          team_name: body?.team_name ? String(body.team_name).trim() : null,
          season,
          competition: body?.competition ? String(body.competition).trim() : null,
          position: body?.position ? String(body.position).trim() : null,
          priority,
          notes: body?.notes ? String(body.notes).trim() : null,
          created_by: user.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "organization_id,player_name,season" }
      )
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ item: data });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Error" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();
    if (authErr || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const orgRole = await getCallerOrg(supabase, user.id);
    if (!orgRole?.organization_id || !orgRole.role || !STAFF_ROLES.has(orgRole.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const id = String(body?.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "id es obligatorio" }, { status: 400 });
    }

    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (body?.priority && ["high", "medium", "watch"].includes(body.priority)) {
      patch.priority = body.priority;
    }
    if (body?.notes !== undefined) {
      patch.notes = body.notes ? String(body.notes).trim() : null;
    }

    const { data, error } = await supabase
      .from("org_scouting_shortlist")
      .update(patch)
      .eq("id", id)
      .eq("organization_id", orgRole.organization_id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ item: data });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Error" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();
    if (authErr || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const orgRole = await getCallerOrg(supabase, user.id);
    if (!orgRole?.organization_id || !orgRole.role || !STAFF_ROLES.has(orgRole.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();
    const playerName = searchParams.get("player_name")?.trim();
    const season = searchParams.get("season")?.trim();

    let query = supabase
      .from("org_scouting_shortlist")
      .delete()
      .eq("organization_id", orgRole.organization_id);

    if (id) {
      query = query.eq("id", id);
    } else if (playerName && season) {
      query = query.eq("player_name", playerName).eq("season", season);
    } else {
      return NextResponse.json(
        { error: "Proporciona id o player_name + season" },
        { status: 400 }
      );
    }

    const { error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Error" }, { status: 500 });
  }
}
