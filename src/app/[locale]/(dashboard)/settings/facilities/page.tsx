import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getServerUserRole } from "@/lib/permissions/serverRole";
import { canAccessSettingsTab } from "@/lib/settings/access";
import { FacilitiesClient } from "./FacilitiesClient";

export default async function FacilitiesPage() {
  const ctx = await getServerUserRole();

  if (!canAccessSettingsTab(ctx.role, "planning")) {
    redirect("/settings");
  }

  const orgId = ctx.organizationId ?? "";
  let initialDefaultFacilityId: string | null = null;

  if (orgId) {
    const supabase = await createClient();
    const { data: org } = await supabase
      .from("organizations")
      .select("settings")
      .eq("id", orgId)
      .maybeSingle();

    initialDefaultFacilityId = (org?.settings as any)?.default_facility_id ?? null;
  }

  return (
    <FacilitiesClient
      organizationId={orgId}
      initialDefaultFacilityId={initialDefaultFacilityId}
    />
  );
}
