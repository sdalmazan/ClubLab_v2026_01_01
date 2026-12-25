import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSuperAdminUser, SUPER_ADMIN_EMAILS } from "@/lib/permissions/roleOverride";

const ADMIN_ROLES = new Set(["super_admin", "club_admin", "academy_director"]);

async function resolveCallerAdminContext(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  user: { id: string; email?: string | null; user_metadata?: Record<string, any> }
): Promise<{
  orgId: string;
  isSuperAdmin: boolean;
  role: string;
} | { error: NextResponse }> {
  const { data: callerRoles } = await supabaseAdmin
    .from("user_organization_roles")
    .select("organization_id, role")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  const isSuperAdmin =
    isSuperAdminUser((callerRoles?.[0]?.role || "player") as any, user.email) ||
    Boolean(callerRoles?.some((r) => r.role === "super_admin"));

  const adminRoleRow = callerRoles?.find((r) => ADMIN_ROLES.has(r.role));
  const primaryRow = adminRoleRow || callerRoles?.[0];

  if (!primaryRow?.organization_id) {
    return {
      error: NextResponse.json({ error: "Sin organización activa" }, { status: 403 }),
    };
  }

  if (!isSuperAdmin && !adminRoleRow) {
    return {
      error: NextResponse.json({ error: "Permisos insuficientes para gestionar roles" }, { status: 403 }),
    };
  }

  return {
    orgId: primaryRow.organization_id,
    isSuperAdmin,
    role: primaryRow.role,
  };
}

export async function GET(request: Request) {
  try {
    const supabaseAdmin = createAdminClient();
    const supabase = await createServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const ctx = await resolveCallerAdminContext(supabaseAdmin, user);
    if ("error" in ctx) return ctx.error;

    const { orgId, isSuperAdmin: isRequesterSuperAdmin } = ctx;

    // Fetch all existing roles strictly for this organization
    const { data: roles, error: rolesErr } = await supabaseAdmin
      .from("user_organization_roles")
      .select(`
        id,
        user_id,
        organization_id,
        team_id,
        role,
        created_at
      `)
      .eq("organization_id", orgId);

    if (rolesErr) throw rolesErr;

    // Fetch auth details ONLY for users belonging to this organization (no global listUsers / no auto-link)
    const uniqueUserIds = Array.from(new Set((roles || []).map((r) => r.user_id).filter(Boolean)));
    const authUsersResults = await Promise.all(
      uniqueUserIds.map(async (uid) => {
        try {
          const { data } = await supabaseAdmin.auth.admin.getUserById(uid);
          return data?.user || null;
        } catch {
          return null;
        }
      })
    );
    const authUsersMap = new Map(
      authUsersResults.filter(Boolean).map((u) => [u!.id, u!])
    );

    const merged = (roles || []).map((r) => {
      const authUser = authUsersMap.get(r.user_id);
      const isAdmin =
        r.role === "super_admin" ||
        r.role === "club_admin" ||
        (r as any).is_admin === true ||
        authUser?.user_metadata?.is_admin === true;

      let displayName = authUser?.user_metadata?.full_name || authUser?.user_metadata?.name;
      if (!displayName && authUser?.email) {
        displayName = authUser.email.split("@")[0].replace(".", " ");
      }

      return {
        id: r.id,
        user_id: r.user_id,
        organization_id: r.organization_id,
        role: r.role,
        is_admin: Boolean(isAdmin),
        created_at: r.created_at,
        email: authUser?.email || "Sin correo",
        full_name: displayName || "Miembro del Equipo",
        is_pending: false,
      };
    });

    // Fetch invitations strictly for this organization
    const { data: invitations } = await supabaseAdmin
      .from("player_invitations")
      .select("id, organization_id, email, full_name, role, status, created_at")
      .eq("organization_id", orgId);

    (invitations || []).forEach((inv) => {
      const invEmail = (inv.email || "").toLowerCase().trim();
      if (!invEmail) return;

      const alreadyInMerged = merged.some((m) => m.email.toLowerCase().trim() === invEmail);
      if (alreadyInMerged) return;

      merged.push({
        id: inv.id,
        user_id: `invitation_${inv.id}`,
        organization_id: inv.organization_id,
        role: inv.role || "coach",
        is_admin: false,
        created_at: inv.created_at,
        email: inv.email,
        full_name: inv.full_name || inv.email.split("@")[0],
        is_pending: inv.status !== "accepted",
      });
    });

    const filteredMerged = isRequesterSuperAdmin
      ? merged
      : merged.filter((m) => {
          const isSuper = m.role === "super_admin" || (m.email && SUPER_ADMIN_EMAILS.includes(m.email.toLowerCase().trim()));
          return !isSuper;
        });

    return NextResponse.json({ members: filteredMerged, isSuperAdmin: isRequesterSuperAdmin });
  } catch (err: any) {
    console.error("GET /api/organization/roles error:", err);
    return NextResponse.json({ error: err.message || "Error al obtener miembros" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const supabaseAdmin = createAdminClient();
    const supabase = await createServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const ctx = await resolveCallerAdminContext(supabaseAdmin, user);
    if ("error" in ctx) return ctx.error;

    const { orgId: callerOrgId, isSuperAdmin: isRequesterSuperAdmin } = ctx;
    const { userId, role, organizationId, isAdmin } = await request.json();

    if (!userId || !role) {
      return NextResponse.json({ error: "Faltan campos requeridos: userId y role" }, { status: 400 });
    }

    const targetOrgId = isRequesterSuperAdmin && organizationId ? organizationId : callerOrgId;

    if (!isRequesterSuperAdmin) {
      if (organizationId && organizationId !== callerOrgId) {
        return NextResponse.json({ error: "No autorizado para gestionar otra organización" }, { status: 403 });
      }
      if (role === "super_admin") {
        return NextResponse.json({ error: "No tienes permisos para asignar el rol de Super Administrador" }, { status: 403 });
      }

      if (typeof userId === "string" && !userId.startsWith("invitation_")) {
        // Verify target belongs to caller's org and is not super_admin
        const { data: targetOrgRole } = await supabaseAdmin
          .from("user_organization_roles")
          .select("role")
          .eq("user_id", userId)
          .eq("organization_id", callerOrgId)
          .maybeSingle();

        if (!targetOrgRole) {
          return NextResponse.json({ error: "Usuario no pertenece a tu organización" }, { status: 403 });
        }
        if (targetOrgRole.role === "super_admin") {
          return NextResponse.json({ error: "No tienes permisos para modificar a un Super Administrador" }, { status: 403 });
        }

        const { data: targetAuthUser } = await supabaseAdmin.auth.admin.getUserById(userId);
        if (
          targetAuthUser?.user?.email &&
          SUPER_ADMIN_EMAILS.includes(targetAuthUser.user.email.toLowerCase().trim())
        ) {
          return NextResponse.json({ error: "No tienes permisos para modificar a un Super Administrador" }, { status: 403 });
        }
      }
    }

    // Handle invitation row updates (scoped to targetOrgId)
    if (typeof userId === "string" && userId.startsWith("invitation_")) {
      const invId = userId.replace("invitation_", "");
      const { data: inv, error: invErr } = await supabaseAdmin
        .from("player_invitations")
        .update({ role })
        .eq("id", invId)
        .eq("organization_id", targetOrgId)
        .select("email, organization_id")
        .maybeSingle();

      if (invErr || !inv) {
        return NextResponse.json({ error: "Invitación no encontrada en tu organización" }, { status: 404 });
      }

      return NextResponse.json({ success: true });
    }

    // Standard UUID Auth User role update (strictly scoped to targetOrgId)
    const { error: upsertErr } = await supabaseAdmin
      .from("user_organization_roles")
      .upsert(
        {
          user_id: userId,
          organization_id: targetOrgId,
          role,
        },
        { onConflict: "user_id,organization_id" }
      );

    if (upsertErr) {
      console.error("Error upserting user_organization_roles:", upsertErr);
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }

    // Synchronize in Auth user_metadata preserving existing fields
    try {
      const { data: targetAuth } = await supabaseAdmin.auth.admin.getUserById(userId);
      await supabaseAdmin.auth.admin.updateUserById(userId, {
        user_metadata: {
          ...(targetAuth?.user?.user_metadata || {}),
          organization_id: targetOrgId,
          role,
          is_admin: isAdmin ?? (role === "club_admin" || role === "super_admin"),
        },
      });
    } catch (e: any) {
      console.error("Error updating user_metadata:", e.message);
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("PUT /api/organization/roles error:", err);
    return NextResponse.json({ error: err.message || "Error al actualizar rol" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const supabaseAdmin = createAdminClient();
    const supabase = await createServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const ctx = await resolveCallerAdminContext(supabaseAdmin, user);
    if ("error" in ctx) return ctx.error;

    const { orgId: callerOrgId, isSuperAdmin: isRequesterSuperAdmin } = ctx;
    const { email, fullName, role = "head_coach", organizationId } = await request.json();

    if (!email || typeof email !== "string") {
      return NextResponse.json({ error: "El correo es obligatorio" }, { status: 400 });
    }

    if (!isRequesterSuperAdmin) {
      if (organizationId && organizationId !== callerOrgId) {
        return NextResponse.json({ error: "No autorizado para invitar a otra organización" }, { status: 403 });
      }
      if (role === "super_admin") {
        return NextResponse.json({ error: "No tienes permisos para asignar el rol de Super Administrador" }, { status: 403 });
      }
    }

    const targetOrgId = isRequesterSuperAdmin && organizationId ? organizationId : callerOrgId;
    const cleanEmail = email.toLowerCase().trim();

    // Check if an existing invitation is already pending for this email in this org
    const { data: existingInv } = await supabaseAdmin
      .from("player_invitations")
      .select("*")
      .eq("organization_id", targetOrgId)
      .ilike("email", cleanEmail)
      .eq("status", "pending")
      .limit(1)
      .maybeSingle();

    if (existingInv) {
      return NextResponse.json({ success: true, invitation: existingInv, isExisting: true });
    }

    // Create invitation in player_invitations (do not silently pull arbitrary cross-org Auth users)
    const token = crypto.randomUUID();
    const { data: newInv, error: invErr } = await supabaseAdmin
      .from("player_invitations")
      .insert({
        organization_id: targetOrgId,
        email: cleanEmail,
        full_name: (fullName && typeof fullName === "string" && fullName.trim()) || cleanEmail.split("@")[0],
        role,
        token,
        status: "pending",
      })
      .select()
      .single();

    if (invErr) throw invErr;

    return NextResponse.json({ success: true, invitation: newInv, isExisting: false });
  } catch (err: any) {
    console.error("POST /api/organization/roles error:", err);
    return NextResponse.json({ error: err.message || "Error al invitar/vincular miembro" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const supabaseAdmin = createAdminClient();
    const supabase = await createServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const ctx = await resolveCallerAdminContext(supabaseAdmin, user);
    if ("error" in ctx) return ctx.error;

    const { orgId: callerOrgId, isSuperAdmin: isRequesterSuperAdmin } = ctx;
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const organizationId = searchParams.get("organizationId");

    if (!userId) {
      return NextResponse.json({ error: "Falta userId" }, { status: 400 });
    }

    if (!isRequesterSuperAdmin && organizationId && organizationId !== callerOrgId) {
      return NextResponse.json({ error: "No autorizado para eliminar miembros de otra organización" }, { status: 403 });
    }

    const targetOrgId = isRequesterSuperAdmin && organizationId ? organizationId : callerOrgId;

    if (!userId.startsWith("invitation_")) {
      const { data: targetRole } = await supabaseAdmin
        .from("user_organization_roles")
        .select("role")
        .eq("user_id", userId)
        .eq("organization_id", targetOrgId)
        .maybeSingle();

      if (!targetRole && !isRequesterSuperAdmin) {
        return NextResponse.json({ error: "Usuario no pertenece a tu organización" }, { status: 403 });
      }

      if (!isRequesterSuperAdmin && targetRole?.role === "super_admin") {
        return NextResponse.json({ error: "No tienes permisos para eliminar a un Super Administrador" }, { status: 403 });
      }
    }

    if (userId.startsWith("invitation_")) {
      const invId = userId.replace("invitation_", "");
      await supabaseAdmin
        .from("player_invitations")
        .delete()
        .eq("id", invId)
        .eq("organization_id", targetOrgId);
    } else {
      await supabaseAdmin
        .from("user_organization_roles")
        .delete()
        .eq("user_id", userId)
        .eq("organization_id", targetOrgId);
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("DELETE /api/organization/roles error:", err);
    return NextResponse.json({ error: err.message || "Error al eliminar miembro" }, { status: 500 });
  }
}
