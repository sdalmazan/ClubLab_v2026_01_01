import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { assertNotBot } from "@/lib/security/botGuard";
import {
  acquireConcurrencySlot,
  checkRateLimit,
  RATE_LIMIT_HEAVY,
  rateLimitResponse,
} from "@/lib/security/rateLimit";

const STAFF_ROLES = new Set([
  "super_admin",
  "club_admin",
  "head_coach",
  "coach",
  "physical_coach",
  "medical_director",
  "physio",
  "sporting_director",
  "academy_director",
  "academy_coordinator",
]);

function safeCsvCell(val: unknown): string {
  const s = String(val ?? "");
  const escaped = s.replace(/"/g, '""');
  const prefixed = /^[=+\-@\t\r]/.test(escaped) ? `'${escaped}` : escaped;
  return `"${prefixed}"`;
}

async function fetchPaginatedRows(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>,
  maxRows = 10000
): Promise<any[]> {
  const pageSize = 1000;
  const collected: any[] = [];
  for (let from = 0; from < maxRows; from += pageSize) {
    const { data, error } = await buildQuery(from, from + pageSize - 1);
    if (error || !data || data.length === 0) break;
    collected.push(...data);
    if (data.length < pageSize) break;
  }
  return collected;
}

export async function GET(request: Request) {
  const botCheck = await assertNotBot();
  if (botCheck.blocked) {
    return NextResponse.json({ error: "Acceso denegado: tráfico automatizado detectado." }, { status: 403 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit(`heavy:export-csv:${user.id}`, RATE_LIMIT_HEAVY);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }
  const slot = acquireConcurrencySlot(`heavy-slot:${user.id}`, RATE_LIMIT_HEAVY.maxConcurrent ?? 3);
  if (!slot.allowed) {
    return rateLimitResponse(5, "Demasiadas exportaciones simultáneas. Espera a que termine la actual.");
  }

  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type") || "master";
    const teamId = searchParams.get("teamId");

    const { data: orgRole } = await supabase
      .from("user_organization_roles")
      .select("organization_id, role")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    const organizationId = orgRole?.organization_id;
    if (!organizationId || !orgRole?.role || !STAFF_ROLES.has(orgRole.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Fetch players strictly scoped to caller's organization (via RLS).
    // Note: players table does NOT have team_id; resolve via player_team_memberships when filtering by team.
    let teamPlayerIds: string[] | null = null;
    if (teamId) {
      const { data: memberships, error: memErr } = await supabase
        .from("player_team_memberships")
        .select("player_id")
        .eq("team_id", teamId);
      if (memErr) {
        return NextResponse.json({ error: memErr.message }, { status: 500 });
      }
      teamPlayerIds = Array.from(
        new Set((memberships || []).map((m: any) => m.player_id).filter(Boolean))
      );
    }

    let players: any[] = [];
    if (teamPlayerIds === null || teamPlayerIds.length > 0) {
      let pQuery = supabase
        .from("players")
        .select("id, first_name, last_name, sporting_name, primary_position")
        .eq("organization_id", organizationId);
      if (teamPlayerIds !== null) {
        pQuery = pQuery.in("id", teamPlayerIds);
      }
      const { data: pData, error: pErr } = await pQuery;
      if (pErr) {
        return NextResponse.json({ error: pErr.message }, { status: 500 });
      }
      players = pData || [];
    }

    const orgPlayerIds = players.map((p) => p.id);

    // Fetch jersey numbers from memberships (optional enrichment)
    const jerseyMap = new Map<string, number | string>();
    if (orgPlayerIds.length > 0) {
      let mQuery = supabase
        .from("player_team_memberships")
        .select("player_id, jersey_number")
        .in("player_id", orgPlayerIds);
      if (teamId) mQuery = mQuery.eq("team_id", teamId);
      const { data: memRows } = await mQuery;
      for (const m of memRows || []) {
        if (m.jersey_number != null && !jerseyMap.has(m.player_id)) {
          jerseyMap.set(m.player_id, m.jersey_number);
        }
      }
    }

    const playersMap = new Map(players.map((p) => [p.id, p]));

    let csvHeader = "";
    let csvRows: string[] = [];

    if (type === "wellness") {
      csvHeader =
        "Fecha;Dorsal;Nombre Deportivo;Nombre Completo;Calidad Sueño (1-5);Fatiga (1-5);Ánimo (1-5);Dolor Muscular (1-5);Estrés (1-5);Peso (kg);Molestia Anatomica;Comentarios";
      if (orgPlayerIds.length > 0) {
        const wellness = await fetchPaginatedRows((from, to) =>
          supabase
            .from("player_wellness_checkins")
            .select("*")
            .in("player_id", orgPlayerIds)
            .order("date", { ascending: false })
            .range(from, to)
        );

        csvRows = wellness.map((w) => {
          const p = playersMap.get(w.player_id);
          const pName =
            p?.sporting_name ||
            `${p?.first_name || ""} ${p?.last_name || ""}`.trim() ||
            "Jugador";
          const fullName = `${p?.first_name || ""} ${p?.last_name || ""}`.trim();
          return [
            w.date,
            jerseyMap.get(w.player_id) ?? "",
            safeCsvCell(pName),
            safeCsvCell(fullName),
            w.sleep_quality ?? "",
            w.fatigue ?? "",
            w.mood ?? "",
            w.muscle_soreness ?? w.soreness ?? "",
            w.stress ?? "",
            w.weight_kg ?? "",
            safeCsvCell(w.discomfort_body_part || ""),
            safeCsvCell(w.comments || ""),
          ].join(";");
        });
      }
    } else if (type === "rpe") {
      csvHeader =
        "Fecha;Dorsal;Nombre Deportivo;Nombre Completo;Sesion;Esfuerzo RPE (1-10);Sensacion Post;Notas";
      if (orgPlayerIds.length > 0) {
        const rpeData = await fetchPaginatedRows((from, to) =>
          supabase
            .from("rpe_entries")
            .select("*, training_sessions(title)")
            .in("player_id", orgPlayerIds)
            .order("date", { ascending: false })
            .range(from, to)
        );

        csvRows = rpeData.map((r) => {
          const p = playersMap.get(r.player_id);
          const pName =
            p?.sporting_name ||
            `${p?.first_name || ""} ${p?.last_name || ""}`.trim() ||
            "Jugador";
          const fullName = `${p?.first_name || ""} ${p?.last_name || ""}`.trim();
          const sTitle = (r.training_sessions as any)?.title || "Sesión Entreno";
          return [
            r.date,
            jerseyMap.get(r.player_id) ?? "",
            safeCsvCell(pName),
            safeCsvCell(fullName),
            safeCsvCell(sTitle),
            r.rpe ?? "",
            safeCsvCell(r.post_feeling || ""),
            safeCsvCell(r.notes || ""),
          ].join(";");
        });
      }
    } else if (type === "tests") {
      csvHeader =
        "Fecha;Dorsal;Nombre Deportivo;Nombre Completo;Test;Valor;Unidad;Notas";
      if (orgPlayerIds.length > 0) {
        const testsData = await fetchPaginatedRows((from, to) =>
          supabase
            .from("physical_test_results")
            .select("*, physical_tests(name, unit)")
            .in("player_id", orgPlayerIds)
            .order("date", { ascending: false })
            .range(from, to)
        );

        csvRows = testsData.map((t) => {
          const p = playersMap.get(t.player_id);
          const pName =
            p?.sporting_name ||
            `${p?.first_name || ""} ${p?.last_name || ""}`.trim() ||
            "Jugador";
          const fullName = `${p?.first_name || ""} ${p?.last_name || ""}`.trim();
          const testName = (t.physical_tests as any)?.name || "Test";
          const unit = (t.physical_tests as any)?.unit || "";
          return [
            t.date,
            jerseyMap.get(t.player_id) ?? "",
            safeCsvCell(pName),
            safeCsvCell(fullName),
            safeCsvCell(testName),
            t.value ?? "",
            safeCsvCell(unit),
            safeCsvCell(t.notes || ""),
          ].join(";");
        });
      }
    } else if (type === "injuries") {
      csvHeader =
        "ID Jugador;Dorsal;Nombre Deportivo;Nombre Completo;Tipo Lesion;Zona Anatomica;Gravedad;Fecha Lesion;Fecha Alta Estimada;Estado Actual";
      if (orgPlayerIds.length > 0) {
        const injuries = await fetchPaginatedRows((from, to) =>
          supabase
            .from("injuries")
            .select("*")
            .in("player_id", orgPlayerIds)
            .order("created_at", { ascending: false })
            .range(from, to)
        );

        csvRows = injuries.map((inj) => {
          const p = playersMap.get(inj.player_id);
          const pName =
            p?.sporting_name ||
            `${p?.first_name || ""} ${p?.last_name || ""}`.trim() ||
            "Jugador";
          const fullName = `${p?.first_name || ""} ${p?.last_name || ""}`.trim();
          return [
            inj.player_id,
            jerseyMap.get(inj.player_id) ?? "",
            safeCsvCell(pName),
            safeCsvCell(fullName),
            safeCsvCell(inj.injury_type || ""),
            safeCsvCell(inj.body_part || ""),
            safeCsvCell(inj.severity || ""),
            inj.injury_date || inj.occurred_date || "",
            inj.expected_return_date || "",
            safeCsvCell(inj.status || ""),
          ].join(";");
        });
      }
    } else {
      // MASTER AGGREGATED CSV (strictly scoped to caller's org players via RLS)
      csvHeader =
        "Fecha;Dorsal;Nombre Deportivo;Nombre Completo;Posicion;Sueño (1-5);Fatiga (1-5);Dolor Muscular (1-5);Peso (kg);RPE Post-Entreno (1-10);Resumen Tests Físicos";
      if (orgPlayerIds.length > 0) {
        const [wellness, rpeData, testsData] = await Promise.all([
          fetchPaginatedRows((from, to) =>
            supabase.from("player_wellness_checkins").select("*").in("player_id", orgPlayerIds).range(from, to)
          ),
          fetchPaginatedRows((from, to) =>
            supabase.from("rpe_entries").select("*").in("player_id", orgPlayerIds).range(from, to)
          ),
          fetchPaginatedRows((from, to) =>
            supabase.from("physical_test_results").select("*, physical_tests(name, unit)").in("player_id", orgPlayerIds).range(from, to)
          ),
        ]);

        const dateMap = new Map<string, any>();
        (wellness || []).forEach((w) => {
          const key = `${w.date}_${w.player_id}`;
          if (!dateMap.has(key))
            dateMap.set(key, { date: w.date, playerId: w.player_id });
          dateMap.get(key).wellness = w;
        });

        (rpeData || []).forEach((r) => {
          const key = `${r.date}_${r.player_id}`;
          if (!dateMap.has(key))
            dateMap.set(key, { date: r.date, playerId: r.player_id });
          dateMap.get(key).rpe = r;
        });

        (testsData || []).forEach((t) => {
          const key = `${t.date}_${t.player_id}`;
          if (!dateMap.has(key))
            dateMap.set(key, { date: t.date, playerId: t.player_id });
          const item = dateMap.get(key);
          if (!item.tests) item.tests = [];
          item.tests.push(t);
        });

        csvRows = Array.from(dateMap.values()).map((row) => {
          const p = playersMap.get(row.playerId);
          const pName =
            p?.sporting_name ||
            `${p?.first_name || ""} ${p?.last_name || ""}`.trim() ||
            "Jugador";
          const fullName = `${p?.first_name || ""} ${p?.last_name || ""}`.trim();
          const w = row.wellness || {};
          const r = row.rpe || {};
          const testSummary = (row.tests || [])
            .map(
              (t: any) =>
                `${t.physical_tests?.name || "Test"}: ${t.value}${t.physical_tests?.unit || ""}`
            )
            .join(" | ");

          return [
            row.date,
            jerseyMap.get(row.playerId) ?? "",
            `"${pName}"`,
            `"${fullName}"`,
            `"${p?.primary_position || ""}"`,
            w.sleep_quality ?? "",
            w.fatigue ?? "",
            w.muscle_soreness ?? w.soreness ?? "",
            w.weight_kg ?? "",
            r.rpe ?? "",
            `"${testSummary.replace(/"/g, '""')}"`,
          ].join(";");
        });
      }
    }

    const csvContent = "\uFEFF" + [csvHeader, ...csvRows].join("\n");

    return new Response(csvContent, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="ClubLab_Export_${type}.csv"`,
      },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  } finally {
    slot.release();
  }
}
