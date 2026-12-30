import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { invalidateOrgData, invalidateUserContext } from "@/features/analysis/cache/layer";
import {
  filterOrganizationSettingsForRole,
  getReadableSettingKeysForRole,
  getWritableSettingKeysForRole,
} from "@/lib/settings/access";

/**
 * Helper to resolve the active organization ID for the authenticated user.
 */
async function resolveActiveOrganization(supabase: any, userId: string, requestedOrgId?: string) {
  const cookieStore = await cookies();
  const activeOrgCookie = requestedOrgId || cookieStore.get("cl_active_org_id")?.value;

  if (activeOrgCookie) {
    const { data: specificRole } = await supabase
      .from("user_organization_roles")
      .select("organization_id, role, organizations(id, name, settings)")
      .eq("user_id", userId)
      .eq("organization_id", activeOrgCookie)
      .limit(1)
      .maybeSingle();

    if (specificRole?.organization_id) {
      return {
        organizationId: specificRole.organization_id,
        role: specificRole.role,
        orgData: specificRole.organizations,
      };
    }
  }

  // Fallback: Primary role for user
  const { data: primaryRole, error: roleError } = await supabase
    .from("user_organization_roles")
    .select("organization_id, role, organizations(id, name, settings)")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (roleError || !primaryRole?.organization_id) {
    return null;
  }

  return {
    organizationId: primaryRole.organization_id,
    role: primaryRole.role,
    orgData: primaryRole.organizations,
  };
}

export async function GET(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const requestedOrgId = searchParams.get("org_id") || undefined;
    const scope = searchParams.get("scope") || undefined;

    const resolved = await resolveActiveOrganization(supabase, user.id, requestedOrgId);

    if (!resolved) {
      return NextResponse.json({ error: "No se encontró organización activa" }, { status: 404 });
    }

    const dbSettings = (resolved.orgData as any)?.settings || {};

    // Players never receive club settings (except explicit routines scope for /performance/routines)
    if (resolved.role === "player") {
      const playerSettings =
        scope === "routines" && dbSettings.performance_routines !== undefined
          ? { performance_routines: dbSettings.performance_routines }
          : {};
      return NextResponse.json({
        success: true,
        organization_id: resolved.organizationId,
        is_gps_enabled: false,
        settings: playerSettings,
      });
    }

    const readableKeys = getReadableSettingKeysForRole(resolved.role);
    const filteredSettings = filterOrganizationSettingsForRole(resolved.role, dbSettings);
    const isGpsEnabled =
      readableKeys.has("is_gps_enabled") && dbSettings.is_gps_enabled !== undefined
        ? Boolean(dbSettings.is_gps_enabled)
        : readableKeys.has("is_gps_enabled");

    return NextResponse.json({
      success: true,
      organization_id: resolved.organizationId,
      is_gps_enabled: isGpsEnabled,
      ...(readableKeys.has("gps_provider") && dbSettings.gps_provider
        ? { gps_provider: dbSettings.gps_provider }
        : {}),
      settings: filteredSettings,
    });
  } catch (err: any) {
    console.error("GET /api/organization/settings error:", err);
    return NextResponse.json({ error: err.message || "Error al obtener configuración" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const body = await req.json();
    const { settingsToUpdate, organization_id: requestedOrgId } = body;

    if (!settingsToUpdate || typeof settingsToUpdate !== "object" || Array.isArray(settingsToUpdate)) {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 });
    }

    const resolved = await resolveActiveOrganization(supabase, user.id, requestedOrgId);

    if (!resolved) {
      return NextResponse.json({ error: "Organización activa no encontrada" }, { status: 404 });
    }

    const writableKeys = getWritableSettingKeysForRole(resolved.role);
    if (writableKeys.size === 0) {
      return NextResponse.json({ error: "Permisos insuficientes" }, { status: 403 });
    }

    const targetOrgId = resolved.organizationId;
    const requestedKeys = Object.keys(settingsToUpdate);
    const filteredUpdate: Record<string, any> = {};
    for (const key of requestedKeys) {
      if (writableKeys.has(key)) {
        filteredUpdate[key] = settingsToUpdate[key];
      }
    }

    if (requestedKeys.length > 0 && Object.keys(filteredUpdate).length === 0) {
      return NextResponse.json(
        { error: "No tienes permisos para modificar estos ajustes." },
        { status: 403 }
      );
    }

    const currentSettings = (resolved.orgData as any)?.settings || {};
    const mergedSettings = {
      ...currentSettings,
      ...filteredUpdate,
    };

    const { data: updatedOrg, error: updateErr } = await supabase
      .from("organizations")
      .update({ settings: mergedSettings })
      .eq("id", targetOrgId)
      .select("id, settings")
      .single();

    if (updateErr || !updatedOrg) {
      console.error("Error performing UPDATE on organizations table:", updateErr);
      return NextResponse.json({ error: updateErr?.message || "Error al actualizar fila" }, { status: 500 });
    }

    invalidateOrgData(targetOrgId);
    invalidateUserContext(user.id);

    const updatedSettings = updatedOrg.settings || {};
    const readableKeys = getReadableSettingKeysForRole(resolved.role);
    const filteredResponse = filterOrganizationSettingsForRole(resolved.role, updatedSettings);
    const finalGpsState =
      readableKeys.has("is_gps_enabled") && updatedSettings.is_gps_enabled !== undefined
        ? Boolean(updatedSettings.is_gps_enabled)
        : readableKeys.has("is_gps_enabled");

    return NextResponse.json({
      success: true,
      organization_id: targetOrgId,
      is_gps_enabled: finalGpsState,
      ...(readableKeys.has("gps_provider") && updatedSettings.gps_provider
        ? { gps_provider: updatedSettings.gps_provider }
        : {}),
      settings: filteredResponse,
    });
  } catch (err: any) {
    console.error("PATCH /api/organization/settings error:", err);
    return NextResponse.json({ error: err.message || "Error interno al guardar" }, { status: 500 });
  }
}
