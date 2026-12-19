"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { UserAvatar } from "@/components/crm/crm";
import { Segmented } from "@/components/ui/primitives";
import { budgetUsers } from "@/lib/indicadores";
import { FAIXA_LABEL, faixaRange, indicadoresDoPeriodo, MESES_MIN_LTV, vendasConsolidadas, type FaixaIndicadores, type OrcamentoRca } from "@/lib/indicadores";
import { fetchOrcamento } from "@/lib/orcamento-client";
import { useStore } from "@/lib/store";
import { cn, moneyShort } from "@/lib/utils";

const pct = (v: number | null) => (v === null ? "—" : `${v >= 0 ? "+" : ""}${Math.round(v * 100).toLocaleString("pt-BR")}%`);

function Tile({ label, value, sub, hint, tone }: { label: string; value: string; sub?: string; hint: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-[8px] border border-line bg-white px-3 py-2.5" title={hint}>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div className={cn("mt-0.5 text-[19px] font-bold leading-tight tabular-nums text-ink", tone === "good" && "text-ok", tone === "bad" && "text-brand")}>{value}</div>
      {sub && <div className="mt-0.5 truncate text-[11.5px] text-muted">{sub}</div>}
    </div>
  );
}

/** Receita, ticket, clientes, custo dos RCAs, CAC, ROI e LTV. Só gestor e admin: o orçamento vem de uma rota fechada. */
export function IndicadoresComerciais({ ownerId }: { ownerId?: string }) {
  const vendas = useStore((s) => s.vendas);
  const deals = useStore((s) => s.deals);
  const users = useStore((s) => s.users);
  const [faixa, setFaixa] = useState<FaixaIndicadores>("mes");
  const [orc, setOrc] = useState<OrcamentoRca | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetchOrcamento()
      .then((o) => alive && setOrc(o))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Falha ao ler o orçamento."));
    return () => {
      alive = false;
    };
  }, []);

  const sellers = useMemo(() => budgetUsers(users, orc), [users, orc]);
  const todas = useMemo(() => vendasConsolidadas(vendas, deals), [vendas, deals]);
  const { geral, porVendedor } = useMemo(() => {
    if (!orc) return { geral: null, porVendedor: [] };
    const now = new Date();
    const { from, to } = faixaRange(faixa, now);
    const base = { vendas: todas, sellers: sellers.map((u) => u.id), orcamento: orc, from, to, now };
    return {
      geral: indicadoresDoPeriodo({ ...base, sellerId: ownerId }),
      porVendedor: ownerId ? [] : sellers.map((u) => ({ user: u, ind: indicadoresDoPeriodo({ ...base, sellerId: u.id }) })).sort((a, b) => b.ind.receita - a.ind.receita),
    };
  }, [orc, faixa, todas, sellers, ownerId]);

  if (error) return <div className="text-[12.5px] text-muted">{error}</div>;
  if (orc?.semTabela) return <p role="alert">Orçamento indisponível. Não foi possível calcular os custos.</p>;
  if (!geral) return <div className="text-[12.5px] text-muted">Carregando…</div>;

  const custoSub = geral.mesesDeCusto ? (geral.mesesComGastoReal === geral.mesesDeCusto ? "gasto real" : geral.mesesComGastoReal ? "parte real, parte orçada" : "pelo orçamento") : "sem competência elegível";

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented value={faixa} onChange={setFaixa} options={(Object.keys(FAIXA_LABEL) as FaixaIndicadores[]).map((f) => ({ value: f, label: FAIXA_LABEL[f] }))} />
        <Link href="/configuracoes/orcamento-rca" className="text-[12px] text-muted underline-offset-4 hover:text-ink hover:underline">
          Orçamento dos RCAs
        </Link>
      </div>
      {orc?.semTabela && <div className="rounded-[6px] bg-amber-50 px-3 py-1.5 text-[12px] text-amber-900">Custo pela base de R$ 2.500 por RCA: falta aplicar a migration 0034.</div>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="Receita" value={moneyShort(geral.receita)} sub={`${geral.vendas} vendas`} hint="Soma das vendas do período: as do funil e as importadas." />
        <Tile label="Ticket médio" value={geral.vendas ? moneyShort(geral.ticketMedio) : "—"} hint="Receita dividida pelo número de vendas do período." />
        <Tile label="Clientes novos" value={String(geral.clientesNovos)} sub={`${geral.clientesAtivos} ativos · ${geral.clientesPerdidos} perdidos`} hint="Novo: primeira compra no período. Ativo: comprou nos últimos 180 dias. Perdido: já comprou, mas não há mais de 180 dias." />
        <Tile label="Orçamento previsto" value={moneyShort(geral.previsto)} hint="Orçamento das competências até o mês atual, mesmo sem venda." />
        <Tile label="Gasto informado" value={geral.gastoInformado === null ? "—" : moneyShort(geral.gastoInformado)} hint="Soma somente os gastos lançados, inclusive zero." />
        <Tile label="Custo elegível" value={geral.mesesDeCusto ? moneyShort(geral.custo) : "—"} sub={custoSub} hint="Gasto real do mês informado no orçamento; sem ele, o orçamento do vendedor ou a base geral. Conta a partir do primeiro mês com venda registrada." />
        <Tile label="CAC" value={geral.cac === null ? "—" : moneyShort(geral.cac)} sub={geral.cac === null ? "sem cliente novo" : "custo por cliente novo"} hint="Custo dos RCAs no período dividido pelos clientes novos do período." />
        <Tile label="ROI comercial" value={pct(geral.roi)} tone={geral.roi === null ? undefined : geral.roi >= 0 ? "good" : "bad"} sub="sobre a receita" hint="(Receita − custo dos RCAs) ÷ custo dos RCAs. Usa a receita, não a margem." />
        <Tile
          label="LTV (12 meses)"
          value={geral.ltv === null ? "—" : moneyShort(geral.ltv)}
          sub={geral.ltv === null ? `a partir de ${MESES_MIN_LTV} meses de venda` : `${geral.mesesHistorico} meses de histórico`}
          hint="Quanto um cliente comprador rende em 12 meses, pela média do histórico de vendas. Considera meses decorridos desde a primeira venda da base, inclusive meses sem venda."
        />
        <Tile label="LTV ÷ CAC" value={geral.ltv !== null && geral.cac ? `${(geral.ltv / geral.cac).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}x` : "—"} hint="Quantas vezes o cliente paga o custo de trazê-lo. Acima de 3x é saudável." />
      </div>
      {porVendedor.length > 0 && (
        <div className="min-h-0 overflow-x-auto">
          <table className="w-full min-w-[560px] text-[12.5px] tabular-nums">
            <thead>
              <tr className="border-y border-line text-left text-[11px] text-muted">
                <th className="py-1.5 pr-3 font-medium">Vendedor</th>
                <th className="px-2 py-1.5 text-right font-medium">Receita</th>
                <th className="px-2 py-1.5 text-right font-medium">Novos</th>
                <th className="px-2 py-1.5 text-right font-medium">Custo</th>
                <th className="px-2 py-1.5 text-right font-medium">CAC</th>
                <th className="px-2 py-1.5 text-right font-medium">ROI</th>
              </tr>
            </thead>
            <tbody>
              {porVendedor.map(({ user, ind }) => (
                <tr key={user.id} className="border-b border-line/60">
                  <td className="py-1.5 pr-3">
                    <span className="inline-flex items-center gap-1.5 text-ink">
                      <UserAvatar userId={user.id} size={20} /> {user.short}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right text-ink">{moneyShort(ind.receita)}</td>
                  <td className="px-2 py-1.5 text-right">{ind.clientesNovos}</td>
                  <td className="px-2 py-1.5 text-right">{moneyShort(ind.custo)}</td>
                  <td className="px-2 py-1.5 text-right">{ind.cac === null ? "—" : moneyShort(ind.cac)}</td>
                  <td className={cn("px-2 py-1.5 text-right", ind.roi !== null && (ind.roi >= 0 ? "text-ok" : "text-brand"))}>{pct(ind.roi)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
