"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Activity, Trophy, Bell, User } from "lucide-react";

export function PlayerBottomNav() {
  const pathname = usePathname();

  const navItems = [
    {
      label: "Inicio",
      href: "/player",
      icon: Home,
      tourId: "player-nav-home",
      isActive: pathname === "/player" || pathname?.endsWith("/player"),
    },
    {
      label: "Estado",
      href: "/player/status",
      icon: Activity,
      tourId: "player-nav-status",
      isActive: pathname?.includes("/player/status"),
    },
    {
      label: "Partidos",
      href: "/player/matches",
      icon: Trophy,
      tourId: "player-nav-matches",
      isActive: pathname?.includes("/player/matches"),
    },
    {
      label: "Avisos",
      href: "/player/recommendations",
      icon: Bell,
      tourId: "player-nav-recs",
      isActive: pathname?.includes("/player/recommendations"),
    },
    {
      label: "Perfil",
      href: "/player/profile",
      icon: User,
      tourId: "player-nav-profile",
      isActive: pathname?.includes("/player/profile"),
    },
  ];

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 bg-background/95 backdrop-blur-md border-t border-white/10 px-1 md:hidden pb-[env(safe-area-inset-bottom)]"
      aria-label="Navegación del jugador"
    >
      <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = item.isActive;
          return (
            <Link
              key={item.href}
              href={item.href}
              data-tour={item.tourId}
              className="flex flex-col items-center justify-center gap-1 min-h-[48px] active:opacity-75 transition-opacity"
            >
              <div
                className={`flex h-7 w-10 items-center justify-center rounded-lg transition-colors ${
                  active ? "bg-primary/15" : "bg-transparent"
                }`}
              >
                <Icon className={`h-4.5 w-4.5 ${active ? "text-primary" : "text-slate-400"}`} />
              </div>
              <span
                className={`text-[10px] font-medium leading-none truncate max-w-[64px] ${
                  active ? "text-primary" : "text-slate-400"
                }`}
              >
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
