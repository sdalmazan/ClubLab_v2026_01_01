import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getServerUserRole } from "@/lib/permissions/serverRole";
import {
  filterOrganizationSettingsForRole,
  resolveSafeSettingsTab,
} from "@/lib/settings/access";
import { SettingsForm } from "./SettingsForm";

export const metadata: Metadata = {
  title: "Ajustes — ClubLab",
  description: "Gestiona tu perfil, seguridad y las opciones de configuración de tu rol",
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const ctx = await getServerUserRole();
  const params = await searchParams;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const role = ctx.role;
  const orgId = ctx.organizationId ?? "";
  let orgName = "Sin organización";
  let filteredSettings: Record<string, any> = {};

  if (orgId) {
    if (role === "player") {
      // Players only receive the club name — zero organization settings exposed
      const { data: org } = await supabase
        .from("organizations")
        .select("name")
        .eq("id", orgId)
        .maybeSingle();
      orgName = org?.name ?? "Sin organización";
    } else {
      const { data: org } = await supabase
        .from("organizations")
        .select("name, settings")
        .eq("id", orgId)
        .maybeSingle();
      orgName = org?.name ?? "Sin organización";
      filteredSettings = filterOrganizationSettingsForRole(role, (org?.settings as any) ?? {});
    }
  }

  const fullName =
    user?.user_metadata?.full_name ??
    ctx.email?.split("@")[0] ??
    "Usuario";
  const initialTab = resolveSafeSettingsTab(role, params?.tab);

  return (
    <div className="animate-fade-in space-y-5">
      <div className="border-b border-white/10 pb-4">
        <h1 className="text-xl font-semibold text-white tracking-tight">
          Ajustes
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          {role === "player"
            ? "Gestiona tu cuenta personal, contraseña y accesos rápidos."
            : "Opciones adaptadas a tu perfil y permisos dentro del club."}
        </p>
      </div>

      <SettingsForm
        initialEmail={ctx.email}
        initialName={fullName}
        role={role}
        organizationName={orgName}
        organizationId={orgId}
        organizationSettings={filteredSettings}
        initialTab={initialTab}
      />
    </div>
  );
}
