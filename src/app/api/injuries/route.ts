import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { hasMedicalCapability, isMedicalRole } from "@/lib/permissions/medicalCapabilities";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Resolve player / org
    const { data: player } = await supabase
      .from("players")
      .select("id, organization_id, team_id")
      .or(`user_id.eq.${user.id},email.eq.${user.email}`)
      .maybeSingle();

    const { data: orgRole } = await supabase
      .from("user_organization_roles")
      .select("organization_id, role")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    const orgId = player?.organization_id || orgRole?.organization_id;

    if (!orgId || !orgRole) {
      return NextResponse.json({ injuries: [] });
    }

    const isPlayerRole = orgRole.role === "player";
    if (isPlayerRole && !player?.id) {
      return NextResponse.json({ injuries: [] });
    }

    // 1. Fetch from DB injuries table (players only see their own injuries)
    let dbInjQuery = supabase
      .from("injuries")
      .select("*, players(first_name, last_name, sporting_name)")
      .eq("organization_id", orgId)
      .in("status", ["active", "readaptation"])
      .order("created_at", { ascending: false });

    if (isPlayerRole && player?.id) {
      dbInjQuery = dbInjQuery.eq("player_id", player.id);
    }

    const { data: dbInjuries } = await dbInjQuery;

    // 2. Fetch from organizations.settings fallback
    const { data: org } = await supabase
      .from("organizations")
      .select("settings")
      .eq("id", orgId)
      .single();

    const rawSettingsInjuries: any[] = org?.settings?.active_injuries || [];
    const settingsInjuries = isPlayerRole && player?.id
      ? rawSettingsInjuries.filter((i: any) => i.player_id === player.id)
      : rawSettingsInjuries;

    const dbMapped = (dbInjuries || []).map((i: any) => {
      const p = i.players;
      const pName = p ? (p.sporting_name || `${p.first_name || ""} ${p.last_name || ""}`.trim()) : "Jugador";
      return {
        id: i.id,
        player_id: i.player_id,
        player_name: pName,
        body_part: i.body_part || i.injury_type || "Lesión sin especificar",
        severity: i.severity || "medium",
        status: i.status || "active",
        recovery_phase: i.recovery_phase || 1,
        expected_return_date: i.expected_return_date || i.return_date || null,
        description: i.notes || i.description || "",
        reports: [],
        updated_at: i.updated_at || new Date().toISOString(),
      };
    });

    // Merge DB injuries with settings injuries
    const combinedMap = new Map();
    for (const inj of [...settingsInjuries, ...dbMapped]) {
      const key = inj.id || `${inj.player_id}-${inj.body_part}`;
      if (!combinedMap.has(key)) {
        combinedMap.set(key, inj);
      }
    }

    const injuries = Array.from(combinedMap.values());
    return NextResponse.json({ injuries });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { playerId, bodyPart, severity, recoveryPhase, expectedReturnDate, notes, playerName } = body;

    if (!playerId || !bodyPart) {
      return NextResponse.json({ error: "Faltan campos requeridos: playerId o bodyPart" }, { status: 400 });
    }

    // Resolve caller role & own player record
    const { data: orgRole } = await supabase
      .from("user_organization_roles")
      .select("organization_id, team_id, role")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (!orgRole?.organization_id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { data: player } = await supabase
      .from("players")
      .select("id, first_name, last_name, sporting_name, organization_id, team_id, user_id, email")
      .eq("id", playerId)
      .maybeSingle();

    if (!player || player.organization_id !== orgRole.organization_id) {
      return NextResponse.json({ error: "Jugador no encontrado en tu organización" }, { status: 403 });
    }

    if (orgRole.role === "player") {
      const userEmail = (user.email || "").trim().toLowerCase();
      const isOwn = player.user_id === user.id || (Boolean(player.email) && player.email!.trim().toLowerCase() === userEmail);
      if (!isOwn) {
        return NextResponse.json({ error: "No autorizado para registrar lesiones de otro jugador" }, { status: 403 });
      }
    }

    const orgId = orgRole.organization_id;
    const teamId = player.team_id || orgRole.team_id;

    const pName = playerName || (player ? (player.sporting_name || `${player.first_name || ""} ${player.last_name || ""}`.trim()) : "Jugador");
    const phase = recoveryPhase || 1;

    const newInjRecord = {
      id: `inj-${Date.now()}`,
      player_id: playerId,
      player_name: pName,
      body_part: bodyPart.trim(),
      severity: severity || "medium",
      status: phase >= 2 ? "readaptation" : "active",
      recovery_phase: phase,
      expected_return_date: expectedReturnDate || null,
      description: notes || "",
      reports: [],
      updated_at: new Date().toISOString(),
    };

    // 1. Insert into DB injuries table (Server credentials)
    try {
      await supabase.from("injuries").insert({
        organization_id: orgId,
        team_id: teamId || null,
        player_id: playerId,
        injury_type: bodyPart.trim(),
        body_part: bodyPart.trim(),
        severity: severity || "medium",
        status: phase >= 2 ? "readaptation" : "active",
        recovery_phase: phase,
        expected_return_date: expectedReturnDate || null,
        notes: notes || null,
      });
    } catch (e) {}

    // 2. Automatically update player availability_status & physical_status in players table
        const availStatus = phase === 4 ? "available" : "not_available";
        const physStatus = phase === 4 ? "green" : phase === 3 ? "yellow" : "red";
    const availNotes = phase === 4 ? null : `${bodyPart.trim()} (Fase ${phase})`;

    try {
      await supabase
        .from("players")
        .update({
          availability_status: availStatus,
          physical_status: physStatus,
          availability_notes: availNotes,
          updated_at: new Date().toISOString(),
        })
        .eq("id", playerId);
    } catch (e) {}

    // 3. Persist in organizations.settings JSONB column (100% durable)
    const { data: org } = await supabase
      .from("organizations")
      .select("settings")
      .eq("id", orgId)
      .single();

    if (
      isMedicalRole(orgRole.role) &&
      !hasMedicalCapability(orgRole.role, "manage_injuries", org?.settings)
    ) {
      return NextResponse.json(
        { error: "Tu rol médico no tiene habilitada la creación de bajas médicas." },
        { status: 403 }
      );
    }

    const existingSettings = org?.settings || {};
    let activeInjuries: any[] = Array.isArray(existingSettings.active_injuries) ? [...existingSettings.active_injuries] : [];
    activeInjuries = [newInjRecord, ...activeInjuries.filter((i: any) => i.id !== newInjRecord.id)];

    const updatedSettings = {
      ...existingSettings,
      active_injuries: activeInjuries,
    };

    await supabase
      .from("organizations")
      .update({ settings: updatedSettings, updated_at: new Date().toISOString() })
      .eq("id", orgId);

    return NextResponse.json({ success: true, injury: newInjRecord });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { injuryId, recoveryPhase, expectedReturnDate, status, playerId } = body;

    if (!injuryId) {
      return NextResponse.json({ error: "Falta injuryId" }, { status: 400 });
    }

    const { data: userRole } = await supabase
      .from("user_organization_roles")
      .select("organization_id, role")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (!userRole?.organization_id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { data: player } = await supabase
      .from("players")
      .select("id, organization_id")
      .or(`user_id.eq.${user.id},email.eq.${user.email}`)
      .maybeSingle();

    if (userRole.role === "player") {
      if (!player?.id || (playerId && playerId !== player.id)) {
        return NextResponse.json({ error: "No autorizado para modificar lesiones de otro jugador" }, { status: 403 });
      }
      // Verify the target injury actually belongs to this player
      const { data: targetInj } = await supabase
        .from("injuries")
        .select("player_id")
        .eq("id", injuryId)
        .maybeSingle();
      if (targetInj && targetInj.player_id !== player.id) {
        return NextResponse.json({ error: "No autorizado para modificar lesiones de otro jugador" }, { status: 403 });
      }
    }

    const orgId = userRole.organization_id;

    if (orgId) {
      const phase = recoveryPhase ?? 1;
      const injStatus = status || (phase >= 2 ? "readaptation" : "active");

      // Check assignable medical capability before modifying RTP/injury status
      const { data: org } = await supabase
        .from("organizations")
        .select("settings")
        .eq("id", orgId)
        .single();

      if (
        isMedicalRole(userRole.role) &&
        (recoveryPhase !== undefined || status !== undefined) &&
        !hasMedicalCapability(userRole.role, "validate_return_to_play", org?.settings)
      ) {
        return NextResponse.json(
          { error: "Tu rol médico no tiene habilitado el cambio de fases RTP ni altas médicas." },
          { status: 403 }
        );
      }

      // 1. Update DB injuries table
      try {
        await supabase
          .from("injuries")
          .update({
            recovery_phase: phase,
            expected_return_date: expectedReturnDate || null,
            status: injStatus,
            updated_at: new Date().toISOString(),
          })
          .eq("id", injuryId);
      } catch (e) {}

      // 2. Update organizations.settings JSONB column

      const existingSettings = org?.settings || {};
      let activeInjuries: any[] = Array.isArray(existingSettings.active_injuries) ? [...existingSettings.active_injuries] : [];

      let targetPlayerId = playerId;
      activeInjuries = activeInjuries.map((inj: any) => {
        if (inj.id === injuryId || (inj.player_id && inj.player_id === playerId)) {
          targetPlayerId = inj.player_id || targetPlayerId;
          return {
            ...inj,
            recovery_phase: phase,
            expected_return_date: expectedReturnDate ?? inj.expected_return_date,
            status: injStatus,
            updated_at: new Date().toISOString(),
          };
        }
        return inj;
      });

      // 3. Automatically update player availability_status & physical_status in players table
      if (targetPlayerId) {
        const availStatus = phase === 4 ? "available" : "not_available";
        const physStatus = phase === 4 ? "green" : phase === 3 ? "yellow" : "red";

        try {
          await supabase
            .from("players")
            .update({
              availability_status: availStatus,
              physical_status: physStatus,
              updated_at: new Date().toISOString(),
            })
            .eq("id", targetPlayerId);
        } catch (e) {}
      }

      const updatedSettings = {
        ...existingSettings,
        active_injuries: activeInjuries,
      };

      await supabase
        .from("organizations")
        .update({ settings: updatedSettings, updated_at: new Date().toISOString() })
        .eq("id", orgId);
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
