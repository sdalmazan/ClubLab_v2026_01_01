import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedPlayerContext } from "@/lib/auth/playerContext";

function toMadridDate(isoString: string | null | undefined): string | null {
  if (!isoString) return null;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(d);
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const playerId = searchParams.get("playerId");

    if (!playerId) {
      return NextResponse.json({ error: "playerId parameter is required" }, { status: 400 });
    }

    const adminSupabase = createAdminClient();
    const ctx = await getAuthenticatedPlayerContext(supabase, user);

    const { data: playerProfile } = await adminSupabase
      .from("players")
      .select("id, organization_id, user_id")
      .eq("id", playerId)
      .maybeSingle();

    if (!playerProfile) {
      return NextResponse.json({ error: "Player not found" }, { status: 404 });
    }

    const isOwnPlayer = ctx.player?.id === playerId || playerProfile.user_id === user.id;
    const isSameOrgStaff = ctx.isStaff && ctx.organizationId === playerProfile.organization_id;

    if (!ctx.isSuperAdmin && !isSameOrgStaff && !isOwnPlayer) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const [{ data: wellness }, { data: rpe }, { data: attendanceList }] = await Promise.all([
      adminSupabase
        .from("player_wellness_checkins")
        .select("*")
        .eq("player_id", playerId)
        .order("date", { ascending: false })
        .limit(60),
      adminSupabase
        .from("rpe_entries")
        .select("*, training_sessions(date, title)")
        .eq("player_id", playerId)
        .order("created_at", { ascending: false })
        .limit(60),
      adminSupabase
        .from("session_attendance")
        .select("id, session_id, status, notes, created_at, training_sessions(date, title)")
        .eq("player_id", playerId)
        .order("created_at", { ascending: false })
        .limit(60),
    ]);

    const historyMap = new Map<string, any>();

    // 1. Real wellness check-ins (NEVER fabricate historical weight from profile)
    (wellness || []).forEach((w: any) => {
      if (!w.date) return;
      if (!historyMap.has(w.date)) {
        historyMap.set(w.date, { date: w.date });
      }
      const item = historyMap.get(w.date);
      item.checkin = {
        sleep_quality: w.sleep_quality,
        fatigue: w.fatigue,
        mood: w.mood,
        muscle_soreness: w.muscle_soreness,
        stress: w.stress,
        weight_kg: w.weight_kg ?? null,
        has_discomfort: w.has_discomfort,
        discomfort_body_part: w.discomfort_body_part,
        notes: w.notes ?? null,
      };
    });

    // 2. Real RPE entries (grouped by Europe/Madrid date; reads actual `comments` column)
    (rpe || []).forEach((r: any) => {
      const rDate = toMadridDate(r.created_at) || (r.training_sessions as any)?.date || null;
      if (!rDate) return;
      if (!historyMap.has(rDate)) {
        historyMap.set(rDate, { date: rDate });
      }
      const item = historyMap.get(rDate);
      item.checkout = {
        rpe: r.rpe,
        session_title: (r.training_sessions as any)?.title || "Sesión",
        post_feeling: r.post_feeling,
        notes: r.comments ?? null,
      };
    });

    // 3. Real session attendance status/notes only
    (attendanceList || []).forEach((att: any) => {
      const sessDate = (att.training_sessions as any)?.date || toMadridDate(att.created_at);
      if (!sessDate) return;
      if (!historyMap.has(sessDate)) {
        historyMap.set(sessDate, { date: sessDate });
      }
      const item = historyMap.get(sessDate);
      item.attendance = {
        status: att.status,
        session_title: (att.training_sessions as any)?.title || "Sesión",
        notes: att.notes ?? null,
      };
    });

    const sortedHistory = Array.from(historyMap.values()).sort((a, b) =>
      (b.date || "").localeCompare(a.date || "")
    );

    return NextResponse.json({ history: sortedHistory });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
