import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createOrganizationInvitation, isInvitationExpired } from "@/lib/auth/invitations";

// GET /api/organization/invitations?token=xxx -> Read invitation details for signup form
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");

  if (!token) {
    return NextResponse.json({ error: "Falta el token de invitación." }, { status: 400 });
  }

  try {
    const adminSupabase = createAdminClient();
    const { data: invitation, error } = await adminSupabase
      .from("player_invitations")
      .select("email, full_name, role, status, token, expires_at, organizations(name)")
      .eq("token", token)
      .single();

    if (error || !invitation) {
      return NextResponse.json({ error: "Invitación no encontrada o token inválido." }, { status: 404 });
    }

    if (invitation.status !== "pending") {
      return NextResponse.json({ error: "Esta invitación ya ha sido utilizada." }, { status: 400 });
    }

    if (isInvitationExpired(invitation.expires_at)) {
      return NextResponse.json(
        { error: "Esta invitación ha expirado. Solicita una nueva al administrador del club." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      invitation: {
        email: invitation.email,
        fullName: invitation.full_name,
        role: invitation.role,
        organizationName: (invitation as any).organizations?.name || "tu club",
        token: invitation.token,
        expiresAt: invitation.expires_at,
      },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

const INVITE_ALLOWED_ROLES = new Set([
  "super_admin",
  "club_admin",
  "head_coach",
  "academy_director",
  "academy_coordinator",
]);

// POST /api/organization/invitations -> Create invitation & send email (unified service)
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { data: orgRole } = await supabase
      .from("user_organization_roles")
      .select("organization_id, role, organizations(name)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!orgRole?.organization_id || !orgRole.role || !INVITE_ALLOWED_ROLES.has(orgRole.role)) {
      return NextResponse.json(
        { error: "Forbidden: permisos insuficientes para invitar usuarios" },
        { status: 403 }
      );
    }

    const { email, fullName, role = "player", teamId } = await request.json();

    if (role === "super_admin" && orgRole.role !== "super_admin") {
      return NextResponse.json(
        { error: "Forbidden: no puedes invitar con rol super_admin" },
        { status: 403 }
      );
    }

    if (!email || !fullName) {
      return NextResponse.json(
        { error: "El correo y el nombre completo son obligatorios" },
        { status: 400 }
      );
    }

    const orgName = (orgRole as any).organizations?.name || "ClubLab";
    const result = await createOrganizationInvitation({
      organizationId: orgRole.organization_id,
      orgName,
      email,
      fullName,
      role,
      teamId: teamId || null,
      sendEmail: true,
    });

    return NextResponse.json({
      success: true,
      isExisting: result.isExisting,
      emailSent: result.emailSent,
      invitation: {
        id: result.invitation.id,
        email: result.invitation.email,
        token: result.invitation.token,
        expiresAt: result.invitation.expires_at,
        invitationUrl: result.invitationUrl,
      },
    });
  } catch (e: any) {
    console.error("[POST /api/organization/invitations] Error:", e.message);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
