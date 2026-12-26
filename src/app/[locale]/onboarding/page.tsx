import type { Metadata } from "next";
import { OnboardingWizard } from "./OnboardingWizard";
import { LanguageSelector } from "@/components/layout/LanguageSelector";

export const metadata: Metadata = {
  title: "Configura tu organización — ClubLab",
  description: "Configura tu club o academia para empezar a usar ClubLab",
};

export default function OnboardingPage() {
  return (
    <div
      className="min-h-screen flex items-center justify-center bg-background relative overflow-hidden px-4 py-12"
      style={{
        backgroundImage: "radial-gradient(rgba(255,255,255,0.035) 1px, transparent 1px)",
        backgroundSize: "24px 24px",
      }}
    >
      {/* Top right language selector */}
      <div className="absolute top-4 right-4 z-50">
        <LanguageSelector />
      </div>

      <div className="relative z-10 w-full max-w-lg">
        {/* Logo */}
        <div className="flex flex-col items-center mb-7">
          <div className="h-10 w-10 rounded-lg bg-card border border-border flex items-center justify-center text-primary mb-3">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m6.5 6.5 11 11" />
              <path d="m21 21-1-1" />
              <path d="m3 3 1 1" />
              <path d="m18 22 4-4" />
              <path d="m2 6 4-4" />
              <path d="m3 10 7-7" />
              <path d="m14 21 7-7" />
            </svg>
          </div>
          <h1 className="text-lg font-semibold text-foreground tracking-tight">Bienvenido a ClubLab</h1>
          <p className="text-muted-foreground text-xs mt-1">Configura tu organización para empezar</p>
        </div>

        <OnboardingWizard />
      </div>
    </div>
  );
}
