"use client";

import { ArrowRight, Search } from "lucide-react";
import { StagePill } from "@/components/crm/crm";
import { Card, CardHeader, Checkbox, Input } from "@/components/ui/primitives";
import type { cadastroOfCompany } from "@/lib/selectors";
import type { Company, Deal } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface ClientSelectItem {
  company: Company;
  eligibility: ReturnType<typeof cadastroOfCompany>;
  deal?: Deal;
}

interface ClientSelectStepProps {
  items: ClientSelectItem[];
  selectedCompanyId: string | null;
  query: string;
  onlyWithDeal: boolean;
  onlyEligible: boolean;
  onQueryChange: (value: string) => void;
  onOnlyWithDealChange: (value: boolean) => void;
  onOnlyEligibleChange: (value: boolean) => void;
  onChooseClient: (companyId: string) => void;
}

export function ClientSelectStep({
  items,
  selectedCompanyId,
  query,
  onlyWithDeal,
  onlyEligible,
  onQueryChange,
  onOnlyWithDealChange,
  onOnlyEligibleChange,
  onChooseClient,
}: ClientSelectStepProps) {
  return (
    <Card>
      <CardHeader
        kicker="Passo 01 · Selecionar Cliente"
        title="Para qual empresa ou usina é esta proposta?"
        action={
          <Checkbox
            checked={onlyWithDeal}
            onChange={onOnlyWithDealChange}
            label="Somente com negócio em aberto"
          />
        }
      />
      <div className="space-y-4 border-t border-line/70 px-5 py-4">
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <Input
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Buscar por nome fantasia, razão social, CNPJ ou cidade…"
            className="pl-9"
          />
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <Checkbox checked={onlyEligible} onChange={onOnlyEligibleChange} label="Somente cadastro completo (8/8)" />
          <p className="text-xs text-muted" role="status">
            {items.length} clientes encontrados
          </p>
          {items.map(({ company: c, eligibility, deal: d }) => {
            const selected = c.id === selectedCompanyId;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onChooseClient(c.id)}
                className={cn(
                  "flex min-w-0 items-center justify-between gap-3 rounded-[8px] border px-4 py-3 text-left transition-colors",
                  selected
                    ? "border-brand bg-brand/5"
                    : "border-line bg-white hover:border-navy/40 hover:bg-soft/40",
                )}
              >
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-bold text-ink">{c.nome}</div>
                  <p
                    className={cn("text-xs font-medium", eligibility.complete ? "text-ok" : "text-amber-800")}
                    title={eligibility.missing.map((m) => m.label).join(", ")}
                  >
                    {eligibility.complete
                      ? "Cadastro apto · 8/8"
                      : `Cadastro ${eligibility.done}/8 · ${eligibility.missing.length} pendência(s)`}
                  </p>
                  <div className="truncate text-[12px] text-muted">
                    {[c.cidade, c.uf].filter(Boolean).join("/") || "—"}
                    {c.colhedoras ? ` · ${c.colhedoras} colhedoras` : ""}
                    {c.modelos ? ` · ${c.modelos}` : ""}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {d && <StagePill deal={d} />}
                  <ArrowRight size={15} className="text-muted" />
                </div>
              </button>
            );
          })}
          {items.length === 0 && (
            <div className="col-span-full py-10 text-center text-[13px] text-muted">
              Nenhuma empresa encontrada com os filtros atuais.
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
