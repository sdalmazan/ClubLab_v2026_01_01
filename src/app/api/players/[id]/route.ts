import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedPlayerContext } from "@/lib/auth/playerContext";
import { updatePlayer } from "@/services/players";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  try {
    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx.organizationId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Verify target player belongs to caller's organization
    const { data: targetPlayer } = await supabase
      .from("players")
      .select("id, organization_id, user_id")
      .eq("id", id)
      .maybeSingle();

    if (!targetPlayer || targetPlayer.organization_id !== ctx.organizationId) {
      return NextResponse.json({ error: "Forbidden: jugador no pertenece a tu organización" }, { status: 403 });
    }

    const isSelf = ctx.player?.id === id || targetPlayer.user_id === user.id;
    if (!ctx.isStaff && !isSelf) {
      return NextResponse.json({ error: "Forbidden: no puedes editar a otro jugador" }, { status: 403 });
    }

    const body = await request.json();

    // Players may only edit their own safe personal profile fields
    if (!ctx.isStaff) {
      const { error } = await updatePlayer(id, {
        first_name: body.firstName,
        last_name: body.lastName,
        sporting_name: body.sportingName || null,
        date_of_birth: body.dob,
        nationality: body.nationality,
        dominant_foot: body.dominantFoot,
        height_cm: body.heightCm,
        weight_kg: body.weightKg,
      });
      if (error) return NextResponse.json({ error }, { status: 500 });
      return NextResponse.json({ success: true });
    }

    // Staff can update full profile + team membership within their organization
    const {
      firstName,
      lastName,
      sportingName,
      dob,
      nationality,
      dominantFoot,
      heightCm,
      weightKg,
      physicalStatus,
      availabilityStatus,
      availabilityNotes,
      adjective,
    } = body;
    const kickerRoles: string[] | undefined = body.kickerRoles;

    const { error } = await updatePlayer(id, {
      first_name: firstName,
      last_name: lastName,
      sporting_name: sportingName || null,
      date_of_birth: dob,
      nationality,
      dominant_foot: dominantFoot,
      height_cm: heightCm,
      weight_kg: weightKg,
      physical_status: physicalStatus,
      availability_status: availabilityStatus,
      availability_notes: availabilityNotes,
      adjective,
    });

    if (
      body.positions !== undefined ||
      body.jerseyNumber !== undefined ||
      kickerRoles !== undefined ||
      body.teamId !== undefined ||
      body.membershipStatus !== undefined
    ) {
      const updateFields: Record<string, unknown> = {};
      if (body.positions !== undefined) updateFields.positions = body.positions;
      if (body.jerseyNumber !== undefined) updateFields.jersey_number = body.jerseyNumber;
      if (kickerRoles !== undefined) updateFields.kicker_roles = kickerRoles;
      if (body.teamId !== undefined) updateFields.team_id = body.teamId;
      if (body.membershipStatus !== undefined) {
        updateFields.status = body.membershipStatus;
        if (body.membershipStatus === "inactive") {
          updateFields.left_date = new Date().toISOString().split("T")[0];
        } else if (body.membershipStatus === "active") {
          updateFields.left_date = null;
        }
      }

      const { error: memErr } = await supabase
        .from("player_team_memberships")
        .update(updateFields)
        .eq("player_id", id);

      if (memErr) return NextResponse.json({ error: memErr.message }, { status: 500 });
    }

    if (error) return NextResponse.json({ error }, { status: 500 });

    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode"); // "delete" | "inactive"
  const membershipId = searchParams.get("membershipId");

  try {
    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx.isStaff || !ctx.organizationId) {
      return NextResponse.json({ error: "Forbidden: solo el cuerpo técnico puede eliminar jugadores" }, { status: 403 });
    }

    const { data: targetPlayer } = await supabase
      .from("players")
      .select("id, organization_id")
      .eq("id", id)
      .maybeSingle();

    if (!targetPlayer || targetPlayer.organization_id !== ctx.organizationId) {
      return NextResponse.json({ error: "Forbidden: jugador no pertenece a tu organización" }, { status: 403 });
    }

    const filter: Record<string, unknown> = (membershipId && membershipId !== "undefined")
      ? { id: membershipId, player_id: id }
      : { player_id: id };

    if (mode === "inactive") {
      const today = new Date().toISOString().split("T")[0];
      const { error } = await supabase
        .from("player_team_memberships")
        .update({ status: "inactive", left_date: today })
        .match(filter);

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    } else {
      const { error } = await supabase
        .from("player_team_memberships")
        .delete()
        .match(filter);

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
