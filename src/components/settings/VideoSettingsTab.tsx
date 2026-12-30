"use client";

import { useState } from "react";
import {
  Plus,
  Trash2,
  Save,
  Film,
  Video,
  Volume2,
  VolumeX,
  Sliders,
  Palette,
  Tag,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import {
  DEFAULT_VIDEO_SETTINGS,
  type VideoAnalysisSettings,
} from "@/lib/clublab/types";

interface VideoSettingsTabProps {
  initialSettings?: VideoAnalysisSettings;
  onSave: (settings: VideoAnalysisSettings) => Promise<void>;
}

export function VideoSettingsTab({ initialSettings, onSave }: VideoSettingsTabProps) {
  const [settings, setSettings] = useState<VideoAnalysisSettings>(
    initialSettings || DEFAULT_VIDEO_SETTINGS
  );
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // New action form state
  const [newActionName, setNewActionName] = useState("");
  const [newActionColor, setNewActionColor] = useState("#10b981");

  // New descriptor form state
  const [newDescriptorName, setNewDescriptorName] = useState("");

  const handleAddAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newActionName.trim()) return;

    const exists = settings.actionTypes.some(
      (a) => a.name.toLowerCase() === newActionName.trim().toLowerCase()
    );
    if (exists) return;

    setSettings((prev) => ({
      ...prev,
      actionTypes: [
        ...prev.actionTypes,
        { name: newActionName.trim(), color: newActionColor },
      ],
    }));
    setNewActionName("");
  };

  const handleRemoveAction = (index: number) => {
    setSettings((prev) => ({
      ...prev,
      actionTypes: prev.actionTypes.filter((_, i) => i !== index),
    }));
  };

  const handleUpdateActionColor = (index: number, color: string) => {
    setSettings((prev) => ({
      ...prev,
      actionTypes: prev.actionTypes.map((a, i) =>
        i === index ? { ...a, color } : a
      ),
    }));
  };

  const handleAddDescriptor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDescriptorName.trim()) return;

    const exists = settings.descriptors.some(
      (d) => d.name.toLowerCase() === newDescriptorName.trim().toLowerCase()
    );
    if (exists) return;

    setSettings((prev) => ({
      ...prev,
      descriptors: [
        ...prev.descriptors,
        { name: newDescriptorName.trim(), isDefault: false },
      ],
    }));
    setNewDescriptorName("");
  };

  const handleRemoveDescriptor = (index: number) => {
    setSettings((prev) => ({
      ...prev,
      descriptors: prev.descriptors.filter((_, i) => i !== index),
    }));
  };

  const handleSaveSettings = async () => {
    setSaving(true);
    setSuccess(false);
    setErrorMsg(null);
    try {
      await onSave(settings);
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3500);
    } catch (err: any) {
      console.error("Error saving video settings:", err);
      setErrorMsg(err?.message || "No se pudieron guardar los ajustes de vídeo.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-slate-900 border border-white/10 flex items-center justify-center text-emerald-400 shrink-0">
            <Film className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">Videoanálisis Táctico</h2>
            <p className="text-xs text-slate-400">
              Personaliza las etiquetas, colores, descriptores y preferencias de exportación de clips.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSaveSettings}
          disabled={saving}
          className="inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs px-4 py-2 rounded-xl transition-colors cursor-pointer disabled:opacity-50 shrink-0"
        >
          <Save className="h-3.5 w-3.5" />
          <span>{saving ? "Guardando..." : "Guardar ajustes"}</span>
        </button>
      </div>

      {success && (
        <div className="bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 p-3 rounded-xl text-xs flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>Ajustes de videoanálisis guardados correctamente.</span>
        </div>
      )}

      {errorMsg && (
        <div className="bg-rose-500/10 border border-rose-500/25 text-rose-300 p-3 rounded-xl text-xs flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Action Types */}
      <div className="bg-slate-900 border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-emerald-400" />
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200">
              Tipos de acción y colores
            </h3>
          </div>
          <span className="text-xxs font-mono text-slate-400 tabular-nums">
            {settings.actionTypes.length} configuradas
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
          {settings.actionTypes.map((action, idx) => (
            <div
              key={idx}
              className="bg-slate-950 border border-white/10 p-2.5 rounded-lg flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="color"
                  value={action.color}
                  onChange={(e) => handleUpdateActionColor(idx, e.target.value)}
                  className="h-5 w-5 rounded cursor-pointer bg-transparent border-0 shrink-0"
                  title="Cambiar color"
                />
                <span className="text-xs font-medium text-white truncate">{action.name}</span>
              </div>
              <button
                type="button"
                onClick={() => handleRemoveAction(idx)}
                className="text-slate-500 hover:text-rose-400 p-1 transition-colors cursor-pointer"
                title="Eliminar acción"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddAction} className="flex flex-wrap items-center gap-2.5 pt-1">
          <div className="flex items-center gap-2 bg-slate-950 border border-white/10 px-3 py-2 rounded-xl flex-1 min-w-[200px]">
            <input
              type="color"
              value={newActionColor}
              onChange={(e) => setNewActionColor(e.target.value)}
              className="h-5 w-5 rounded cursor-pointer bg-transparent border-0 shrink-0"
            />
            <input
              type="text"
              placeholder="Nueva acción (ej. Salida de balón)..."
              value={newActionName}
              onChange={(e) => setNewActionName(e.target.value)}
              className="bg-transparent text-xs text-white placeholder-slate-500 focus:outline-none w-full"
            />
          </div>
          <button
            type="submit"
            className="bg-slate-800 hover:bg-slate-700 border border-white/10 text-white font-medium text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Añadir acción</span>
          </button>
        </form>
      </div>

      {/* Descriptors */}
      <div className="bg-slate-900 border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-emerald-400" />
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200">
              Descriptores de evaluación
            </h3>
          </div>
          <span className="text-xxs font-mono text-slate-400 tabular-nums">
            {settings.descriptors.length} activos
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {settings.descriptors.map((desc, idx) => (
            <div
              key={idx}
              className="bg-slate-950 border border-white/10 px-3 py-1.5 rounded-lg flex items-center gap-2 text-xs text-slate-200"
            >
              <span>{desc.name}</span>
              <button
                type="button"
                onClick={() => handleRemoveDescriptor(idx)}
                className="text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                title="Eliminar descriptor"
              >
                ×
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddDescriptor} className="flex items-center gap-2.5 pt-1 max-w-md">
          <input
            type="text"
            placeholder="Añadir descriptor (ej. Buen repliegue)..."
            value={newDescriptorName}
            onChange={(e) => setNewDescriptorName(e.target.value)}
            className="bg-slate-950 border border-white/10 text-xs text-white placeholder-slate-500 rounded-xl px-3 py-2 focus:outline-none focus:border-emerald-500/40 flex-1"
          />
          <button
            type="submit"
            className="bg-slate-800 hover:bg-slate-700 border border-white/10 text-white font-medium text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Añadir</span>
          </button>
        </form>
      </div>

      {/* Cut Mode & Export */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-slate-900 border border-white/10 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
            <Sliders className="h-4 w-4 text-amber-400" />
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200">
              Modo de corte predeterminado
            </h3>
          </div>

          <div className="space-y-2.5">
            <label
              onClick={() => setSettings((prev) => ({ ...prev, defaultCutMode: "manual" }))}
              className={`p-3 rounded-lg border flex items-start gap-2.5 cursor-pointer transition-colors ${
                settings.defaultCutMode === "manual"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-white"
                  : "bg-slate-950 border-white/10 text-slate-400 hover:border-white/20"
              }`}
            >
              <input
                type="radio"
                name="cutMode"
                checked={settings.defaultCutMode === "manual"}
                onChange={() => setSettings((prev) => ({ ...prev, defaultCutMode: "manual" }))}
                className="mt-0.5"
              />
              <div>
                <span className="text-xs font-medium block text-white">Rango manual</span>
                <span className="text-xxs text-slate-400">
                  Marca el inicio en la barra de tiempo y elige el punto exacto de cierre.
                </span>
              </div>
            </label>

            <label
              onClick={() => setSettings((prev) => ({ ...prev, defaultCutMode: "auto_10s" }))}
              className={`p-3 rounded-lg border flex items-start gap-2.5 cursor-pointer transition-colors ${
                settings.defaultCutMode === "auto_10s"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-white"
                  : "bg-slate-950 border-white/10 text-slate-400 hover:border-white/20"
              }`}
            >
              <input
                type="radio"
                name="cutMode"
                checked={settings.defaultCutMode === "auto_10s"}
                onChange={() => setSettings((prev) => ({ ...prev, defaultCutMode: "auto_10s" }))}
                className="mt-0.5"
              />
              <div>
                <span className="text-xs font-medium block text-white">Automático (±5s)</span>
                <span className="text-xxs text-slate-400">
                  Captura 5 segundos antes y 5 después del instante actual.
                </span>
              </div>
            </label>
          </div>
        </div>

        <div className="bg-slate-900 border border-white/10 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
            <Video className="h-4 w-4 text-sky-400" />
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200">
              Exportación (.MP4)
            </h3>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between bg-slate-950 border border-white/10 p-3 rounded-lg">
              <div className="flex items-center gap-2.5">
                {settings.exportSettings.includeSound ? (
                  <Volume2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <VolumeX className="h-4 w-4 text-slate-500" />
                )}
                <div>
                  <span className="text-xs font-medium block text-white">Audio en vídeo exportado</span>
                  <span className="text-xxs text-slate-400">Incluir sonido ambiental</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    exportSettings: {
                      ...prev.exportSettings,
                      includeSound: !prev.exportSettings.includeSound,
                    },
                  }))
                }
                className={`w-10 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
                  settings.exportSettings.includeSound ? "bg-emerald-600" : "bg-slate-700"
                }`}
              >
                <div
                  className={`w-4 h-4 bg-white rounded-full transition-transform ${
                    settings.exportSettings.includeSound ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            <div className="bg-slate-950 border border-white/10 p-3 rounded-lg flex items-center justify-between">
              <div>
                <span className="text-xs font-medium block text-white">Resolución</span>
                <span className="text-xxs text-slate-400">Calidad de salida</span>
              </div>
              <select
                value={settings.exportSettings.resolution}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    exportSettings: {
                      ...prev.exportSettings,
                      resolution: e.target.value as "1080p" | "720p",
                    },
                  }))
                }
                className="bg-slate-900 border border-white/10 text-xs font-mono text-white rounded-lg px-2.5 py-1.5 focus:outline-none cursor-pointer"
              >
                <option value="1080p">1080p Full HD</option>
                <option value="720p">720p HD</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Local browser processing note */}
      <div className="bg-slate-900 border border-white/10 rounded-xl p-4 flex items-center justify-between gap-4">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-white">Procesado local en navegador</p>
          <p className="text-xxs text-slate-400">
            El corte de partes y etiquetado de clips se ejecuta localmente en tu equipo desde la sección Partidos, sin subir el vídeo completo a la nube.
          </p>
        </div>
        <span className="text-xxs font-mono uppercase px-2 py-0.5 rounded border border-emerald-500/20 bg-emerald-500/10 text-emerald-300 shrink-0">
          Activo
        </span>
      </div>
    </div>
  );
}
