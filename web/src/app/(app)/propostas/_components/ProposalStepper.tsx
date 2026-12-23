"use client";

import { cn } from "@/lib/utils";
import type { WizardStep } from "./assets";

interface ProposalStepperProps {
  step: WizardStep;
  companyName?: string;
  canOpenStep2: boolean;
  canOpenStep3: boolean;
  onSelectStep: (step: WizardStep) => void;
}

export function ProposalStepper({
  step,
  companyName,
  canOpenStep2,
  canOpenStep3,
  onSelectStep,
}: ProposalStepperProps) {
  const steps = [
    { n: 1 as const, label: "Passo 1", title: companyName || "Escolher o Cliente", enabled: true },
    { n: 2 as const, label: "Passo 2", title: "Orçamento ERP & Condições", enabled: canOpenStep2 },
    { n: 3 as const, label: "Passo 3", title: "Apresentação & PDF Prontos", enabled: canOpenStep3 },
  ];

  return (
    <div className="grid grid-cols-3 gap-1.5 rounded-[10px] border border-line bg-white p-2 shadow-2xs sm:gap-3 sm:p-3">
      {steps.map((st) => (
        <button
          key={st.n}
          type="button"
          disabled={!st.enabled}
          onClick={() => st.enabled && onSelectStep(st.n)}
          className={cn(
            "flex min-w-0 flex-col items-start gap-1.5 rounded-[8px] border-t-2 px-2 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:flex-row sm:items-center sm:gap-3 sm:px-3.5 sm:py-2.5",
            step === st.n
              ? "border-brand bg-paper"
              : step > st.n
                ? "border-navy bg-soft/30 hover:bg-soft/60"
                : "border-line text-muted",
          )}
        >
          <span
            className={cn(
              "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-extrabold",
              step === st.n
                ? "bg-brand text-white"
                : step > st.n
                  ? "bg-navy text-white"
                  : "bg-soft text-muted",
            )}
          >
            0{st.n}
          </span>
          <div className="w-full min-w-0">
            <div className="text-[10.5px] font-extrabold tracking-[0.1em] text-muted uppercase">{st.label}</div>
            <div className="truncate text-[13.5px] font-bold text-ink">{st.title}</div>
          </div>
        </button>
      ))}
    </div>
  );
}
