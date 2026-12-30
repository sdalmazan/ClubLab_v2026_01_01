import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { statsAdmin } from "@/lib/supabase/stats-admin";

import { getScoutingMatchOverridesMap } from "@/lib/scouting/matchOverrides";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createClient();

    // Check session
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { id } = await params;

    // Fetch match, lineups, events and orgRole in parallel (4 -> 1 roundtrip)
    const [
      { data: match, error: matchErr },
      { data: lineups, error: lineupsErr },
      { data: events, error: eventsErr },
      { data: orgRole },
    ] = await Promise.all([
      statsAdmin.from("stat_matches").select("*").eq("id", id).single(),
      statsAdmin
        .from("stat_lineups")
        .select("*")
        .eq("match_id", id)
        .order("is_starter", { ascending: false })
        .order("shirt_number", { ascending: true }),
      statsAdmin
        .from("stat_events")
        .select("*")
        .eq("match_id", id)
        .order("minute", { ascending: true })
        .order("extra_time", { ascending: true }),
      supabase
        .from("user_organization_roles")
        .select("organization_id")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle(),
    ]);

    if (matchErr) {
      return NextResponse.json({ error: matchErr.message }, { status: 404 });
    }
    if (lineupsErr) {
      return NextResponse.json({ error: lineupsErr.message }, { status: 500 });
    }
    if (eventsErr) {
      return NextResponse.json({ error: eventsErr.message }, { status: 500 });
    }

    let orgOverrides: any = {
      overrides: {},
      local_staff: match.local_staff ?? null,
      visitor_staff: match.visitor_staff ?? null,
    };
    if (orgRole?.organization_id) {
      const overridesMap = await getScoutingMatchOverridesMap(
        supabase,
        orgRole.organization_id,
        [id]
      );
      const sc = overridesMap[id];
      if (sc) {
        orgOverrides = {
          overrides: sc.overrides || {},
          local_staff: sc.local_staff ?? match.local_staff ?? null,
          visitor_staff: sc.visitor_staff ?? match.visitor_staff ?? null,
        };
      }
    }

    return NextResponse.json({
      match,
      lineups: lineups || [],
      events: events || [],
      scouting: orgOverrides,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
