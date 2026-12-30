import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { syncTeamCalendarFromFederation } from "@/lib/scouting/calendarSync";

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

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { data: orgRole } = await supabase
      .from("user_organization_roles")
      .select("organization_id, role, team_id, organizations(name)")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (!orgRole?.organization_id || !orgRole.role || !STAFF_ROLES.has(orgRole.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const orgRel = Array.isArray((orgRole as any).organizations)
      ? (orgRole as any).organizations[0]
      : (orgRole as any).organizations;
    const organizationName = String(orgRel?.name || "").trim();

    if (!organizationName) {
      return NextResponse.json({ error: "Organización sin nombre configurado" }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const cookieStore = await cookies();
    const requestedTeamId =
      body?.teamId || cookieStore.get("cl_active_team_id")?.value || orgRole.team_id || null;

    // Resolve team belonging to this organization
    let teamRow: any = null;
    if (requestedTeamId) {
      const { data } = await supabase
        .from("teams")
        .select("id, name, season_id, seasons(id, name, is_active)")
        .eq("id", requestedTeamId)
        .maybeSingle();
      teamRow = data;
    }

    if (!teamRow) {
      const { data: clubs } = await supabase
        .from("clubs")
        .select("id")
        .eq("organization_id", orgRole.organization_id);
      const clubIds = (clubs || []).map((c: any) => c.id);
      if (clubIds.length > 0) {
        const { data: teams } = await supabase
          .from("teams")
          .select("id, name, season_id, seasons(id, name, is_active)")
          .in("club_id", clubIds)
          .order("created_at", { ascending: true });
        teamRow =
          (teams || []).find((t: any) => {
            const sr = Array.isArray(t.seasons) ? t.seasons[0] : t.seasons;
            return sr?.is_active;
          }) ||
          (teams || [])[0] ||
          null;
      }
    }

    if (!teamRow) {
      return NextResponse.json({ error: "No se encontró ningún equipo activo" }, { status: 404 });
    }

    const seasonRel = Array.isArray(teamRow.seasons) ? teamRow.seasons[0] : teamRow.seasons;
    const seasonName = String(body?.season || seasonRel?.name || "2026/2027").trim();

    const result = await syncTeamCalendarFromFederation(supabase, {
      organizationId: orgRole.organization_id,
      organizationName,
      teamId: teamRow.id,
      seasonId: seasonRel?.id || teamRow.season_id || null,
      seasonName,
      createdBy: user.id,
    });

    return NextResponse.json({
      success: true,
      teamName: teamRow.name,
      season: seasonName,
      ...result,
    });
  } catch (err: any) {
    console.error("[POST /api/scouting/sync-calendar] Error:", err);
    return NextResponse.json(
      { error: err?.message || "Error sincronizando calendario" },
      { status: 500 }
    );
  }
}
