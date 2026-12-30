"use client";

import { useState, useEffect } from "react";
import { PhysioWorkspace } from "@/components/injuries/PhysioWorkspace";
import { createClient } from "@/lib/supabase/client";
import {
  DEFAULT_MEDICAL_CAPABILITIES,
  resolveMedicalCapabilities,
  type MedicalCapabilitiesConfig,
} from "@/lib/permissions/medicalCapabilities";

export default function InjuriesPage() {
  const [players, setPlayers] = useState<any[]>([]);
  const [userRole, setUserRole] = useState<string>("physio");
  const [medicalCapabilities, setMedicalCapabilities] = useState<MedicalCapabilitiesConfig>(
    DEFAULT_MEDICAL_CAPABILITIES
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadPageData() {
      try {
        setLoading(true);
        const supabase = createClient();

        // Fetch auth user, players, and org settings in parallel
        const [userRes, playersRes, settingsRes] = await Promise.all([
          supabase.auth.getUser(),
          fetch("/api/players"),
          fetch("/api/organization/settings"),
        ]);

        if (userRes.data?.user) {
          const { data: orgRole } = await supabase
            .from("user_organization_roles")
            .select("role")
            .eq("user_id", userRes.data.user.id)
            .maybeSingle();

          let resolvedRole = orgRole?.role;
          if (!resolvedRole) {
            const { data: pData } = await supabase
              .from("players")
              .select("id")
              .or(`user_id.eq.${userRes.data.user.id},email.ilike.${userRes.data.user.email}`)
              .limit(1)
              .maybeSingle();
            if (pData) resolvedRole = "player";
          }

          if (resolvedRole === "player") {
            window.location.href = "/player";
            return;
          }

          // Respect superadmin simulated role cookie if present
          let activeRole = resolvedRole;
          if (resolvedRole === "super_admin" && typeof document !== "undefined") {
            const match = document.cookie.match(/(?:^|;\s*)cl_role_override=([^;]+)/);
            if (match?.[1]) {
              activeRole = decodeURIComponent(match[1]);
            }
          }

          if (activeRole) {
            setUserRole(activeRole);
          }
        }

        if (playersRes.ok) {
          const data = await playersRes.json();
          setPlayers(data.players || []);
        }

        if (settingsRes.ok) {
          const sData = await settingsRes.json();
          setMedicalCapabilities(resolveMedicalCapabilities(sData?.settings));
        }
      } catch (err) {
        console.error("Error loading injuries page:", err);
      } finally {
        setLoading(false);
      }
    }

    loadPageData();
  }, []);

  if (loading) {
    return (
      <div className="p-8 text-center text-xs text-muted-foreground">
        Cargando área médica y readaptación...
      </div>
    );
  }

  return (
    <PhysioWorkspace
      squadPlayers={players}
      userRole={userRole}
      medicalCapabilities={medicalCapabilities}
    />
  );
}
