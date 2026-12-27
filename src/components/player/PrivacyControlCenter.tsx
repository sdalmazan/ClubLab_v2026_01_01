"use client";

import React, { useState, useEffect } from "react";
import { ShieldCheck, Download, Trash2, CheckCircle2, Lock, FileText, AlertTriangle } from "lucide-react";

export function PrivacyControlCenter() {
  const [healthConsent, setHealthConsent] = useState(true);
  const [analyticsConsent, setAnalyticsConsent] = useState(true);
  const [loading, setLoading] = useState(true);
  const [savingType, setSavingType] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteRequested, setDeleteRequested] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/player/privacy")
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && Array.isArray(data.consents)) {
          const health = data.consents.find((c: any) => c.consent_type === "health_data_tracking");
          const analytics = data.consents.find((c: any) => c.consent_type === "performance_analytics");
          if (health) setHealthConsent(Boolean(health.accepted));
          if (analytics) setAnalyticsConsent(Boolean(analytics.accepted));
        }
        if (Array.isArray(data?.requests)) {
          const hasPendingDeletion = data.requests.some(
            (r: any) => r.request_type === "account_deletion" && r.status === "pending"
          );
          if (hasPendingDeletion) setDeleteRequested(true);
        }
      })
      .catch(() => setError("No se pudo cargar tu estado de privacidad."))
      .finally(() => setLoading(false));
  }, []);

  const handleToggleConsent = async (consentType: "health_data_tracking" | "performance_analytics", nextValue: boolean) => {
    setError(null);
    setSavingType(consentType);
    try {
      const res = await fetch("/api/player/privacy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_consent", consentType, accepted: nextValue }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "No se pudo guardar el consentimiento.");
        return;
      }
      if (consentType === "health_data_tracking") setHealthConsent(nextValue);
      if (consentType === "performance_analytics") setAnalyticsConsent(nextValue);
    } catch {
      setError("Error de conexión al actualizar consentimiento.");
    } finally {
      setSavingType(null);
    }
  };

  const handleExportData = async () => {
    setError(null);
    setIsExporting(true);
    try {
      const res = await fetch("/api/player/privacy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "export_data" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.export) {
        setError(data.error || "No se pudieron exportar tus datos.");
        return;
      }

      const blob = new Blob([JSON.stringify(data.export, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `clublab_mis_datos_${new Date().toISOString().split("T")[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);

      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 4000);
    } catch {
      setError("Error de conexión al generar la exportación.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleConfirmDelete = async () => {
    setError(null);
    try {
      const res = await fetch("/api/player/privacy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request_deletion" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "No se pudo registrar la solicitud de eliminación.");
        return;
      }
      setDeleteRequested(true);
      setDeleteModalOpen(false);
    } catch {
      setError("Error de conexión al registrar la solicitud.");
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="rounded-lg border border-border bg-card p-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-secondary text-primary rounded-md border border-border">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-foreground tracking-tight">Privacidad y Gobierno del Dato</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Control real de tus consentimientos, exportación y derechos RGPD
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-destructive/10 border border-destructive/25 text-destructive text-xs">
          {error}
        </div>
      )}

      {/* Mis Consentimientos */}
      <div className="rounded-lg border border-border bg-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-primary" />
          <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider">
            Mis Consentimientos
          </h3>
        </div>

        <div className="divide-y divide-border">
          <div className="flex items-center justify-between gap-4 py-3 first:pt-1">
            <div>
              <p className="text-xs font-medium text-foreground">Seguimiento de Datos de Salud y Lesiones</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Permite a los servicios médicos contextualizar tus cuestionarios wellness (v1.0).
              </p>
            </div>
            <button
              disabled={loading || savingType === "health_data_tracking"}
              onClick={() => handleToggleConsent("health_data_tracking", !healthConsent)}
              className={`w-11 h-6 rounded-full p-1 transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${
                healthConsent ? "bg-primary" : "bg-secondary border border-border"
              }`}
              aria-label="Alternar consentimiento de salud"
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                  healthConsent ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 py-3 last:pb-1">
            <div>
              <p className="text-xs font-medium text-foreground">Analítica de Rendimiento Deportivo</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Permite generar tendencias y comparativas de rendimiento (v1.0).
              </p>
            </div>
            <button
              disabled={loading || savingType === "performance_analytics"}
              onClick={() => handleToggleConsent("performance_analytics", !analyticsConsent)}
              className={`w-11 h-6 rounded-full p-1 transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${
                analyticsConsent ? "bg-primary" : "bg-secondary border border-border"
              }`}
              aria-label="Alternar consentimiento de analítica"
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                  analyticsConsent ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Quién puede acceder */}
      <div className="rounded-lg border border-border bg-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-primary" />
          <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider">
            ¿Quién puede ver mis datos?
          </h3>
        </div>

        <div className="divide-y divide-border text-xs">
          <div className="py-2.5 flex justify-between items-center gap-2">
            <span className="text-foreground">Lesiones confidenciales y diagnósticos</span>
            <span className="text-[10px] font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-md border border-primary/25 shrink-0">
              Solo Médico / Fisio
            </span>
          </div>
          <div className="py-2.5 flex justify-between items-center gap-2">
            <span className="text-foreground">Fatiga, descanso y carga (RPE)</span>
            <span className="text-[10px] font-medium text-foreground bg-secondary px-2 py-0.5 rounded-md border border-border shrink-0">
              Cuerpo Técnico
            </span>
          </div>
          <div className="py-2.5 flex justify-between items-center gap-2">
            <span className="text-foreground">Perfil deportivo y estadísticas</span>
            <span className="text-[10px] font-medium text-muted-foreground bg-background px-2 py-0.5 rounded-md border border-border shrink-0">
              Mi Club
            </span>
          </div>
        </div>
      </div>

      {/* Derechos ARCO / RGPD */}
      <div className="rounded-lg border border-border bg-card p-5 space-y-3">
        <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider">
          Derechos RGPD (Portabilidad y Supresión)
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            onClick={handleExportData}
            disabled={isExporting}
            className="py-2.5 px-4 bg-secondary hover:bg-secondary/80 text-foreground font-medium text-xs rounded-md flex items-center justify-center gap-2 border border-border transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-primary" />
            <span>{isExporting ? "Exportando..." : "Descargar mis datos (.JSON)"}</span>
          </button>

          <button
            onClick={() => setDeleteModalOpen(true)}
            disabled={deleteRequested}
            className="py-2.5 px-4 bg-destructive/10 hover:bg-destructive/20 text-destructive font-medium text-xs rounded-md flex items-center justify-center gap-2 border border-destructive/25 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" />
            <span>{deleteRequested ? "Eliminación solicitada" : "Solicitar eliminación"}</span>
          </button>
        </div>

        {exportSuccess && (
          <div className="flex items-center gap-2 text-xs text-primary bg-primary/10 p-3 rounded-md border border-primary/25">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Tus datos reales se han descargado en formato JSON.</span>
          </div>
        )}

        {deleteRequested && (
          <div className="flex items-center gap-2 text-xs text-amber-400 bg-amber-500/10 p-3 rounded-md border border-amber-500/20">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Solicitud de eliminación registrada en la base de datos. El administrador la tramitará en 48 h.</span>
          </div>
        )}
      </div>

      {/* Confirmación de borrado */}
      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card max-w-md w-full rounded-lg p-5 border border-border space-y-4">
            <div className="flex items-center gap-2.5 text-destructive">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="text-sm font-semibold text-foreground">¿Solicitar eliminación de cuenta?</h3>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Esta solicitud quedará registrada en el sistema bajo el Derecho al Olvido (Art. 17 RGPD) para su tramitación por el administrador de tu club.
            </p>
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => setDeleteModalOpen(false)}
                className="flex-1 py-2 bg-secondary text-foreground border border-border font-medium text-xs rounded-md cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmDelete}
                className="flex-1 py-2 bg-destructive text-destructive-foreground font-medium text-xs rounded-md cursor-pointer"
              >
                Confirmar solicitud
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
