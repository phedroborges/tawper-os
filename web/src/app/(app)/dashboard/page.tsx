"use client";

import {
  Activity,
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  ClipboardCheck,
  FileText,
  Handshake,
  Table2,
  Target,
  TrendingUp,
  Trophy,
  Tv,
  X,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CATEGORY_COLORS, ColumnChart, DonutChart, LineChart } from "@/components/charts/Charts";
import { HBarChart } from "@/components/charts/HBar";
import { DotMatrixChart, PillSparkBars, ProportionalBarList, SegmentedMixBar } from "@/components/charts/MicroCharts";
import { PeriodFilter, UserAvatar } from "@/components/crm/crm";
import { DraggableWidgetGrid, type DashboardWidgetDef } from "@/components/dashboard/DraggableWidgetGrid";
import { IndicadoresComerciais } from "@/components/dashboard/IndicadoresComerciais";
import { TvModeOverlay } from "@/components/dashboard/TvModeOverlay";
import { Button, Empty, PageHeader, Segmented, Select, Stat } from "@/components/ui/primitives";
import { InfoTip } from "@/components/ui/InfoTip";
import { FUNNELS, isManager, saleLabel } from "@/lib/constants";
import { operationalUsers } from "@/lib/selectors";
import { activitiesByType, cumulativeSales, lossesByReason, MONTH_LABELS, salesByMonth, scopeData, sellerDetail, type SellerDetail } from "@/lib/dashboard";
import { fmtDateShort, inPeriod, presetPeriod, type Period } from "@/lib/dates";
import { annualGoalOf, elapsed, goalStartOf, goalStartsIn, goalSummary, salesOf, sellerDailyActivityMatrix, sellersOf, sold, periodRange } from "@/lib/goals";
import { useNow } from "@/lib/hooks";
import { recordResult, type AgentRecord } from "@/lib/registros";
import { avgTimeByStage, computeMetrics, dealValue, stageDistribution, type Metric } from "@/lib/selectors";
import { useCurrentUser, useStore } from "@/lib/store";
import type { MetricaId } from "@/lib/metricas";
import type { FunnelId } from "@/lib/types";
import { useUI } from "@/lib/ui-store";
import { cn, money, moneyShort } from "@/lib/utils";

/** Faixas do valor negociado: [rótulo, mínimo, máximo]. */
const FAIXAS: [string, number | undefined, number | undefined][] = [
  ["Qualquer valor", undefined, undefined],
  ["Menos de R$ 20 mil", undefined, 20_000],
  ["R$ 20 mil a menos de 50 mil", 20_000, 50_000],
  ["R$ 50 mil a menos de 100 mil", 50_000, 100_000],
  ["A partir de R$ 100 mil", 100_000, undefined],
];

type SortKey = "concluidas" | "noPrazo" | "atrasadas" | "atrasoMedio" | "registros" | "whatsapp" | "diasParado" | "participacao" | "avancos" | "vendido";

/** Explicação de cada indicador de computeMetrics. */
const INFO: Record<string, MetricaId> = {
  ativas: "contas_ativas",
  negociacao: "em_negociacao",
  ganhos: "ganhos_30",
  perdas: "perdas_30",
  propostas: "propostas_abertas",
  execucao: "execucao_30",
  atrasadas: "tarefas_atrasadas",
  conversao: "conversao_90",
  feitas: "feitas_30",
  recorrencia: "sem_recompra",
  semProximo: "sem_proximo_passo",
  estagnadas: "parada_etapa",
  dados: "cadastro_minimo",
};

const COLUNAS: { key: SortKey; label: string; info: MetricaId }[] = [
  { key: "concluidas", label: "Concluídas", info: "eq_concluidas" },
  { key: "noPrazo", label: "No prazo", info: "eq_no_prazo" },
  { key: "atrasadas", label: "Atrasadas agora", info: "eq_atrasadas" },
  { key: "atrasoMedio", label: "Atraso médio", info: "eq_atraso_medio" },
  { key: "registros", label: "Anotações", info: "eq_anotacoes" },
  { key: "whatsapp", label: "Pelo WhatsApp", info: "eq_whatsapp" },
  { key: "diasParado", label: "Sem agir há", info: "eq_sem_agir" },
  { key: "participacao", label: "Participação", info: "eq_participacao" },
  { key: "avancos", label: "Avanços", info: "eq_avancos" },
  { key: "vendido", label: "Vendido", info: "eq_vendido" },
];

export default function DashboardPage() {
  const s = useStore();
  const user = useCurrentUser();
  const now = useNow();
  const open = useUI((u) => u.open);
  const manager = isManager(user);
  const [owner, setOwner] = useState(manager ? "" : user.id);
  const [companyId, setCompanyId] = useState("");
  const [faixa, setFaixa] = useState(0);
  const [period, setPeriod] = useState<Period>(() => presetPeriod("30"));
  const [funnel, setFunnel] = useState<FunnelId>("aquisicao");
  const [table, setTable] = useState(false);
  const [sort, setSort] = useState<SortKey>("concluidas");
  const [records, setRecords] = useState<AgentRecord[]>([]);
  const [tvMode, setTvMode] = useState(false);
  const ownerId = manager ? owner || undefined : user.id;

  // Registros pelo WhatsApp (só gestor enxerga): alimenta a coluna "Pelo WhatsApp" e atualiza no Modo TV.
  useEffect(() => {
    if (!manager) return;
    let off = false;
    const load = () => {
      fetch("/api/registros", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : { records: [] }))
        .then((data: { records?: AgentRecord[] }) => !off && setRecords(data.records ?? []))
        .catch(() => undefined);
    };
    load();
    if (!tvMode) {
      return () => {
        off = true;
      };
    }
    const t = setInterval(load, 30_000);
    return () => {
      off = true;
      clearInterval(t);
    };
  }, [manager, tvMode]);

  // Um recorte só: todos os números e gráficos leem os mesmos filtros.
  const d = useMemo(() => scopeData(s, { ownerId, companyId: companyId || undefined, valorMin: FAIXAS[faixa][1], valorMax: FAIXAS[faixa][2] }), [s, ownerId, companyId, faixa]);
  const m = useMemo(() => computeMetrics(d, { ownerId, now }), [d, ownerId, now]);
  const dist = useMemo(() => stageDistribution(d, funnel, { ownerId }), [d, funnel, ownerId]);
  const avg = useMemo(() => avgTimeByStage(d, funnel), [d, funnel]);
  const months = useMemo(() => salesByMonth([], now, 6, d.revenue), [d.revenue, now]);
  const acumulado = useMemo(() => cumulativeSales([], now, d.revenue), [d.revenue, now]);
  const porTipo = useMemo(() => activitiesByType(d.activities, period), [d.activities, period]);
  const perdas = useMemo(() => lossesByReason(d.deals, period), [d.deals, period]);
  const closed = useMemo(
    () => d.deals.filter((x) => (x.status === "ganha" || x.status === "perdida") && inPeriod(x.closedAt, period)).sort((a, b) => b.closedAt!.localeCompare(a.closedAt!)),
    [d.deals, period],
  );

  const activeUsers = useMemo(() => {
    const operational = new Set(operationalUsers(d, period).map(u => u.id));
    for (const sale of d.revenue) if (sale.sellerId && inPeriod(sale.at, period)) operational.add(sale.sellerId);
    return s.users.filter(u => (!ownerId || u.id === ownerId) && operational.has(u.id));
  }, [d, period, s.users, ownerId]);

  const detail = useMemo(() => {
    const whatsapp = (id: string) => records.filter((r) => r.userId === id && recordResult(r) === "gravado" && inPeriod(r.at, period)).length;
    const value = (r: SellerDetail & { whatsapp: number }) =>
      sort === "atrasadas" ? r.atrasadas.reduce((a, b) => a + b, 0) : sort === "noPrazo" ? (r.noPrazo ?? -1) : sort === "diasParado" ? (r.diasParado ?? 9999) : r[sort];
    return sellerDetail(d, activeUsers, period, now)
      .map((r) => ({ ...r, whatsapp: whatsapp(r.user.id) }))
      .sort((a, b) => value(b) - value(a));
  }, [d, activeUsers, period, now, records, sort]);

  // Matriz de pontinhos (últimos 14 dias) por vendedor
  const activityMatrix = useMemo(
    () =>
      sellerDailyActivityMatrix({
        sellers: activeUsers,
        activities: d.activities,
        interactions: d.interactions,
        now,
        days: 14,
      }),
    [activeUsers, d.activities, d.interactions, now],
  );

  // Meta do ano e ritmo do mês atual no mesmo recorte de vendedor.
  const goals = s.config.goals;
  const metaAnual = goals && goals.ano === now.getFullYear() && !companyId && faixa === 0 ? (ownerId ? annualGoalOf(goals, sellersOf(s.users, goals.participantes), ownerId) : goals.anual) : 0;

  const pace = useMemo(() => {
    const monthRange = periodRange("mes", now);
    const sales = salesOf([], d.revenue);
    const monthSold = sold(sales, { ...monthRange, to: new Date(+now + 1) }, ownerId);
    const summary = goals && metaAnual > 0 ? goalSummary(goals, metaAnual, sales, "mes", now, ownerId) : null;
    const monthGoal = summary?.baseTarget ?? 0;
    const elapsedFrac = Math.max(0.03, elapsed(monthRange, now));
    const elapsedPct = Math.round(elapsedFrac * 100);
    const expectedNow = monthGoal * elapsedFrac;
    const projected = monthSold / elapsedFrac;
    const pct = monthGoal > 0 ? Math.round((monthSold / monthGoal) * 100) : 0;
    return { monthSold, monthGoal, adjusted: summary?.recoveryTarget, elapsedPct, expectedNow, projected, pct };
  }, [d.revenue, goals, metaAnual, now, ownerId]);

  // Inteligência empresarial: Forecast ponderado, Ticket médio, Ciclo médio e Maior gargalo do funil.
  const insights = useMemo(() => {
    const operational = new Set(d.companies.filter(c => c.status === "ativa" || c.status === "espera").map(c => c.id));
    const openDeals = d.deals.filter(x => x.status === "aberta" && operational.has(x.companyId));
    const priced = openDeals.filter(x => Number.isFinite(x.valor));
    const actualSales = d.revenue.filter(v => inPeriod(v.at, period) && new Date(v.at) <= now);
    const wonInPeriod = closed.filter((x) => x.status === "ganha");
    const allClosed = d.deals.filter((x) => x.status === "ganha" || x.status === "perdida");
    const allWon = allClosed.filter((x) => x.status === "ganha");
    const baseWinRate = allClosed.length > 0 ? allWon.length / allClosed.length : 0.25;

    const forecast = priced.reduce((sum, x) => {
      const prob = typeof x.probabilidade === "number" ? x.probabilidade / 100 : baseWinRate;
      return sum + dealValue(x) * prob;
    }, 0);

    const wonTotal = actualSales.reduce((sum, v) => sum + Math.round(v.valor * 100), 0) / 100;
    const ticketMedio = actualSales.length > 0 ? wonTotal / actualSales.length : 0;

    const cycleDays = wonInPeriod
      .map((x) => {
        if (!x.closedAt || !x.createdAt) return null;
        const diff = (new Date(x.closedAt).getTime() - new Date(x.createdAt).getTime()) / 86_400_000;
        return Number.isFinite(diff) && diff >= 0 ? diff : null;
      })
      .filter((v): v is number => v !== null);
    const avgCycle = cycleDays.length > 0 ? Math.round(cycleDays.reduce((a, b) => a + b, 0) / cycleDays.length) : null;

    const topValueStage = [...dist].sort((a, b) => b.valor - a.valor || b.count - a.count)[0];
    const overLimitStage = [...avg].filter((a) => a.amostras > 0 && a.media > a.stage.limiteDias).sort((a, b) => b.media - a.stage.limiteDias - (a.media - a.stage.limiteDias))[0];
    const bottleneck = topValueStage
      ? {
          stageName: topValueStage.stage.nome,
          count: topValueStage.count,
          valor: topValueStage.valor,
          overLimit: overLimitStage ? { name: overLimitStage.stage.nome, media: overLimitStage.media, limite: overLimitStage.stage.limiteDias } : undefined,
        }
      : null;

    return { forecast, priced: priced.length, openCount: openDeals.length, ticketMedio, wonCount: actualSales.length, avgCycle, bottleneck };
  }, [d, period, now, closed, dist, avg]);

  const drill = (mt: Metric) => open({ kind: "drill", title: mt.label, subtitle: `${mt.value}${mt.sub ? ` · ${mt.sub}` : ""}`, companyIds: mt.companyIds, rows: mt.rows });
  const ICONS: Record<string, React.ReactNode> = {
    ativas: <Building2 size={15} />,
    ganhos: <Trophy size={15} />,
    propostas: <FileText size={15} />,
    execucao: <CheckCircle2 size={15} />,
    atrasadas: <CalendarClock size={15} />,
  };
  const tile = (key: string) => {
    const mt = m[key];
    return <Stat key={key} label={mt.label} value={mt.value} sub={mt.sub} tone={mt.tone} icon={ICONS[key]} info={INFO[key]} onClick={() => drill(mt)} />;
  };

  const defaultPeriod = presetPeriod("30", now);
  const filtered = Boolean((manager && owner) || companyId || faixa || period.from !== defaultPeriod.from || period.to !== defaultPeriod.to);
  const clientes = useMemo(() => [...s.companies].filter((c) => !ownerId || c.ownerId === ownerId).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")), [s.companies, ownerId]);

  const paceDiff = pace.monthSold - pace.expectedNow;
  const onPace = pace.monthGoal <= 0 ? true : paceDiff >= 0;

  const widgets: DashboardWidgetDef[] = [
    {
      id: "ritmo-meta",
      title: "Ritmo da meta · Mês atual",
      info: "ritmo_mes",
      subtitle: "Vendido no mês vs. ritmo esperado até hoje",
      defaultSize: "md",
      allowedSizes: ["sm", "md", "lg"],
      render: () => (
        <div className="flex h-full flex-col justify-between gap-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                <Target size={13} className="text-brand" />
                Vendido no mês
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-[26px] font-bold leading-none tabular-nums text-ink">{moneyShort(pace.monthSold)}</span>
                {pace.monthGoal > 0 ? (
                  <span className="text-[13px] text-muted">de {moneyShort(pace.monthGoal)} original{pace.adjusted !== pace.monthGoal && ` · ajustada ${moneyShort(pace.adjusted)}`}</span>
                ) : (
                  <span className="text-[12.5px] text-muted">no mês</span>
                )}
              </div>
            </div>

            {pace.monthGoal > 0 ? (
              <span
                className={cn(
                  "rounded-full px-2.5 py-1 text-[11.5px] font-semibold",
                  pace.pct >= 100
                    ? "bg-ok/15 text-ok"
                    : onPace
                      ? "bg-navy/10 text-navy"
                      : "bg-brand-soft text-brand",
                )}
              >
                {pace.pct >= 100
                  ? "Meta do mês batida"
                  : onPace
                    ? `+${moneyShort(paceDiff)} acima do ritmo`
                    : `${moneyShort(Math.abs(paceDiff))} abaixo do ritmo`}
              </span>
            ) : goals && (companyId || faixa !== 0) ? (
              <span>Meta indisponível neste recorte</span>
            ) : goals && goalStartsIn(goals, now) ? (
              <span className="text-[12px] text-muted">A meta começa em {goalStartsIn(goals, now)}</span>
            ) : (
              <Link href="/metas" className="text-[12px] font-semibold text-navy-3 hover:text-brand">
                Sem meta vigente · Ver metas →
              </Link>
            )}
          </div>

          {pace.monthGoal > 0 && (
            <div>
              <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-soft">
                <div
                  className={cn("h-full rounded-full transition-all", pace.pct >= 100 ? "bg-ok" : onPace ? "bg-navy" : "bg-brand")}
                  style={{ width: `${Math.min(100, pace.pct)}%` }}
                />
                <div
                  title={`Ritmo esperado hoje (${pace.elapsedPct}%)`}
                  className="absolute top-0 bottom-0 w-0.5 bg-ink/70"
                  style={{ left: `${Math.min(99, Math.max(1, pace.elapsedPct))}%` }}
                />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted">
                <span>
                  <b className="text-ink">{pace.pct}%</b> da meta · esperado hoje <b className="text-ink">{pace.elapsedPct}%</b>
                </span>
                <span>
                  Projeção: <b className={cn(pace.projected >= pace.monthGoal ? "text-ok" : "text-ink")}>{moneyShort(pace.projected)}</b>
                </span>
              </div>
            </div>
          )}

          <div className="border-t border-line/60 pt-2.5">
            <div className="mb-1 text-[11px] font-medium text-muted">Últimos 6 meses (barras em pílula)</div>
            <PillSparkBars
              height={52}
              tone={onPace ? "navy" : "brand"}
              items={months.map((mo, idx) => ({
                key: mo.key,
                label: mo.label,
                value: mo.valor,
                display: moneyShort(mo.valor),
                highlight: idx === months.length - 1,
              }))}
            />
          </div>
        </div>
      ),
    },
    ...(manager
      ? [
          {
            id: "indicadores-comerciais",
            title: "Indicadores comerciais",
            subtitle: "Receita, clientes, custo dos RCAs, CAC, ROI e LTV · só gestores veem",
            defaultSize: "lg",
            allowedSizes: ["md", "lg"],
            defaultRows: 3,
            allowedRows: [2, 3, 4],
            render: () => companyId || faixa ? <p className="p-3 text-sm text-muted">Custos e indicadores gerais indisponíveis por cliente ou valor. Limpe esses filtros para comparar a equipe.</p> : <IndicadoresComerciais ownerId={ownerId} />,
          } satisfies DashboardWidgetDef,
        ]
      : []),
    {
      id: "inteligencia-funil",
      title: "Previsão, Ticket & Gargalo",
      subtitle: "Inteligência comercial em tempo real",
      defaultSize: "md",
      allowedSizes: ["sm", "md", "lg"],
      render: () => (
        <div className="flex h-full flex-col justify-between gap-4">
          <div className="grid grid-cols-3 divide-x divide-line/80">
            <div className="pr-3">
              <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
                <TrendingUp size={12} className="text-navy-3" /> Forecast <InfoTip id="previsao" />
              </div>
              <div className="mt-1 text-[20px] font-bold tabular-nums text-ink">{insights.priced ? moneyShort(insights.forecast) : insights.openCount ? "Sem valores informados" : "Sem negócios abertos"}</div>
              <div className="mt-0.5 text-[11px] text-muted">{insights.priced} de {insights.openCount} abertos com valor · inclui espera</div>
            </div>

            <div className="px-3">
              <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
                Ticket & Ciclo <InfoTip id="ticket_ciclo" />
              </div>
              <div className="mt-1 text-[20px] font-bold tabular-nums text-ink">{insights.ticketMedio > 0 ? moneyShort(insights.ticketMedio) : "—"}</div>
              <div className="mt-0.5 text-[11px] text-muted">
                {insights.avgCycle !== null ? `Ciclo médio ${insights.avgCycle}d` : `${insights.wonCount} vendas no período`}
              </div>
            </div>

            <div className="pl-3">
              <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
                <Activity size={12} className="text-brand" /> Gargalo <InfoTip id="gargalo" />
              </div>
              <div className="mt-1 truncate text-[15px] font-bold text-ink" title={insights.bottleneck?.stageName}>
                {insights.bottleneck ? insights.bottleneck.stageName : "Funil limpo"}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-muted">
                {insights.bottleneck
                  ? `${insights.bottleneck.count} contas · ${moneyShort(insights.bottleneck.valor)}`
                  : "Sem concentração crítica"}
              </div>
            </div>
          </div>

          <div className="border-t border-line/60 pt-3">
            <div className="mb-1.5 text-[11px] font-medium text-muted">Mix de atividades no período</div>
            <SegmentedMixBar
              items={porTipo.map((p, i) => ({
                key: p.key,
                label: p.label,
                value: p.value,
                color: CATEGORY_COLORS[i % CATEGORY_COLORS.length],
              }))}
            />
          </div>
        </div>
      ),
    },
    {
      id: "kpis-principais",
      title: "Indicadores-chave & Saúde",
      subtitle: "Clique em qualquer indicador para abrir os clientes",
      defaultSize: "lg",
      allowedSizes: ["md", "lg"],
      defaultRows: 2,
      allowedRows: [1, 2],
      render: () => (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 min-[1500px]:grid-cols-6">
            <Stat label="Em negociação" value={m.negociacao.value} sub={m.negociacao.sub} icon={<Handshake size={15} />} info="em_negociacao" onClick={() => drill(m.negociacao)} />
            {["ativas", "ganhos", "propostas", "execucao", "atrasadas"].map(tile)}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-[8px] border border-line/80 bg-soft/40 px-4 py-2 text-[12.5px]">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-muted">Avanço</span>
              {["conversao", "feitas", "recorrencia"].map((k) => (
                <span key={k} className="inline-flex items-center gap-1.5">
                  <button type="button" onClick={() => drill(m[k])} className="flex items-baseline gap-1.5 text-left hover:underline">
                    <span className="text-muted">{m[k].label}</span>
                    <span className="text-[14px] font-semibold text-ink">{m[k].value}</span>
                  </button>
                  <InfoTip id={INFO[k]} />
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-brand">Risco & Saúde</span>
              {["semProximo", "estagnadas", "dados", "perdas"].map((k) => (
                <span key={k} className="inline-flex items-center gap-1.5">
                  <button type="button" onClick={() => drill(m[k])} className="flex items-baseline gap-1.5 text-left hover:underline">
                    <span className="text-muted">{m[k].label}</span>
                    <span className={cn("text-[14px] font-semibold", m[k].tone === "bad" ? "text-brand" : m[k].tone === "warn" ? "text-warn" : "text-ink")}>{m[k].value}</span>
                  </button>
                  <InfoTip id={INFO[k]} />
                </span>
              ))}
            </div>
          </div>
        </div>
      ),
    },
    {
      id: "heatmap-atividade",
      title: "Constância diária por vendedor (14 dias)",
      info: "constancia",
      subtitle: "Atividades concluídas e registros no CRM dia a dia",
      defaultSize: "md",
      allowedSizes: ["sm", "md", "lg"],
      render: () => (
        <DotMatrixChart
          rows={activityMatrix}
          colLabels={["14 dias atrás", "7 dias atrás", "Hoje"]}
          tone="navy"
        />
      ),
    },
    {
      id: "atencao-imediata",
      title: "Onde agir agora",
      info: "pendencias",
      subtitle: "Exceções que pedem ação imediata",
      defaultSize: "md",
      allowedSizes: ["sm", "md", "lg"],
      render: () => (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {[
            { k: "atrasadas", icon: <CalendarClock size={16} />, label: "Atraso" },
            { k: "estagnadas", icon: <AlertTriangle size={16} />, label: "Estagnação" },
            { k: "semProximo", icon: <CircleAlert size={16} />, label: "Sem próximo passo" },
            { k: "dados", icon: <ClipboardCheck size={16} />, label: "Dados pendentes" },
          ].map(({ k, icon, label }) => (
            <button key={k} type="button" onClick={() => drill(m[k])} className="flex items-center gap-3 rounded-[6px] border border-line px-3 py-2.5 text-left hover:border-navy/30 hover:bg-soft/40">
              <span className="grid size-8 shrink-0 place-items-center rounded-[5px] bg-brand-soft text-brand">{icon}</span>
              <span className="min-w-0 flex-1">
                <span className="label">{label}</span>
                <span className="block text-[13px] font-semibold text-ink">
                  {m[k].value} {m[k].label.toLowerCase()}
                </span>
              </span>
            </button>
          ))}
        </div>
      ),
    },
    {
      id: "vendas-mensais",
      title: "Vendas por mês",
      info: "vendas_mes",
      subtitle: "Últimos 6 meses · clique na coluna para abrir",
      defaultSize: "md",
      allowedSizes: ["sm", "md", "lg"],
      render: () => (
        <ColumnChart
          target={metaAnual > 0 ? metaAnual / 12 : undefined}
          targetLabel={metaAnual > 0 ? `meta média do mês ${moneyShort(metaAnual / 12)}` : undefined}
          rows={months.map((mo) => ({
            key: mo.key,
            label: mo.label,
            value: mo.valor,
            display: moneyShort(mo.valor),
            tooltip: (
              <>
                <b>{money(mo.valor)}</b> em {mo.vendas} {mo.vendas === 1 ? "venda" : "vendas"}
                {mo.vendas > 0 && <span className="block text-white/70">clique para ver os clientes</span>}
              </>
            ),
            onClick: mo.vendas ? () => open({ kind: "drill", title: `Vendas de ${mo.label}`, subtitle: money(mo.valor), companyIds: mo.companyIds }) : undefined,
          }))}
        />
      ),
    },
    {
      id: "vendido-acumulado",
      title: metaAnual > 0 ? "Vendido acumulado e meta" : "Vendido acumulado no ano",
      info: "vendido_acumulado",
      subtitle: `Ano de ${now.getFullYear()}`,
      defaultSize: "md",
      allowedSizes: ["sm", "md", "lg"],
      render: () => (
        <div>
          <LineChart
            labels={MONTH_LABELS}
            format={moneyShort}
            series={[
              { name: "Vendido acumulado", color: CATEGORY_COLORS[0], values: acumulado },
              ...(metaAnual > 0 ? [{ name: "Meta acumulada", color: "#657087", dashed: true, values: MONTH_LABELS.map((_, i) => (metaAnual * Math.max(0, i + 1 - (goals ? goalStartOf(goals, now) : 0))) / 12) }] : []),
            ]}
          />
          {metaAnual <= 0 && <p className="mt-1 text-[11.5px] text-muted">Meta indisponível neste recorte.</p>}
        </div>
      ),
    },
    {
      id: "funil-etapas",
      title: "Oportunidades por etapa",
      info: "funil_etapas",
      subtitle: FUNNELS[funnel].subtitulo,
      defaultSize: "md",
      allowedSizes: ["sm", "md", "lg"],
      headerRight: (
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => setTable((v) => !v)} title="Ver como tabela" aria-label="Ver como tabela" className={cn("grid size-7 place-items-center rounded-[5px] border", table ? "border-navy bg-navy text-white" : "border-line text-muted hover:text-ink")}>
            <Table2 size={13} />
          </button>
          <Segmented value={funnel} onChange={setFunnel} options={[{ value: "aquisicao", label: "Aquisição" }, { value: "recorrencia", label: "Recorrência" }]} />
        </div>
      ),
      render: () =>
        table ? (
          <table className="w-full text-[12.5px] tabular-nums">
            <thead>
              <tr className="text-left text-muted">
                <th className="py-1 font-semibold">Etapa</th>
                <th className="py-1 text-right font-semibold">Contas</th>
                <th className="py-1 text-right font-semibold">Valor</th>
              </tr>
            </thead>
            <tbody>
              {dist.map((x) => (
                <tr key={x.stage.id} className="border-t border-line/70">
                  <td className="py-1.5">{x.stage.nome}</td>
                  <td className="py-1.5 text-right font-semibold">{x.count}</td>
                  <td className="py-1.5 text-right">{x.valor ? money(x.valor) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <ProportionalBarList
            rows={dist.map((x, idx) => ({
              key: x.stage.id,
              label: x.stage.nome,
              sub: x.valor ? moneyShort(x.valor) : undefined,
              value: x.count,
              display: `${x.count} contas`,
              dotColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
              onClick: () => open({ kind: "drill", title: `${FUNNELS[funnel].nome} · ${x.stage.nome}`, subtitle: x.stage.objetivo, companyIds: x.companyIds }),
            }))}
          />
        ),
    },
    {
      id: "tempo-etapa",
      title: "Tempo médio por etapa (dias)",
      info: "tempo_etapa",
      subtitle: "Contas que já passaram pela etapa · vermelho = acima do limite",
      defaultSize: "md",
      allowedSizes: ["sm", "md", "lg"],
      render: () => (
        <div>
          <HBarChart
            color="#657087"
            rows={avg.map((a) => ({
              key: a.stage.id,
              label: a.stage.nome,
              value: a.media,
              display: a.amostras ? `${a.media}d` : "sem dados",
              marker: a.stage.limiteDias,
              markerLabel: `limite ${a.stage.limiteDias}d`,
              color: a.media > a.stage.limiteDias ? "#d41624" : "#657087",
              tooltip: (
                <>
                  <b>{a.media} dias</b> em média · limite {a.stage.limiteDias}d
                  <br />
                  {a.amostras} passagens concluídas
                </>
              ),
            }))}
            labelWidth={132}
          />
          <p className="mt-2 text-[11.5px] text-muted">A linha marca o limite da etapa. Em vermelho, as etapas que estão demorando mais que o limite.</p>
        </div>
      ),
    },
    {
      id: "atividades-perdas",
      title: "Atividades por tipo & Perdas",
      info: "atividades_perdas",
      subtitle: "Distribuição no período selecionado",
      defaultSize: "md",
      allowedSizes: ["sm", "md", "lg"],
      render: () => (
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <div className="mb-2 text-[11.5px] font-semibold text-muted">Atividades concluídas</div>
            <DonutChart unit="atividades" slices={porTipo} />
          </div>
          <div>
            <div className="mb-2 text-[11.5px] font-semibold text-muted">Motivos de perda</div>
            <ProportionalBarList
              emptyText="Nenhuma perda registrada no período."
              rows={perdas.map((p, i) => ({
                key: p.key,
                label: p.label,
                value: p.value,
                display: `${p.value}`,
                dotColor: i === 0 ? "#e31c3f" : "#626b7d",
                onClick: () => open({ kind: "drill", title: `Perdas · ${p.label}`, companyIds: p.companyIds }),
              }))}
            />
          </div>
        </div>
      ),
    },
    {
      id: "ganhos-perdas",
      title: "Últimos fechamentos (Ganhos e perdas)",
      subtitle: "No período escolhido",
      defaultSize: "md",
      allowedSizes: ["sm", "md", "lg"],
      render: () =>
        closed.length === 0 ? (
          <Empty title="Nenhum fechamento no período" />
        ) : (
          <ul className="scrollbar-thin max-h-[290px] overflow-y-auto">
            {closed.map((x) => {
              const c = s.companies.find((cc) => cc.id === x.companyId);
              const won = x.status === "ganha";
              return (
                <li key={x.id}>
                  <Link href={`/empresas/${x.companyId}`} className="flex items-center gap-3 border-b border-line/70 py-2 last:border-b-0 hover:bg-soft/40">
                    <span className={cn("grid size-7 shrink-0 place-items-center rounded-full", won ? "bg-ok text-white" : "bg-brand-soft text-brand")}>
                      {won ? <Trophy size={13} /> : <XCircle size={13} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-semibold text-ink">{c?.nome}</span>
                      <span className="block truncate text-[11.5px] text-muted">
                        {won ? saleLabel(x) : x.motivo?.split(" — ")[0]} · {fmtDateShort(x.closedAt)}
                      </span>
                    </span>
                    <span className={cn("text-[12.5px] font-bold tabular-nums", won ? "text-ink" : "text-muted line-through")}>{moneyShort(dealValue(x))}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ),
    },
    {
      id: "equipe-operacao",
      title: "Quem está fazendo o quê",
      subtitle: "Clique no título da coluna para ordenar",
      defaultSize: "lg",
      allowedSizes: ["md", "lg"],
      defaultRows: 3,
      allowedRows: [2, 3, 4],
      render: () => (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-[13px] tabular-nums">
            <thead>
              <tr className="border-y border-line text-left text-[11.5px] text-muted">
                <th className="py-2 pr-3 font-medium">Pessoa</th>
                {COLUNAS.filter((c) => manager || c.key !== "whatsapp").map((c) => (
                  <th key={c.key} className="px-3 py-2 text-right font-medium" aria-sort={sort === c.key ? "descending" : undefined}>
                    <span className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => setSort(c.key)} className={cn("whitespace-nowrap hover:text-ink", sort === c.key && "font-semibold text-ink underline underline-offset-4")}>
                        {c.label}
                      </button>
                      <InfoTip id={c.info} />
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {detail.length === 0 && (
                <tr>
                  <td colSpan={manager ? 11 : 10} className="py-6 text-center text-muted">
                    Ninguém com atividade neste recorte.
                  </td>
                </tr>
              )}
              {detail.map((r) => {
                const late = r.atrasadas.reduce((a, b) => a + b, 0);
                return (
                  <tr key={r.user.id} className="border-b border-line/70 last:border-b-0 hover:bg-soft/40">
                    <td className="py-2.5 pr-3">
                      <span className="inline-flex items-center gap-2 font-medium text-ink">
                        <UserAvatar userId={r.user.id} size={24} /> {r.user.short}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-ink">{r.concluidas}</td>
                    <td className={cn("px-3 py-2.5 text-right", r.noPrazo !== null && r.noPrazo < 60 ? "font-semibold text-brand" : "text-ink")}>{r.noPrazo === null ? "—" : `${r.noPrazo}%`}</td>
                    <td className="px-3 py-2.5 text-right">
                      {late === 0 ? (
                        <span className="text-muted">0</span>
                      ) : (
                        <span className="inline-flex items-center justify-end gap-1" title={`1 a 3 dias: ${r.atrasadas[0]} · 4 a 7 dias: ${r.atrasadas[1]} · mais de 7 dias: ${r.atrasadas[2]}`}>
                          <b className="mr-1 text-brand">{late}</b>
                          {r.atrasadas.map((n, i) => (
                            <span key={i} className={cn("min-w-5 rounded-[3px] px-1 text-center text-[11px]", n === 0 ? "bg-soft text-muted/60" : i === 2 ? "bg-brand text-white" : i === 1 ? "bg-brand-soft text-brand" : "bg-amber-100 text-amber-900 dark:bg-amber-500/25 dark:text-amber-200")}>
                              {n}
                            </span>
                          ))}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right text-ink">{r.atrasoMedio ? `${r.atrasoMedio} d` : "—"}</td>
                    <td className="px-3 py-2.5 text-right text-ink">{r.registros}</td>
                    {manager && <td className="px-3 py-2.5 text-right text-ink">{r.whatsapp}</td>}
                    <td className={cn("px-3 py-2.5 text-right", r.diasParado === null || r.diasParado >= 3 ? "font-semibold text-brand" : "text-ink")}>{r.diasParado === null ? "nunca agiu" : r.diasParado === 0 ? "hoje" : `${r.diasParado} d`}</td>
                    <td className="px-3 py-2.5 text-right">
                      <span className="inline-flex items-center justify-end gap-2">
                        <span className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-soft sm:block">
                          <span className="block h-full rounded-full bg-navy-3" style={{ width: `${r.participacao}%` }} />
                        </span>
                        {r.participacao}%
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right text-ink">{r.avancos}</td>
                    <td className="px-3 py-2.5 text-right font-semibold text-ink">{r.vendido ? moneyShort(r.vendido) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-2 text-[11px] text-muted">
            <span>Atrasadas agora, por idade:</span>
            <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-[2px] bg-amber-100 dark:bg-amber-500/35" /> 1 a 3 dias</span>
            <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-[2px] bg-brand-soft" /> 4 a 7 dias</span>
            <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-[2px] bg-brand" /> mais de 7 dias</span>
          </div>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Painel"
        subtitle="Arraste qualquer bloco pelos 6 pontinhos no canto superior esquerdo para organizar o seu painel."
        actions={
          <Button variant="primary" size="sm" onClick={() => setTvMode(true)}>
            <Tv size={15} />
            Modo TV
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <PeriodFilter value={period} onChange={setPeriod} />
        {manager && (
          <Select
            value={owner}
            onChange={(e) => {
              setOwner(e.target.value);
              setCompanyId("");
            }}
            className="w-auto min-w-[170px]"
            aria-label="Vendedor"
          >
            <option value="">Todos os vendedores</option>
            {s.users
              .filter((u) => u.role === "vendedor" || u.role === "representante" || s.companies.some((c) => c.ownerId === u.id))
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
          </Select>
        )}
        <Select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className="w-auto max-w-[240px] min-w-[170px]" aria-label="Cliente">
          <option value="">Todos os clientes</option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </Select>
        <Select value={faixa} onChange={(e) => setFaixa(Number(e.target.value))} className="w-auto" aria-label="Valor negociado">
          {FAIXAS.map(([label], i) => (
            <option key={label} value={i}>
              {i === 0 ? "Qualquer valor negociado" : label}
            </option>
          ))}
        </Select>
        {filtered && (
          <button
            type="button"
            onClick={() => {
              setOwner(manager ? "" : user.id);
              setCompanyId("");
              setFaixa(0);
              setPeriod(defaultPeriod);
            }}
            className="inline-flex h-10 items-center gap-1 rounded-[6px] px-2 text-[12.5px] text-muted hover:text-ink"
          >
            <X size={14} /> limpar
          </button>
        )}
      </div>

      <p className="mb-3 text-xs text-muted">O período filtra conclusões, perdas, fechamentos e desempenho. A carteira e a previsão mostram a posição atual. Metas e séries têm janelas próprias.</p>
      <DraggableWidgetGrid board="dashboard" widgets={widgets} />

      <TvModeOverlay
        open={tvMode}
        onClose={() => setTvMode(false)}
        now={now}
        monthSold={pace.monthSold}
        monthGoal={pace.monthGoal}
        goalStartsIn={goals ? goalStartsIn(goals, now) : null}
        monthElapsedPct={pace.elapsedPct}
        metrics={m}
        sellers={detail}
        months={months}
        closedDeals={closed}
        companies={s.companies}
        users={s.users}
        bottleneck={insights.bottleneck}
      />
    </div>
  );
}
