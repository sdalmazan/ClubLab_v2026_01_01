"use client";

import { useState, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  CalendarDays,
  HeartPulse,
  Activity,
  Trophy,
  Binoculars,
  GraduationCap,
  Settings,
  ShieldCheck,
  MoreHorizontal,
  X,
  HelpCircle,
  LogOut,
} from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import type { AuthUser } from "@/types";
import { can } from "@/lib/permissions/can";
import { isSuperAdminUser } from "@/lib/permissions/roleOverride";
import { hasMedicalCapability } from "@/lib/permissions/medicalCapabilities";

interface BottomNavBarProps {
  user: AuthUser;
}

interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: React.ElementType;
  tourId?: string;
}

function getMobileNavConfig(user: AuthUser): { primary: NavItem[]; more: NavItem[] } {
  const role = user.role as string;
  const isSuper = isSuperAdminUser(user.role, user.email);
  const canSeeAcademy =
    isSuper ||
    (["academy_coordinator", "academy_director", "club_admin", "sporting_director"].includes(role) &&
      (user as any).org_type === "academy");

  const byId = {
    dashboard: { id: "dashboard", label: "Inicio", href: "/dashboard", icon: LayoutDashboard, tourId: "mobile-nav-dashboard" },
    players: { id: "players", label: "Plantilla", href: "/players", icon: Users, tourId: "mobile-nav-players" },
    training: { id: "training", label: "Sesiones", href: "/training", icon: CalendarDays, tourId: "mobile-nav-training" },
    performance: { id: "performance", label: "Cargas", href: "/performance", icon: Activity, tourId: "mobile-nav-performance" },
    injuries: { id: "injuries", label: "Enfermería", href: "/injuries", icon: HeartPulse, tourId: "mobile-nav-injuries" },
    matches: { id: "matches", label: "Partidos", href: "/matches", icon: Trophy, tourId: "mobile-nav-matches" },
    scouting: { id: "scouting", label: "Scouting", href: "/scouting", icon: Binoculars, tourId: "mobile-nav-scouting" },
    academy: { id: "academy", label: "Academia", href: "/academy", icon: GraduationCap, tourId: "mobile-nav-academy" },
    settings: { id: "settings", label: "Ajustes", href: "/settings", icon: Settings, tourId: "mobile-nav-settings" },
    admin: { id: "admin", label: "Super Admin", href: "/admin", icon: ShieldCheck, tourId: "mobile-nav-admin" },
  };

  if (role === "physio" || role === "medical_director") {
    const canLoads = hasMedicalCapability(role, "view_team_loads", {
      medical_capabilities: user.medical_capabilities,
    });
    const fourth: NavItem =
      role === "medical_director"
        ? byId.players
        : canLoads
        ? byId.performance
        : byId.settings;

    const primary = [byId.injuries, byId.training, byId.matches, fourth];
    const more: NavItem[] = [
      ...(role === "medical_director" && canLoads ? [byId.performance] : []),
      ...(fourth.id !== "settings" ? [byId.settings] : []),
    ];
    return { primary, more };
  }

  if (role === "sporting_director") {
    return {
      primary: [byId.dashboard, byId.players, byId.matches, byId.scouting],
      more: [
        byId.performance,
        ...(canSeeAcademy ? [byId.academy] : []),
        byId.settings,
      ],
    };
  }

  if (role === "physical_coach") {
    return {
      primary: [byId.dashboard, byId.performance, byId.training, byId.players],
      more: [byId.injuries, byId.settings],
    };
  }

  // Head coach, coach, club_admin, super_admin, academy_*
  const more: NavItem[] = [];
  if (can(user, "view_team_loads")) more.push(byId.performance);
  if (can(user, "view_scouting")) more.push(byId.scouting);
  if (can(user, "view_injuries")) more.push(byId.injuries);
  if (canSeeAcademy) more.push(byId.academy);
  more.push(byId.settings);
  if (isSuper || can(user, "access_admin_panel")) more.push(byId.admin);

  return {
    primary: [byId.dashboard, byId.players, byId.training, byId.matches],
    more,
  };
}

export function BottomNavBar({ user }: BottomNavBarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);

  // Close drawer on route change
  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  // Close drawer on outside click
  useEffect(() => {
    if (!moreOpen) return;
    const handler = (e: MouseEvent) => {
      if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [moreOpen]);

  // Player portal uses PlayerBottomNav
  if (user.role === "player" || pathname?.includes("/player")) {
    return null;
  }

  const isActive = (href: string) =>
    pathname === href || (href !== "/dashboard" && pathname.includes(href));

  const { primary, more } = getMobileNavConfig(user);
  const isMoreGroupActive = more.some((item) => isActive(item.href));

  const handleSignOut = async () => {
    setMoreOpen(false);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  return (
    <>
      {/* 2-Column "Más" Drawer */}
      {moreOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px] md:hidden"
            onClick={() => setMoreOpen(false)}
            aria-hidden="true"
          />
          <div
            ref={sheetRef}
            className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-3 right-3 z-50 rounded-xl border border-white/10 bg-slate-900 p-3.5 shadow-2xl md:hidden animate-in fade-in slide-in-from-bottom-2 duration-150 space-y-3"
            role="dialog"
            aria-label="Más secciones"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xxs font-mono uppercase tracking-widest text-slate-400">
                Más opciones
              </span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="h-7 w-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer"
                aria-label="Cerrar menú"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {more.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    className={cn(
                      "flex items-center gap-2.5 px-3 py-3 rounded-xl border text-xs font-medium transition-colors min-h-[48px]",
                      active
                        ? "bg-emerald-500/10 border-emerald-500/30 text-white"
                        : "bg-slate-950 border-white/5 text-slate-300 hover:border-white/15 hover:text-white"
                    )}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0", active ? "text-emerald-400" : "text-slate-400")} />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  window.dispatchEvent(new CustomEvent("clublab:open-tour"));
                }}
                className="flex items-center gap-2.5 px-3 py-3 rounded-xl border bg-slate-950 border-white/5 text-slate-300 hover:border-emerald-500/30 hover:text-white text-xs font-medium transition-colors min-h-[48px] cursor-pointer"
              >
                <HelpCircle className="h-4 w-4 shrink-0 text-emerald-400" />
                <span className="truncate">Guía rápida</span>
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                className="flex items-center gap-2.5 px-3 py-3 rounded-xl border bg-rose-500/5 border-rose-500/20 text-rose-300 hover:bg-rose-500/15 text-xs font-medium transition-colors min-h-[48px] cursor-pointer"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span className="truncate">Cerrar sesión</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Fixed 1-Tap Bottom Navigation */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-50 md:hidden border-t border-white/10 bg-background/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
        aria-label="Navegación principal"
      >
        <div className="grid grid-cols-5 h-16 px-1">
          {primary.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.id}
                href={item.href}
                data-tour={item.tourId}
                onClick={() => setMoreOpen(false)}
                className="flex flex-col items-center justify-center gap-1 min-h-[48px] active:opacity-75 transition-opacity"
              >
                <div
                  className={cn(
                    "relative flex h-7 w-10 items-center justify-center rounded-lg transition-colors",
                    active ? "bg-primary/15" : "bg-transparent"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-4.5 w-4.5",
                      active ? "text-primary" : "text-slate-400"
                    )}
                  />
                </div>
                <span
                  className={cn(
                    "text-[10px] font-medium leading-none truncate max-w-[68px]",
                    active ? "text-primary" : "text-slate-400"
                  )}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}

          <button
            type="button"
            data-tour="mobile-nav-more"
            onClick={() => setMoreOpen((o) => !o)}
            className="flex flex-col items-center justify-center gap-1 min-h-[48px] active:opacity-75 transition-opacity cursor-pointer"
            aria-expanded={moreOpen}
            aria-haspopup="dialog"
          >
            <div
              className={cn(
                "flex h-7 w-10 items-center justify-center rounded-lg transition-colors",
                moreOpen || isMoreGroupActive ? "bg-primary/15" : "bg-transparent"
              )}
            >
              {moreOpen ? (
                <X className="h-4.5 w-4.5 text-primary" />
              ) : (
                <MoreHorizontal
                  className={cn(
                    "h-4.5 w-4.5",
                    isMoreGroupActive ? "text-primary" : "text-slate-400"
                  )}
                />
              )}
            </div>
            <span
              className={cn(
                "text-[10px] font-medium leading-none",
                moreOpen || isMoreGroupActive ? "text-primary" : "text-slate-400"
              )}
            >
              Más
            </span>
          </button>
        </div>
      </nav>
    </>
  );
}
