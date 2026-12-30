"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { X, ChevronLeft, ChevronRight, HelpCircle, Check } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { UserRole } from "@/types";
import { getTourStepsForRole } from "@/lib/onboarding/tourSteps";

interface OnboardingTourProps {
  userId: string;
  role: UserRole;
  clubName: string;
  initialCompleted?: boolean;
  isSimulated?: boolean;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function TourTriggerButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent("clublab:open-tour"))}
      className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-900 hover:bg-slate-800 px-2 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
      title="Abrir guía rápida"
      aria-label="Abrir guía rápida"
    >
      <HelpCircle className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
      <span className="hidden sm:inline">Guía</span>
    </button>
  );
}

export function OnboardingTour({
  userId,
  role,
  clubName,
  initialCompleted = false,
  isSimulated = false,
}: OnboardingTourProps) {
  const storageKey = `cl_tour_done_v1:${userId}:${role}`;
  const steps = useMemo(() => getTourStepsForRole(role, clubName), [role, clubName]);

  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [isMobile, setIsMobile] = useState(false);

  const persistCompletion = useCallback(() => {
    try {
      localStorage.setItem(storageKey, "1");
    } catch {
      // ignore storage errors
    }
    if (!isSimulated) {
      const supabase = createClient();
      supabase.auth
        .updateUser({ data: { clublab_tour_completed_v1: true } })
        .catch(() => {});
    }
  }, [storageKey, isSimulated]);

  const closeTour = useCallback(() => {
    setIsOpen(false);
    setTargetRect(null);
    persistCompletion();
  }, [persistCompletion]);

  // Auto-open once for new real users
  useEffect(() => {
    if (isSimulated || initialCompleted) return;
    try {
      if (localStorage.getItem(storageKey) === "1") return;
    } catch {
      // ignore
    }

    const timer = window.setTimeout(() => {
      setStepIndex(0);
      setIsOpen(true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [initialCompleted, isSimulated, storageKey]);

  // Manual replay listener
  useEffect(() => {
    const onOpenTour = () => {
      setStepIndex(0);
      setIsOpen(true);
    };
    window.addEventListener("clublab:open-tour", onOpenTour);
    return () => window.removeEventListener("clublab:open-tour", onOpenTour);
  }, []);

  // Measure active target element
  const measureTarget = useCallback(() => {
    if (!isOpen) return;
    const mobile = window.innerWidth < 768;
    setIsMobile(mobile);

    const step = steps[stepIndex];
    const selector = mobile ? step?.mobileSelector || step?.selector : step?.selector;
    if (!selector) {
      setTargetRect(null);
      return;
    }

    try {
      const el = document.querySelector(selector) as HTMLElement | null;
      if (!el) {
        setTargetRect(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        setTargetRect(null);
        return;
      }
      const pad = 6;
      setTargetRect({
        top: Math.max(4, rect.top - pad),
        left: Math.max(4, rect.left - pad),
        width: Math.min(window.innerWidth - 8, rect.width + pad * 2),
        height: Math.min(window.innerHeight - 8, rect.height + pad * 2),
      });
    } catch {
      setTargetRect(null);
    }
  }, [isOpen, stepIndex, steps]);

  useEffect(() => {
    if (!isOpen) return;
    measureTarget();
    window.addEventListener("resize", measureTarget);
    window.addEventListener("scroll", measureTarget, true);
    return () => {
      window.removeEventListener("resize", measureTarget);
      window.removeEventListener("scroll", measureTarget, true);
    };
  }, [isOpen, measureTarget]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeTour();
      if (e.key === "ArrowRight") {
        if (stepIndex < steps.length - 1) setStepIndex((i) => i + 1);
        else closeTour();
      }
      if (e.key === "ArrowLeft" && stepIndex > 0) {
        setStepIndex((i) => i - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, stepIndex, steps.length, closeTour]);

  if (!isOpen || steps.length === 0) return null;

  const currentStep = steps[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;
  const progressPct = Math.round(((stepIndex + 1) / steps.length) * 100);

  // Calculate safe desktop popover positioning near targetRect
  let cardStyle: React.CSSProperties | undefined;
  if (!isMobile && targetRect) {
    const cardW = 360;
    const cardH = 220;
    const spaceRight = window.innerWidth - (targetRect.left + targetRect.width);
    const spaceBottom = window.innerHeight - (targetRect.top + targetRect.height);

    if (spaceRight > cardW + 24) {
      cardStyle = {
        position: "fixed",
        left: `${targetRect.left + targetRect.width + 16}px`,
        top: `${Math.min(
          window.innerHeight - cardH - 16,
          Math.max(16, targetRect.top)
        )}px`,
        width: `${cardW}px`,
      };
    } else if (spaceBottom > cardH + 24) {
      cardStyle = {
        position: "fixed",
        top: `${targetRect.top + targetRect.height + 16}px`,
        left: `${Math.min(
          window.innerWidth - cardW - 16,
          Math.max(16, targetRect.left)
        )}px`,
        width: `${cardW}px`,
      };
    }
  }

  return (
    <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-label={currentStep.title}>
      {/* Dark backdrop or spotlight cutout */}
      {targetRect ? (
        <div
          className="fixed rounded-xl border-2 border-emerald-400/80 transition-all duration-200 pointer-events-none"
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
            boxShadow: "0 0 0 9999px rgba(2, 6, 23, 0.74)",
          }}
        />
      ) : (
        <div
          className="fixed inset-0 bg-slate-950/75 backdrop-blur-[2px]"
          onClick={closeTour}
        />
      )}

      {/* Click-outside catcher when spotlight is shown */}
      {targetRect && (
        <div className="fixed inset-0" onClick={closeTour} aria-hidden="true" />
      )}

      {/* Pop-up Card */}
      <div
        className={
          cardStyle
            ? "z-[101] rounded-xl border border-white/15 bg-slate-900 p-5 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150"
            : isMobile
            ? "fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-3 right-3 z-[101] rounded-xl border border-white/15 bg-slate-900 p-4 shadow-2xl space-y-3.5 animate-in fade-in slide-in-from-bottom-2 duration-150"
            : "fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[92vw] max-w-md z-[101] rounded-xl border border-white/15 bg-slate-900 p-5 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150"
        }
        style={cardStyle}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Row */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              {currentStep.badge && (
                <span className="text-xxs font-mono uppercase tracking-wider px-2 py-0.5 rounded border border-emerald-500/25 bg-emerald-500/10 text-emerald-300">
                  {currentStep.badge}
                </span>
              )}
              <span className="text-xxs font-mono text-slate-400 tabular-nums">
                Paso {stepIndex + 1} de {steps.length}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-semibold text-white leading-snug">
              {currentStep.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={closeTour}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer shrink-0"
            aria-label="Cerrar tutorial"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Description */}
        <p className="text-xs text-slate-300 leading-relaxed">
          {currentStep.description}
        </p>

        {/* Progress Bar */}
        <div className="h-1 w-full rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-emerald-500 transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Controls */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={closeTour}
            className="text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            Omitir
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-slate-950 hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Anterior
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) closeTour();
                else setStepIndex((i) => Math.min(steps.length - 1, i + 1));
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              {isLast ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Empezar
                </>
              ) : (
                <>
                  Siguiente
                  <ChevronRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
