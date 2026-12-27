import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedPlayerContext } from "@/lib/auth/playerContext";

const ALLOWED_CONSENT_TYPES = new Set([
  "privacy_policy",
  "health_data_tracking",
  "performance_analytics",
]);

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const [{ data: consents, error: cErr }, { data: requests, error: rErr }] =
      await Promise.all([
        supabase
          .from("user_data_consents")
          .select("consent_type, version, accepted, accepted_at, withdrawn_at, updated_at")
          .eq("user_id", user.id),
        supabase
          .from("player_privacy_requests")
          .select("id, request_type, status, details, created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(10),
      ]);

    if (cErr || rErr) {
      return NextResponse.json(
        { error: cErr?.message || rErr?.message || "Error al consultar privacidad" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      consents: consents || [],
      requests: requests || [],
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const body = await request.json();
    const { action } = body;
    const ipAddress = request.headers.get("x-forwarded-for") || "unknown";
    const userAgent = request.headers.get("user-agent") || "unknown";
    const nowIso = new Date().toISOString();

    if (action === "update_consent") {
      const { consentType, accepted } = body;
      if (!ALLOWED_CONSENT_TYPES.has(consentType) || typeof accepted !== "boolean") {
        return NextResponse.json({ error: "Parámetros de consentimiento inválidos." }, { status: 400 });
      }

      const { error } = await supabase
        .from("user_data_consents")
        .upsert(
          {
            user_id: user.id,
            consent_type: consentType,
            version: "1.0",
            accepted,
            accepted_at: accepted ? nowIso : null,
            withdrawn_at: accepted ? null : nowIso,
            ip_address: ipAddress,
            user_agent: userAgent,
          },
          { onConflict: "user_id,consent_type,version" }
        );

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      return NextResponse.json({ success: true, consentType, accepted });
    }

    if (action === "export_data") {
      const ctx = await getAuthenticatedPlayerContext(supabase, user);
      const adminSb = createAdminClient();
      const playerId = ctx.player?.id || null;

      const [consentsRes, requestsRes, wellnessRes, rpeRes, injuriesRes] = await Promise.all([
        adminSb
          .from("user_data_consents")
          .select("consent_type, version, accepted, accepted_at, withdrawn_at")
          .eq("user_id", user.id),
        adminSb
          .from("player_privacy_requests")
          .select("request_type, status, created_at")
          .eq("user_id", user.id),
        playerId
          ? adminSb
              .from("player_wellness_checkins")
              .select("date, sleep_quality, fatigue, mood, muscle_soreness, stress, weight_kg, has_discomfort, discomfort_body_part, discomfort_intensity, notes")
              .eq("player_id", playerId)
              .order("date", { ascending: false })
          : Promise.resolve({ data: [] }),
        playerId
          ? adminSb
              .from("rpe_entries")
              .select("rpe, post_feeling, comments, created_at")
              .eq("player_id", playerId)
              .order("created_at", { ascending: false })
          : Promise.resolve({ data: [] }),
        playerId
          ? adminSb
              .from("injuries")
              .select("injury_type, body_part, occurred_date, status, is_confidential, notes")
              .eq("player_id", playerId)
              .order("occurred_date", { ascending: false })
          : Promise.resolve({ data: [] }),
      ]);

      return NextResponse.json({
        success: true,
        export: {
          exported_at: nowIso,
          user: {
            id: user.id,
            email: user.email,
          },
          player_profile: ctx.player
            ? {
                first_name: ctx.player.first_name,
                last_name: ctx.player.last_name,
                sporting_name: ctx.player.sporting_name,
                date_of_birth: ctx.player.date_of_birth,
                nationality: ctx.player.nationality,
                dominant_foot: ctx.player.dominant_foot,
                height_cm: ctx.player.height_cm,
                weight_kg: ctx.player.weight_kg,
                jersey_number: ctx.player.jersey_number,
                positions: ctx.player.positions,
              }
            : null,
          consents: consentsRes.data || [],
          privacy_requests: requestsRes.data || [],
          wellness_checkins: wellnessRes.data || [],
          rpe_entries: rpeRes.data || [],
          injuries: injuriesRes.data || [],
        },
      });
    }

    if (action === "request_deletion") {
      const { data: existingPending } = await supabase
        .from("player_privacy_requests")
        .select("id")
        .eq("user_id", user.id)
        .eq("request_type", "account_deletion")
        .eq("status", "pending")
        .limit(1)
        .maybeSingle();

      if (existingPending) {
        return NextResponse.json({
          success: true,
          alreadyPending: true,
          message: "Ya tienes una solicitud de eliminación pendiente de tramitación.",
        });
      }

      const { data: created, error } = await supabase
        .from("player_privacy_requests")
        .insert({
          user_id: user.id,
          request_type: "account_deletion",
          status: "pending",
          details: {
            email: user.email,
            requested_at: nowIso,
          },
        })
        .select("id, request_type, status, created_at")
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        request: created,
        message: "Solicitud de eliminación registrada correctamente.",
      });
    }

    return NextResponse.json({ error: "Acción no válida." }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
