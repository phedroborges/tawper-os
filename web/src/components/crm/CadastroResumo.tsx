"use client";

import { Check, ClipboardCheck } from "lucide-react";
import { InfoTip } from "@/components/ui/InfoTip";
import type { cadastroOf } from "@/lib/cadastro";
import { cn } from "@/lib/utils";

type Cad = ReturnType<typeof cadastroOf>;

/** "Cadastro 5 de 8" com a barra e o que falta. */
export function CadastroResumo({ cad, action, compact, className }: { cad: Cad; action?: React.ReactNode; compact?: boolean; className?: string }) {
  const pct = Math.round((cad.done / cad.total) * 100);
  return (
    <div className={cn("rounded-[8px] border px-3 py-2.5", cad.complete ? "border-ok/40 bg-ok/5" : "border-amber-300 bg-amber-50/70", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className={cn("inline-flex items-center gap-1.5 text-[13px] font-semibold", cad.complete ? "text-ok" : "text-amber-900")}>
          {cad.complete ? <Check size={15} /> : <ClipboardCheck size={15} />}
          {cad.complete ? "Cadastro completo" : `Cadastro ${cad.done} de ${cad.total}`}
        </span>
        <InfoTip id="cadastro_minimo" />
        <div className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-white">
          <div className={cn("h-full rounded-full", cad.complete ? "bg-ok" : "bg-amber-500")} style={{ width: `${pct}%` }} />
        </div>
        {action}
      </div>
      {!cad.complete && !compact && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {cad.missing.map((m) => (
            <span key={m.key} title={m.dica} className="rounded-full border border-amber-300 bg-white px-2 py-0.5 text-[11.5px] text-amber-900">
              {m.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
