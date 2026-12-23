import type { ReactNode } from "react";
import { Card } from "@/components/ui/primitives";

interface StatePageProps {
  icon: ReactNode;
  kicker: string;
  title: string;
  description: string;
  referenceId?: string | null;
  actions?: ReactNode;
}

export function StatePage({ icon, kicker, title, description, referenceId, actions }: StatePageProps) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-[520px] border-t-4 border-brand p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-soft text-brand">
            {icon}
          </div>
          <div className="min-w-0 space-y-2">
            <div className="text-[11px] font-extrabold tracking-[0.12em] text-muted uppercase">{kicker}</div>
            <h1 className="text-[20px] font-bold tracking-tight text-ink">{title}</h1>
            <p className="text-[13.5px] leading-relaxed text-muted">{description}</p>
            {referenceId && (
              <p className="pt-1 font-mono text-[11.5px] text-muted">
                Código de referência: <span className="font-semibold text-ink">{referenceId}</span>
              </p>
            )}
            {actions && <div className="flex flex-wrap items-center gap-2 pt-3">{actions}</div>}
          </div>
        </div>
      </Card>
    </div>
  );
}
