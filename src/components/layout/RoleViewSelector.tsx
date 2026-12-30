"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Building2,
  Briefcase,
  GraduationCap,
  ClipboardList,
  UserCheck,
  Users,
  Dumbbell,
  Stethoscope,
  HeartPulse,
  User,
  ChevronDown,
  Eye,
  RotateCcw,
  Check,
} from "lucide-react";
import type { UserRole } from "@/types";
import { ROLE_MODE_OPTIONS, type RoleOption } from "@/lib/permissions/roleOverride";
import { cn } from "@/lib/utils";

interface RoleViewSelectorProps {
  currentRole: UserRole;
  actualRole: UserRole;
}

const ICON_MAP: Record<string, React.ElementType> = {
  ShieldCheck,
  Building2,
  Briefcase,
  GraduationCap,
  ClipboardList,
  UserCheck,
  Users,
  Dumbbell,
  Stethoscope,
  HeartPulse,
  User,
};

export function RoleViewSelector({ currentRole, actualRole }: RoleViewSelectorProps) {
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const isSimulating = currentRole !== "super_admin";
  const activeOption = ROLE_MODE_OPTIONS.find((r) => r.value === currentRole) || ROLE_MODE_OPTIONS[0];
  const ActiveIcon = ICON_MAP[activeOption.iconName] || Eye;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleRoleSelect = (role: UserRole) => {
    if (role === "super_admin") {
      document.cookie = "cl_role_override=; path=/; max-age=0; SameSite=Lax";
      window.location.href = "/dashboard";
    } else {
      document.cookie = `cl_role_override=${role}; path=/; max-age=2592000; SameSite=Lax`;
      if (role === "player") {
        window.location.href = "/player";
      } else if (role === "physio" || role === "medical_director") {
        window.location.href = "/injuries";
      } else {
        window.location.href = "/dashboard";
      }
    }
    setOpen(false);
  };

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={cn(
          "flex items-center gap-1.5 rounded-lg px-2 py-1.5 sm:px-2.5 text-xs font-medium transition-colors cursor-pointer outline-none select-none border",
          isSimulating
            ? "border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
            : "border-white/10 bg-slate-900 text-slate-200 hover:bg-slate-800"
        )}
        title="Cambiar vista de rol (Super Admin)"
      >
        <Eye
          className={cn(
            "h-3.5 w-3.5 shrink-0",
            isSimulating ? "text-amber-300" : "text-emerald-400"
          )}
        />
        <span className="font-medium truncate max-w-[78px] sm:max-w-[130px] hidden sm:inline">
          {activeOption.label}
        </span>
        {isSimulating && (
          <span className="hidden md:inline text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/30">
            Sim.
          </span>
        )}
        <ChevronDown
          className={cn(
            "h-3 w-3 text-slate-400 transition-transform duration-200 shrink-0",
            open && "rotate-180"
          )}
        />
      </button>

      {/* Dropdown Menu */}
      {open && (
        <div className="absolute right-0 mt-2 w-[calc(100vw-1.5rem)] max-w-sm rounded-xl border border-white/10 bg-slate-900 p-2.5 shadow-2xl z-50 animate-in fade-in slide-in-from-top-1 duration-150">
          {/* Header */}
          <div className="px-2.5 pt-1.5 pb-2 border-b border-white/10 mb-1.5">
            <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-white uppercase tracking-wider">
              <Eye className="h-3.5 w-3.5 text-emerald-400" />
              <span>Vista de rol (Super Admin)</span>
            </div>
            <p className="text-xxs text-slate-400 mt-0.5">
              Comprueba permisos y navegación de cada perfil.
            </p>
          </div>

          {/* Role Options */}
          <div className="max-h-[360px] overflow-y-auto space-y-1 pr-1">
            {ROLE_MODE_OPTIONS.map((opt: RoleOption) => {
              const IconComp = ICON_MAP[opt.iconName] || Eye;
              const isSelected = currentRole === opt.value;

              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleRoleSelect(opt.value)}
                  className={cn(
                    "w-full text-left p-2 rounded-lg text-xs transition-colors cursor-pointer flex items-start gap-2.5 border",
                    isSelected
                      ? "bg-emerald-500/10 border-emerald-500/30 text-white"
                      : "bg-transparent border-transparent hover:bg-white/[0.04] text-slate-300 hover:text-white"
                  )}
                >
                  <div
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg mt-0.5",
                      isSelected
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-slate-950 border border-white/10 text-slate-400"
                    )}
                  >
                    <IconComp className="h-3.5 w-3.5" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white truncate text-xs">
                        {opt.label}
                      </span>
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-950 border border-white/5 text-slate-400 shrink-0">
                        {opt.badge}
                      </span>
                    </div>
                    <p className="text-xxs text-slate-400 leading-tight mt-0.5 line-clamp-1">
                      {opt.description}
                    </p>
                  </div>

                  {isSelected && (
                    <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-1.5" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Reset button if simulating */}
          {isSimulating && (
            <div className="pt-2 mt-1.5 border-t border-white/10">
              <button
                type="button"
                onClick={() => handleRoleSelect("super_admin")}
                className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-xs font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Volver a Super Admin</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
