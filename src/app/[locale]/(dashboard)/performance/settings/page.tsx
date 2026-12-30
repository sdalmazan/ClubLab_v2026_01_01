import { redirect } from "next/navigation";
import { PerformanceSubNav } from "@/components/performance/PerformanceSubNav";
import { PerformanceSettingsTab } from "@/components/settings/PerformanceSettingsTab";
import { getServerUserRole } from "@/lib/permissions/serverRole";
import { getPerformanceSettingsMode } from "@/lib/settings/access";

export default async function PerformanceSettingsPage() {
  const ctx = await getServerUserRole();
  const mode = getPerformanceSettingsMode(ctx.role);

  if (mode === "none") {
    redirect(ctx.role === "player" ? "/player" : "/settings");
  }

  return (
    <div className="min-h-screen bg-slate-950 p-4 sm:p-6 md:p-8 text-slate-100 space-y-6 animate-fade-in">
      {mode === "full" && <PerformanceSubNav />}
      <PerformanceSettingsTab mode={mode} userRole={ctx.role} />
    </div>
  );
}
