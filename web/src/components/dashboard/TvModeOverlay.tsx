"use client";

import {
  Activity,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  FileText,
  Handshake,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  Play,
  Sun,
  Target,
  Trophy,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { ColumnChart } from "@/components/charts/Charts";
import { UserAvatar } from "@/components/crm/crm";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Badge, Button, Card, Empty, Progress, Segmented } from "@/components/ui/primitives";
import { saleLabel } from "@/lib/constants";
import type { salesByMonth, SellerDetail } from "@/lib/dashboard";
import { fmtDateShort } from "@/lib/dates";
import { useMounted } from "@/lib/hooks";
import { dealValue, type Metric } from "@/lib/selectors";
import { useTheme } from "@/lib/theme";
import type { Company, Deal, User } from "@/lib/types";
import { cn, money, moneyShort } from "@/lib/utils";

interface TvModeOverlayProps {
  open: boolean;
  onClose: () => void;
  now: Date;
  monthSold: number;
  monthGoal: number;
  /** Meta definida que ainda não começou (ex.: "janeiro de 2027"). */
  goalStartsIn?: string | null;
  monthElapsedPct: number;
  metrics: Record<string, Metric>;
  sellers: (SellerDetail & { whatsapp: number })[];
  months: ReturnType<typeof salesByMonth>;
  closedDeals: Deal[];
  companies: Company[];
  users: User[];
  bottleneck: { stageName: string; count: number; valor: number; overLimit?: { name: string; media: number; limite: number } } | null;
}

function TvCardHeader({
  title,
  kicker,
  action,
}: {
  title: ReactNode;
  kicker?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line/70 px-5 py-4">
      <div className="min-w-0">
        <h3 className="truncate text-[18px] font-bold tracking-[-0.01em] text-ink xl:text-[21px]">{title}</h3>
        {kicker && <div className="mt-0.5 truncate text-[12.5px] font-medium uppercase tracking-wide text-muted xl:text-[13px]">{kicker}</div>}
      </div>
      {action}
    </div>
  );
}

function TvStat({
  label,
  value,
  sub,
  tone = "neutral",
  icon,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "neutral" | "bad" | "good" | "warn";
  icon?: ReactNode;
}) {
  const valueColor =
    tone === "bad" ? "text-brand" : tone === "warn" ? "text-warn" : tone === "good" ? "text-ok" : "text-ink";
  return (
    <div className="flex flex-col justify-between rounded-[8px] border border-line bg-white px-5 py-4 text-left">
      <div className="flex items-center gap-2">
        {icon && <span className={cn("text-muted", tone === "bad" && "text-brand", tone === "warn" && "text-warn", tone === "good" && "text-ok")}>{icon}</span>}
        <span className="line-clamp-2 text-[12.5px] leading-snug font-semibold uppercase tracking-wide text-muted xl:text-[13.5px]">
          {label}
        </span>
      </div>
      <div className={cn("mt-2 text-[34px] leading-none font-bold tracking-[-0.02em] tabular-nums xl:text-[42px]", valueColor)}>
        {value}
      </div>
      {sub && <div className="mt-2 truncate text-[13px] text-muted xl:text-[14.5px]">{sub}</div>}
    </div>
  );
}

/** Separado para o segundo que passa não redesenhar o painel inteiro. */
function TvClock() {
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return clock.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function TvModeOverlay({
  open,
  onClose,
  now,
  monthSold,
  monthGoal,
  goalStartsIn,
  monthElapsedPct,
  metrics,
  sellers,
  months,
  closedDeals,
  companies,
  users,
  bottleneck,
}: TvModeOverlayProps) {
  const mounted = useMounted();
  const { isDark, toggleTheme } = useTheme();
  const dark = mounted && isDark;
  const [slide, setSlide] = useState<"geral" | "evolucao">("geral");
  const [autoRotate, setAutoRotate] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!open || !autoRotate) return;
    const t = setInterval(() => setSlide((s) => (s === "geral" ? "evolucao" : "geral")), 18_000);
    return () => clearInterval(t);
  }, [open, autoRotate]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => undefined);
      }
      return;
    }
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
  }, [open]);

  if (!open) return null;

  const goalPct = monthGoal > 0 ? Math.min(140, Math.round((monthSold / monthGoal) * 100)) : 0;
  const expectedNow = monthGoal * (monthElapsedPct / 100);
  const onPace = monthGoal <= 0 ? true : monthSold >= expectedNow;
  const paceDiff = monthSold - expectedNow;
  const wonDeals = closedDeals.filter((d) => d.status === "ganha").slice(0, 6);

  const avgExec = sellers.length
    ? Math.round(sellers.reduce((sum, s) => sum + (s.noPrazo ?? 100), 0) / sellers.length)
    : 100;

  const leaderboard = [...sellers].sort(
    (a, b) => b.vendido - a.vendido || b.avancos - a.avancos || b.concluidas - a.concluidas,
  );

  const toggleFs = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    } else {
      document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
  };

  const dateStr = now.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-paper text-ink">
      {/* Topbar idêntica ao Design System da Tawper, em escala de TV */}
      <header className="flex h-20 shrink-0 items-center justify-between border-b border-line bg-white px-7">
        <div className="flex items-center gap-5">
          <BrandLogo className="h-auto w-[144px]" priority />
          <span className="h-8 w-px bg-line" />
          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-[19px] font-bold tracking-[-0.01em] text-ink xl:text-[21px]">Painel Comercial</span>
              <Badge tone="green" className="px-2.5 py-0.5 text-[13px]">
                <span className="size-2 animate-pulse rounded-full bg-ok" />
                Ao vivo
              </Badge>
            </div>
            <div className="text-[13px] capitalize text-muted xl:text-[14px]">{dateStr}</div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Segmented
            value={slide}
            onChange={setSlide}
            options={[
              { value: "geral", label: "Visão Geral" },
              { value: "evolucao", label: "Evolução & Funil" },
            ]}
          />

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setAutoRotate((v) => !v)}
            title={autoRotate ? "Pausar alternância automática" : "Ativar alternância automática"}
            className="h-10 border border-line bg-white px-3 text-[13.5px]"
          >
            {autoRotate ? <Pause size={16} /> : <Play size={16} />}
            <span className="hidden sm:inline">{autoRotate ? "Auto" : "Pausado"}</span>
          </Button>

          <div className="rounded-[6px] border border-line bg-soft px-4 py-2 text-[20px] font-bold leading-none tabular-nums text-ink xl:text-[22px]">
            <TvClock />
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={toggleTheme}
            title={dark ? "Modo claro" : "Modo escuro"}
            className="h-10 border border-line bg-white px-3"
          >
            {dark ? <Sun size={17} /> : <Moon size={17} />}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={toggleFs}
            title={isFullscreen ? "Sair da tela cheia" : "Tela cheia"}
            className="h-10 border border-line bg-white px-3"
          >
            {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </Button>

          <Button variant="outline" size="sm" onClick={onClose} className="h-10 px-3.5 text-[13.5px]">
            <X size={16} />
            Sair (Esc)
          </Button>
        </div>
      </header>

      {/* Corpo do Modo TV em escala de exibição para TV */}
      <div className="flex min-h-0 flex-1 flex-col gap-5 p-6 xl:p-7">
        {/* Linha 1: Ritmo da Meta + 4 Stats do sistema */}
        <div className="grid shrink-0 gap-4 xl:grid-cols-[1.5fr_repeat(4,minmax(0,1fr))]">
          <Card className="flex flex-col justify-between p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-[12.5px] font-semibold uppercase tracking-wide text-muted xl:text-[13.5px]">
                  <Target size={16} className="text-brand" />
                  Ritmo da Meta · Mês atual
                </div>
                <div className="mt-2 flex items-baseline gap-2.5">
                  <span className="text-[36px] font-bold leading-none tracking-[-0.02em] tabular-nums text-ink xl:text-[42px]">
                    {moneyShort(monthSold)}
                  </span>
                  {monthGoal > 0 && <span className="text-[15px] font-medium text-muted xl:text-[17px]">de {moneyShort(monthGoal)}</span>}
                </div>
              </div>
              {monthGoal > 0 && (
                <Badge tone={goalPct >= 100 ? "green" : onPace ? "navy" : "red"} className="px-2.5 py-1 text-[13px]">
                  {goalPct >= 100
                    ? "Meta batida"
                    : onPace
                      ? `+${moneyShort(paceDiff)} acima`
                      : `${moneyShort(Math.abs(paceDiff))} abaixo`}
                </Badge>
              )}
            </div>

            {monthGoal > 0 ? (
              <div className="mt-4">
                <div className="relative h-3.5 w-full overflow-hidden rounded-full bg-soft">
                  <div
                    className={cn("h-full rounded-full transition-all duration-500", goalPct >= 100 ? "bg-ok" : onPace ? "bg-navy" : "bg-brand")}
                    style={{ width: `${Math.min(100, goalPct)}%` }}
                  />
                  <div
                    title={`Ritmo esperado hoje (${monthElapsedPct}%)`}
                    className="absolute top-0 bottom-0 w-1 bg-ink/75"
                    style={{ left: `${Math.min(99, Math.max(1, monthElapsedPct))}%` }}
                  />
                </div>
                <div className="mt-2 flex justify-between text-[13px] text-muted xl:text-[14px]">
                  <span>
                    <b className="text-ink">{goalPct}%</b> da meta atingida
                  </span>
                  <span>
                    Esperado hoje: <b className="text-ink">{monthElapsedPct}%</b>
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-3 text-[14px] text-muted">{goalStartsIn ? `A meta começa em ${goalStartsIn}.` : "Meta mensal não configurada."}</div>
            )}
          </Card>

          <TvStat label="Em negociação" value={metrics.negociacao.value} sub={metrics.negociacao.sub} icon={<Handshake size={18} />} />
          <TvStat label="Propostas abertas" value={metrics.propostas.value} sub={metrics.propostas.sub} icon={<FileText size={18} />} />
          <TvStat label="Ganhos (30d)" value={metrics.ganhos.value} sub={metrics.ganhos.sub} tone="good" icon={<Trophy size={18} />} />
          <TvStat
            label="Execução no prazo"
            value={`${avgExec}%`}
            sub={`${metrics.feitas.value} concluídas · ${metrics.atrasadas.value} atrasadas`}
            tone={avgExec >= 80 ? "good" : avgExec >= 60 ? "warn" : "bad"}
            icon={<CheckCircle2 size={18} />}
          />
        </div>

        {/* Painel principal alternável */}
        {slide === "geral" ? (
          <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[1.45fr_1fr]">
            {/* Esquerda: Placar da Equipe */}
            <Card className="flex min-h-0 flex-col">
              <TvCardHeader
                kicker="Incentivo e compromisso · ordenado por resultado e avanço"
                title="Placar da equipe"
                action={<span className="text-[13.5px] font-medium text-muted xl:text-[14.5px]">{leaderboard.length} vendedores ativos</span>}
              />
              <div className="scrollbar-thin min-h-0 flex-1 divide-y divide-line/70 overflow-y-auto">
                {leaderboard.map((r, idx) => {
                  const late = r.atrasadas.reduce((a, b) => a + b, 0);
                  const exec = r.noPrazo ?? 100;
                  return (
                    <div key={r.user.id} className="flex items-center gap-4 px-5 py-4">
                      <span
                        className={cn(
                          "grid size-10 shrink-0 place-items-center rounded-full border text-[15px] font-bold tabular-nums",
                          idx === 0
                            ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                            : idx === 1
                              ? "border-slate-400/45 bg-slate-400/20 text-slate-200"
                              : idx === 2
                                ? "border-orange-400/45 bg-orange-500/20 text-orange-200"
                                : "border-line bg-soft text-muted",
                        )}
                      >
                        {idx + 1}º
                      </span>
                      <UserAvatar userId={r.user.id} size={46} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="truncate text-[17px] font-bold text-ink xl:text-[20px]">{r.user.name}</span>
                          <span className="text-[19px] font-bold tabular-nums text-ink xl:text-[22px]">
                            {r.vendido > 0 ? moneyShort(r.vendido) : "R$ 0"}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center gap-3.5">
                          <Progress
                            value={exec}
                            tone={exec >= 80 ? "green" : exec >= 60 ? "amber" : "red"}
                            className="h-3 flex-1"
                          />
                          <span
                            className={cn(
                              "w-32 text-right text-[13.5px] font-semibold tabular-nums xl:w-36 xl:text-[14.5px]",
                              exec >= 80 ? "text-ok" : exec >= 60 ? "text-warn" : "text-brand",
                            )}
                          >
                            {r.noPrazo === null ? "—" : `${exec}% no prazo`}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-5 text-[13.5px] text-muted xl:text-[14.5px]">
                          <span>{r.concluidas} feitas</span>
                          <span>{r.avancos} avanços de etapa</span>
                          <span>{r.registros} registros</span>
                          {late > 0 ? (
                            <span className="font-semibold text-brand">{late} atrasadas</span>
                          ) : (
                            <span className="font-semibold text-ok">Em dia</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            {/* Direita: Últimos ganhos + Saúde operacional */}
            <div className="flex min-h-0 flex-col gap-5">
              <Card className="flex min-h-0 flex-1 flex-col">
                <TvCardHeader kicker="Fechamentos recentes" title="Últimos ganhos" action={<Trophy size={20} className="text-ok" />} />
                <div className="scrollbar-thin min-h-0 flex-1 divide-y divide-line/70 overflow-y-auto">
                  {wonDeals.length === 0 && <Empty title="Nenhum fechamento neste período" />}
                  {wonDeals.map((d) => {
                    const comp = companies.find((c) => c.id === d.companyId);
                    const seller = users.find((u) => u.id === d.ownerId);
                    return (
                      <div key={d.id} className="flex items-center gap-3.5 px-5 py-3.5">
                        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ok text-white">
                          <Trophy size={18} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[16px] font-semibold text-ink xl:text-[17.5px]">{comp?.nome ?? "Cliente"}</div>
                          <div className="truncate text-[13.5px] text-muted xl:text-[14px]">
                            {seller?.short ?? "Equipe"} · {saleLabel(d)} · {fmtDateShort(d.closedAt)}
                          </div>
                        </div>
                        <div className="shrink-0 text-[17px] font-bold tabular-nums text-ink xl:text-[19px]">{moneyShort(dealValue(d))}</div>
                      </div>
                    );
                  })}
                </div>
              </Card>

              <Card className="shrink-0">
                <TvCardHeader kicker="Onde agir agora" title="Saúde e cobrança" />
                <div className="grid grid-cols-3 divide-x divide-line/80 p-5">
                  <div className="pr-4">
                    <div className="flex items-center gap-1.5 text-[12.5px] font-semibold uppercase tracking-wide text-brand xl:text-[13.5px]">
                      <CalendarClock size={15} /> Atrasos
                    </div>
                    <div className="mt-1.5 text-[32px] font-bold leading-none tabular-nums text-brand xl:text-[38px]">{metrics.atrasadas.value}</div>
                    <div className="mt-1 text-[13px] text-muted xl:text-[14px]">tarefas vencidas</div>
                  </div>
                  <div className="px-4">
                    <div className="flex items-center gap-1.5 text-[12.5px] font-semibold uppercase tracking-wide text-muted xl:text-[13.5px]">
                      <CircleAlert size={15} className="text-brand" /> Sem próximo passo
                    </div>
                    <div className="mt-1.5 text-[32px] font-bold leading-none tabular-nums text-ink xl:text-[38px]">{metrics.semProximo.value}</div>
                    <div className="mt-1 text-[13px] text-muted xl:text-[14px]">contas ativas</div>
                  </div>
                  <div className="pl-4">
                    <div className="flex items-center gap-1.5 text-[12.5px] font-semibold uppercase tracking-wide text-muted xl:text-[13.5px]">
                      <AlertTriangle size={15} className="text-warn" /> Estagnadas
                    </div>
                    <div className="mt-1.5 text-[32px] font-bold leading-none tabular-nums text-ink xl:text-[38px]">{metrics.estagnadas.value}</div>
                    <div className="mt-1 truncate text-[13px] text-muted xl:text-[14px]">
                      {bottleneck ? `Foco: ${bottleneck.stageName}` : "Dentro do prazo"}
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-2">
            <Card className="flex min-h-0 flex-col">
              <TvCardHeader kicker="Últimos 6 meses" title="Vendas por mês" />
              <div className="flex flex-1 flex-col justify-center px-6 py-5">
                <ColumnChart
                  height={320}
                  target={monthGoal > 0 ? monthGoal : undefined}
                  targetLabel={monthGoal > 0 ? `meta do mês ${moneyShort(monthGoal)}` : undefined}
                  rows={months.map((mo) => ({
                    key: mo.key,
                    label: mo.label,
                    value: mo.valor,
                    display: moneyShort(mo.valor),
                    tooltip: (
                      <>
                        <b>{money(mo.valor)}</b> em {mo.vendas} {mo.vendas === 1 ? "venda" : "vendas"}
                      </>
                    ),
                  }))}
                />
              </div>
            </Card>

            <Card className="flex min-h-0 flex-col justify-between">
              <div>
                <TvCardHeader
                  kicker="Inteligência comercial"
                  title="Onde o funil concentra valor e tempo"
                  action={<Activity size={20} className="text-muted" />}
                />
                <div className="space-y-4 p-5">
                  {bottleneck ? (
                    <>
                      <div className="rounded-[8px] border border-line bg-soft/40 p-5">
                        <div className="text-[13px] font-semibold uppercase tracking-wide text-muted xl:text-[14px]">
                          Maior concentração financeira no funil
                        </div>
                        <div className="mt-1.5 text-[24px] font-bold text-ink xl:text-[28px]">{bottleneck.stageName}</div>
                        <div className="mt-1 text-[16px] font-semibold text-navy-3 xl:text-[18px]">
                          {bottleneck.count} contas · {money(bottleneck.valor)} em aberto
                        </div>
                      </div>

                      {bottleneck.overLimit && (
                        <div className="rounded-[8px] border border-brand/30 bg-brand-soft/40 p-5">
                          <div className="text-[13px] font-semibold uppercase tracking-wide text-brand xl:text-[14px]">
                            Etapa demorando acima do limite
                          </div>
                          <div className="mt-1.5 text-[24px] font-bold text-ink xl:text-[28px]">{bottleneck.overLimit.name}</div>
                          <div className="mt-1 text-[16px] text-ink xl:text-[17.5px]">
                            Tempo médio de <b>{bottleneck.overLimit.media} dias</b> (limite da etapa: {bottleneck.overLimit.limite}d)
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <Empty title="Sem gargalos críticos no momento" />
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line px-5 py-4 text-[15px] xl:text-[16px]">
                <span>
                  Conversão: <b className="text-ink">{metrics.conversao.value}</b>
                </span>
                <span>
                  Recorrência em dia: <b className="text-ink">{metrics.recorrencia.value}</b>
                </span>
                <span>
                  Carteira ativa: <b className="text-ink">{metrics.ativas.value} contas</b>
                </span>
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
