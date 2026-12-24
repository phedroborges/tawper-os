"use client";

import { AlertTriangle, GitMerge, GripVertical, Headset, Pause, Search, SlidersHorizontal, Sparkles, Trophy, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AIBadge } from "@/components/ai/ai";
import { ClasseBadge, DaysInStage, DueLabel, matchesRota, PeriodFilter, RegionSelect, RotaSelect, UserAvatar } from "@/components/crm/crm";
import { classeOf } from "@/lib/carteira";
import { Badge, CountUp, Input, PageHeader, Segmented, Select } from "@/components/ui/primitives";
import { InfoCorner, InfoTip } from "@/components/ui/InfoTip";
import { FUNNELS, isManager, saleLabel, stageIndex, placeOf } from "@/lib/constants";
import { stageKeyToUi } from "@/lib/crm-map";
import { presetPeriod, fmtDateShort, inPeriod, NO_PERIOD, type Period } from "@/lib/dates";
import { matchesRegionFilter } from "@/lib/regions";
import { useNow } from "@/lib/hooks";
import { canSeeCompany, dealRisks, inSupport, missingCriteria, nextStepOf } from "@/lib/selectors";
import { useCurrentUser, useStore, warnNoBack, reportError } from "@/lib/store";
import type { Deal, FunnelId } from "@/lib/types";
import { useUI } from "@/lib/ui-store";
import { cn, moneyShort, normalize } from "@/lib/utils";

function Kanban() {
  const params = useSearchParams();
  const router = useRouter();
  const s = useStore();
  const user = useCurrentUser();
  const now = useNow();
  const open = useUI((u) => u.open);
  const toast = useUI((u) => u.toast);
  const [funnel, setFunnel] = useState<FunnelId>((params.get("f") as FunnelId) === "recorrencia" ? "recorrencia" : "aquisicao");
  const [q, setQ] = useState("");
  const [owner, setOwner] = useState("");
  const [regiao, setRegiao] = useState("");
  const [rota, setRota] = useState("");
  const [classe, setClasse] = useState("");
  const carteiraCfg = useStore((st) => st.config.carteira);
  const [period, setPeriod] = useState<Period>(NO_PERIOD);
  const hasPeriod = Boolean(period.from || period.to);
  const [onlyRisk, setOnlyRisk] = useState(false);
  const [filtrosCelular, setFiltrosCelular] = useState(false);
  const [drag, setDrag] = useState<{
    dealId: string;
    startX: number;
    startY: number;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    width: number;
    active: boolean;
  } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const overRef = useRef<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const stages = FUNNELS[funnel].stages;
  const deals = useMemo(() => {
    const n = q.trim() ? normalize(q.trim()) : "";
    return s.deals.filter((d) => {
      if (d.funnel !== funnel) return false;
      const c = s.companies.find((x) => x.id === d.companyId);
      if (!c || !canSeeCompany(user, c)) return false;
      if (owner && c.ownerId !== owner) return false;
      if (!matchesRegionFilter(regiao, c.uf)) return false;
      if (!matchesRota(rota, c.rotas)) return false;
      if (classe === "foco" && !c.foco) return false;
      if (classe && classe !== "foco" && (classeOf(c.potencialMensal, carteiraCfg) ?? "sem") !== classe) return false;
      if (n) {
        const hay = normalize(`${c.nome} ${c.razaoSocial ?? ""} ${c.cidade ?? ""} ${c.uf ?? ""} ${d.titulo}`);
        if (!hay.includes(n)) return false;
      }
      // Negócio aberto: data em que entrou na etapa atual. Venda: data da venda (sem filtro, os últimos 90 dias).
      if (d.status === "aberta") return (c.status === "ativa" || c.status === "espera") && inPeriod(d.stageEnteredAt, period);
      if (d.status === "ganha") return d.closedAt ? (hasPeriod ? inPeriod(d.closedAt, period) : inPeriod(d.closedAt, presetPeriod("90", now))) : false;
      return false;
    });
  }, [s.deals, s.companies, funnel, user, q, owner, regiao, rota, classe, carteiraCfg, period, hasPeriod, now]);

  const risks = useMemo(() => new Map(deals.map(d => [d.id, dealRisks(s, d, now)])), [deals, s, now]);
  const risky = (d: Deal) => Boolean(risks.get(d.id)?.length);

  const openDeals = deals.filter((d) => d.status === "aberta");
  const wonDeals = deals.filter((d) => d.status === "ganha");
  const openTotal = openDeals.reduce((a, d) => a + (d.valor ?? 0), 0);
  const wonTotal = wonDeals.reduce((a, d) => a + (d.valorRealizado ?? d.valor ?? 0), 0);
  const riskCount = openDeals.filter((d) => risky(d)).length;
  const hasFilters = Boolean(q || owner || regiao || rota || classe || hasPeriod || onlyRisk);
  const clearFilters = () => {
    setQ("");
    setOwner("");
    setRegiao("");
    setRota("");
    setClasse("");
    setPeriod(NO_PERIOD);
    setOnlyRisk(false);
  };

  /** Avança o que já está cumprido e avisa a etapa em que parou; false quando nada mudou. */
  const autoAdvance = useCallback(
    async (dealId: string, fallback: string, untilStageId?: string) => {
      const hops = await s.autoAdvanceDeal(dealId, { untilStageId, ignoreHold: true });
      if (!hops) return false;
      const fresh = useStore.getState().deals.find((x) => x.id === dealId);
      const landed = fresh ? FUNNELS[fresh.funnel].stages.find((x) => x.id === stageKeyToUi(fresh.stageId))?.nome : undefined;
      toast(`Etapa alterada para ${landed ?? fallback}`, { sub: hops > 1 ? "Etapas já cumpridas foram avançadas automaticamente" : undefined });
      return true;
    },
    [s, toast],
  );

  const dropDeal = useCallback(
    async (dealId: string, stageId: string) => {
      const d = s.deals.find((x) => x.id === dealId);
      if (!d || stageKeyToUi(d.stageId) === stageId || d.status !== "aberta") return;
      const st = stages.find((x) => x.id === stageId)!;
      if (st.terminal) {
        open({ kind: "win", dealId: d.id });
        return;
      }
      const c = s.companies.find((x) => x.id === d.companyId);
      const fromIdx = stageIndex(d.funnel, d.stageId);
      const toIdx = stageIndex(d.funnel, stageId);
      if (toIdx < fromIdx) {
        warnNoBack(d.id);
        return;
      }
      if (c && toIdx > fromIdx && missingCriteria(s, d, c).length === 0 && (await autoAdvance(d.id, st.nome, stageId))) return;
      open({ kind: "move", dealId: d.id, toStageId: stageId });
    },
    [s, stages, open, autoAdvance],
  );

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      if (!drag.active && dist < 6) return;
      setDrag((prev) =>
        prev
          ? {
              ...prev,
              active: true,
              x: e.clientX - prev.offsetX,
              y: e.clientY - prev.offsetY,
            }
          : null,
      );
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const colEl = el?.closest("[data-stage-id]") as HTMLElement | null;
      const stageId = colEl?.dataset.stageId ?? null;
      overRef.current = stageId;
      setOver(stageId);

      // Auto-scroll horizontal quando arrastar perto das bordas
      const board = boardRef.current;
      if (board) {
        const rect = board.getBoundingClientRect();
        if (e.clientX < rect.left + 64) board.scrollLeft -= 14;
        else if (e.clientX > rect.right - 64) board.scrollLeft += 14;
      }
    };
    const onUp = () => {
      const targetStage = overRef.current;
      const wasActive = drag.active;
      const dealId = drag.dealId;
      overRef.current = null;
      setDrag(null);
      setOver(null);
      if (wasActive && targetStage) {
        void dropDeal(dealId, targetStage).catch(e => reportError(e,"Etapa não confirmada"));
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [drag, dropDeal]);

  const startPointerDrag = (e: React.PointerEvent<HTMLElement>, d: Deal) => {
    // No toque o dedo rola o quadro; arrastar cartão é do mouse. No celular a troca de etapa é pelo botão Mover.
    if (d.status !== "aberta" || e.button !== 0 || e.pointerType === "touch") return;
    if ((e.target as HTMLElement).closest("a, button, input, select, textarea")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    overRef.current = stageKeyToUi(d.stageId);
    setDrag({
      dealId: d.id,
      startX: e.clientX,
      startY: e.clientY,
      x: rect.left,
      y: rect.top,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      active: false,
    });
  };

  const draggedDeal = drag?.active ? s.deals.find((x) => x.id === drag.dealId) : undefined;
  const draggedFromIdx = draggedDeal ? stageIndex(draggedDeal.funnel, draggedDeal.stageId) : -1;

  const startMove = async (d: Deal) => {
    const c = s.companies.find((x) => x.id === d.companyId);
    if (c && missingCriteria(s, d, c).length === 0) {
      if (await autoAdvance(d.id, "próxima etapa")) return;
      const next = FUNNELS[d.funnel].stages[stageIndex(d.funnel, d.stageId) + 1];
      if (next?.terminal) {
        open({ kind: "win", dealId: d.id });
        return;
      }
    }
    open({ kind: "move", dealId: d.id });
  };

  return (
    <div className="flex flex-col lg:min-h-0 lg:flex-1">
      <PageHeader
        kicker="Kanban · movimentação validada"
        title="Funis comerciais"
        subtitle={funnel === "recorrencia" ? "A recorrência é um ciclo: registrou a venda, o cliente volta para o Pós-venda e a venda fica na coluna Vendas." : "Arraste o cartão para mudar de etapa. O sistema valida o que falta e cria a tarefa da etapa seguinte."}
        actions={
          <Segmented
            value={funnel}
            onChange={(v) => {
              setFunnel(v);
              router.replace(`/funis?f=${v}`);
            }}
            options={[
              { value: "aquisicao", label: "Aquisição" },
              { value: "recorrencia", label: "Recorrência" },
            ]}
          />
        }
      />
      {/* Resumo rápido do funil */}
      <div className="stagger mb-3 grid grid-cols-4 gap-2 sm:mb-4 sm:grid-cols-2 sm:gap-3 xl:grid-cols-4">
        <div className="relative min-w-0 rounded-[10px] border border-line bg-white px-2 py-2 shadow-card sm:px-3.5 sm:py-2.5">
          <InfoTip id="funil_aberto" className={CANTO} />
          <div className="truncate text-[10.5px] font-medium text-muted sm:text-[11.5px]">Em aberto</div>
          <div className="mt-0.5 truncate text-[16px] font-bold tracking-tight sm:text-[22px] text-ink tabular-nums"><CountUp value={openDeals.length} /></div>
          <div className="hidden truncate text-[11px] text-muted sm:block">negócios no funil</div>
        </div>
        <div className="relative min-w-0 rounded-[10px] border border-line bg-white px-2 py-2 shadow-card sm:px-3.5 sm:py-2.5">
          <InfoTip id="pipeline" className={CANTO} />
          <div className="truncate text-[10.5px] font-medium text-muted sm:text-[11.5px]"><span className="sm:hidden">Pipeline R$</span><span className="hidden sm:inline">Pipeline em aberto</span></div>
          <div className="mt-0.5 truncate text-[16px] font-bold tracking-tight sm:text-[22px] text-ink tabular-nums"><span className="sm:hidden">{openTotal ? moneyShort(openTotal).replace(/^R\$\s?/, "").replace(" mil", "k") : "—"}</span><span className="hidden sm:inline"><CountUp value={openTotal ? moneyShort(openTotal) : "—"} /></span></div>
          <div className="hidden truncate text-[11px] text-muted sm:block">soma dos valores estimados</div>
        </div>
        <InfoCorner id="risco_negocio" className={cn(CANTO, onlyRisk && "text-white/80 hover:text-white")}>
          <button
            type="button"
            onClick={() => setOnlyRisk((v) => !v)}
            className={cn(
              "lift min-w-0 rounded-[10px] border px-2 py-2 text-left hover:border-navy-3/40 active:scale-[0.98] sm:px-3.5 sm:py-2.5",
              onlyRisk
                ? "border-navy bg-navy text-white shadow-[0_8px_18px_-8px_rgba(10,29,63,0.55)]"
                : riskCount > 0
                ? "border-brand/30 bg-brand-soft/40 text-ink shadow-card"
                : "border-line bg-white text-ink shadow-card",
            )}
          >
            <div className={cn("truncate text-[10.5px] font-medium sm:text-[11.5px]", onlyRisk ? "text-white/80" : "text-muted")}><span className="sm:hidden">Em risco</span><span className="hidden sm:inline">Negócios em risco</span></div>
            <div className={cn("mt-0.5 truncate text-[16px] font-bold tracking-tight sm:text-[22px]", onlyRisk ? "text-white" : riskCount > 0 ? "text-brand" : "text-ink")}>
              <CountUp value={riskCount} />
            </div>
            <div className={cn("hidden truncate text-[11px] sm:block", onlyRisk ? "text-white/70" : "text-muted")}>
              {onlyRisk ? "clique para mostrar todos" : "clique para filtrar"}
            </div>
          </button>
        </InfoCorner>
        <div className="relative min-w-0 rounded-[10px] border border-line bg-white px-2 py-2 shadow-card sm:px-3.5 sm:py-2.5">
          <InfoTip id="vendas_ganhas" className={CANTO} />
          <div className="truncate text-[10.5px] font-medium text-muted sm:text-[11.5px]"><span className="sm:hidden">Ganho R$</span><span className="hidden sm:inline">Vendas ganhas</span></div>
          <div className="mt-0.5 truncate text-[16px] font-bold tracking-tight sm:text-[22px] text-ok tabular-nums"><span className="sm:hidden">{wonTotal ? moneyShort(wonTotal).replace(/^R\$\s?/, "").replace(" mil", "k") : "—"}</span><span className="hidden sm:inline"><CountUp value={wonTotal ? moneyShort(wonTotal) : "—"} /></span></div>
          <div className="hidden truncate text-[11px] text-muted sm:block">
            {wonDeals.length} {wonDeals.length === 1 ? "venda" : "vendas"} · {hasPeriod ? "no período" : "últimos 90 dias"}
          </div>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 md:max-w-[300px] md:min-w-[200px]">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar empresa ou cidade..." className="pl-9" />
        </div>
        <button
          type="button"
          onClick={() => setFiltrosCelular((v) => !v)}
          className={cn("inline-flex h-10 items-center gap-1.5 rounded-[6px] border px-3 text-[12.5px] md:hidden", filtrosCelular || hasFilters ? "border-navy text-navy" : "border-line text-muted")}
        >
          <SlidersHorizontal size={14} /> Filtros{hasFilters ? " ·" : ""}
        </button>
        <div className={cn("contents", !filtrosCelular && "max-md:hidden")}>
        {isManager(user) && (
          <Select value={owner} onChange={(e) => setOwner(e.target.value)} className="w-auto">
            <option value="">Todos os vendedores</option>
            {s.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.short}
              </option>
            ))}
          </Select>
        )}
        <RotaSelect value={rota} onChange={setRota} companies={s.companies.filter((c) => !owner || c.ownerId === owner)} />
        <Select value={classe} onChange={(e) => setClasse(e.target.value)} className="w-auto" aria-label="Classe">
          <option value="">Todas as classes</option>
          <option value="A">Classe A</option>
          <option value="B">Classe B</option>
          <option value="C">Classe C</option>
          <option value="sem">Sem potencial</option>
          <option value="foco">Só contas foco</option>
        </Select>
        <RegionSelect value={regiao} onChange={setRegiao} ufs={s.companies.map((c) => c.uf)} />
        <p className="basis-full text-xs text-muted">Abertos pela entrada na etapa · Ganhos pela data de fechamento{!hasPeriod && " nos últimos 90 dias"}.</p>
        <PeriodFilter value={period} onChange={setPeriod} />
        <button
          type="button"
          onClick={() => setOnlyRisk((v) => !v)}
          className={cn("inline-flex h-10 items-center gap-1.5 rounded-[6px] border px-3 text-[12.5px]", onlyRisk ? "border-navy bg-navy text-white" : "border-line bg-white text-muted hover:text-ink")}
        >
          <AlertTriangle size={14} /> Só com risco
        </button>
        </div>
        {hasFilters && (
          <button type="button" onClick={clearFilters} className="inline-flex h-10 items-center gap-1 px-2 text-[12.5px] text-muted hover:text-ink">
            <X size={14} /> limpar
          </button>
        )}
        <span className="ml-auto hidden xl:inline text-[12px] text-muted">{FUNNELS[funnel].subtitulo}</span>
      </div>

      <div ref={boardRef} className={cn("no-scrollbar -mx-4 overflow-x-auto px-4 pb-1 md:-mx-6 md:px-6 2xl:-mx-8 2xl:px-8 lg:min-h-0 lg:flex-1 lg:overflow-y-hidden", drag?.active && "select-none cursor-grabbing")}>
        {/* Cada etapa ganha uma fatia igual da largura, nunca menos que 240px: telas largas mostram todas. */}
        <div className="stagger grid h-full auto-cols-[minmax(240px,1fr)] grid-flow-col gap-3">
          {stages.map((st, stIdx) => {
            const col = deals
              .filter((d) => stageKeyToUi(d.stageId) === st.id && (!onlyRisk || (d.status === "aberta" && risky(d))))
              .sort((a, b) => {
                if (st.terminal) return (b.closedAt ?? "").localeCompare(a.closedAt ?? "");
                const ra = risky(a) ? 0 : 1;
                const rb = risky(b) ? 0 : 1;
                if (ra !== rb) return ra - rb;
                return (a.stageEnteredAt ?? "").localeCompare(b.stageEnteredAt ?? "");
              });
            const total = col.reduce((a, d) => a + (d.valorRealizado ?? d.valor ?? 0), 0);
            const isOverOther = Boolean(drag?.active && over === st.id && draggedDeal && stageKeyToUi(draggedDeal.stageId) !== st.id);
            const isValidDrop = isOverOther && stIdx > draggedFromIdx;
            const isInvalidDrop = isOverOther && stIdx < draggedFromIdx;
            return (
              <section
                key={st.id}
                data-stage-id={st.id}
                className={cn(
                  "flex min-h-0 min-w-0 flex-col rounded-[8px] border transition-all duration-150 lg:h-full",
                  st.terminal ? "border-line bg-ok-soft/30" : "border-line bg-soft/50",
                  isValidDrop && "border-navy/50 bg-navy/[0.04] ring-2 ring-navy/15",
                  isInvalidDrop && "border-brand/40 bg-brand-soft/20",
                )}
              >
                <header className="border-b border-line/80 px-3 pt-2.5 pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
                      {st.terminal && <Trophy size={14} className="text-ok" />}
                      {st.nome}
                    </h3>
                    <span className="rounded-full bg-white px-2 text-[11px] leading-5 font-bold text-navy-3">{col.length}</span>
                  </div>
                  <div className="mt-0.5 flex justify-between text-[11px] text-muted">
                    <span>{total ? moneyShort(total) : "—"}</span>
                    <span>{st.terminal ? (hasPeriod ? "no período" : "últimos 90 dias") : `limite ${st.limiteDias}d`}</span>
                  </div>
                </header>
                <div className="no-scrollbar flex min-h-[220px] flex-1 flex-col gap-2 overflow-y-auto p-2 lg:min-h-0">
                  {isValidDrop && (
                    <div className="rounded-[8px] border-2 border-dashed border-navy/40 bg-navy/[0.05] px-3 py-2.5 text-center text-[11.5px] font-semibold text-navy transition-all">
                      Soltar para mover para {st.nome}
                    </div>
                  )}
                  {isInvalidDrop && (
                    <div className="rounded-[8px] border border-dashed border-brand/40 bg-brand-soft/30 px-3 py-2 text-center text-[11px] font-medium text-brand">
                      Não é possível voltar etapa
                    </div>
                  )}
                  {col.map((d) => {
                    const c = s.companies.find((x) => x.id === d.companyId)!;
                    const next = nextStepOf(s, d.companyId);
                    const overdue = risks.get(d.id)?.includes("Tarefa atrasada");
                    const sug = s.suggestions.some((x) => x.companyId === c.id && x.status === "pendente");
                    const isRisk = risky(d);
                    const isDragging = drag?.active && drag.dealId === d.id;
                    return (
                      <article
                        key={d.id}
                        onPointerDown={(e) => startPointerDrag(e, d)}
                        className={cn(
                          "group rounded-[8px] border bg-white p-3 transition-all duration-150 hover:border-navy-3/30",
                          d.status === "aberta" && "cursor-grab",
                          isRisk ? "border-brand/35 bg-brand-soft/10" : "border-line",
                          isDragging && "border-dashed border-navy/35 bg-navy/[0.03] opacity-35 scale-[0.98]",
                        )}
                      >
                        <div className="flex items-start gap-1.5">
                          <GripVertical size={14} className="mt-0.5 shrink-0 text-line group-hover:text-muted" />
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 items-center gap-1">
                              <Link href={`/empresas/${c.id}`} className="block truncate text-[13px] leading-snug font-medium text-ink hover:underline">
                                {c.nome}
                              </Link>
                              <ClasseBadge company={c} className="shrink-0" />
                            </div>
                            <div className="truncate text-[11px] text-muted">
                              {placeOf(c)} · {d.titulo}
                            </div>
                          </div>
                          <UserAvatar userId={c.ownerId} size={22} />
                        </div>
                        {d.status === "ganha" ? (
                          <div className="mt-2 flex items-center justify-between gap-2 text-[12px]">
                            <Badge tone="green">{saleLabel(d)}</Badge>
                            <span className="text-[11px] text-muted">{fmtDateShort(d.closedAt)}</span>
                            <span className="ml-auto text-[13.5px] font-bold text-ok">{moneyShort(d.valorRealizado ?? d.valor)}</span>
                          </div>
                        ) : (
                          <>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <DaysInStage deal={d} />
                              {isRisk && (
                                <InfoTip id="risco_negocio" motivos={risks.get(d.id)} className="bg-brand-soft px-1.5 text-[11px] font-semibold text-brand">
                                  risco
                                </InfoTip>
                              )}
                              {c.status === "espera" && (
                                <Badge tone="amber">
                                  <Pause size={10} /> espera
                                </Badge>
                              )}
                              {inSupport(s, c.id) && (
                                <Badge tone="amber">
                                  <Headset size={10} /> em suporte
                                </Badge>
                              )}
                              {c.influenciadoraId && (
                                <Badge tone="ai">
                                  <GitMerge size={10} /> dependente
                                </Badge>
                              )}
                              {sug && <AIBadge label="sugestão" />}
                              {d.valor ? <span className="ml-auto text-[11.5px] font-semibold text-ink">{moneyShort(d.valor)}</span> : null}
                            </div>
                            <div className={cn("mt-2 rounded-[6px] px-2 py-1.5 text-[11.5px]", overdue ? "bg-brand-soft/60" : "bg-soft/70")}>
                              {c.status === "espera" ? (
                                <span className="text-warn">{c.standby?.motivo}</span>
                              ) : next ? (
                                <>
                                  <div className="truncate font-medium text-ink">{next.titulo}</div>
                                  <DueLabel iso={next.dueAt} className="text-[11px]" />
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    open({ kind: "newActivity", companyId: c.id });
                                  }}
                                  className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
                                  title="Agendar próximo passo"
                                >
                                  <AlertTriangle size={11} /> Sem próximo passo
                                </button>
                              )}
                            </div>
                          </>
                        )}
                        {d.status === "aberta" && (
                          <div className="mt-1.5 flex gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => open({ kind: "quick", companyId: c.id })}
                              className="inline-flex flex-1 items-center justify-center gap-1 rounded-[4px] py-1 text-[11px] font-semibold text-navy hover:bg-navy/5"
                              title="Registrar atividade"
                            >
                              <Sparkles size={11} /> Registrar
                            </button>
                            <button
                              type="button"
                              onClick={() => open({ kind: "viewStage", dealId: d.id })}
                              className="flex-1 rounded-[4px] py-1 text-[11px] font-semibold text-navy-3 hover:bg-soft"
                            >
                              Etapa
                            </button>
                            <button type="button" onClick={() => void startMove(d).catch(e => reportError(e,"Etapa não confirmada"))} className="flex-1 rounded-[4px] py-1 text-[11px] font-semibold text-navy-3 hover:bg-soft">
                              Mover →
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                  {col.length === 0 && !isOverOther && <div className="grid flex-1 place-items-center py-6 text-[11.5px] text-muted/70">Vazio</div>}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {/* Cartão flutuante animado dentro do sistema durante o arraste */}
      {drag?.active && draggedDeal && (() => {
        const c = s.companies.find((x) => x.id === draggedDeal.companyId);
        if (!c) return null;
        const next = nextStepOf(s, draggedDeal.companyId);
        const overdue = risks.get(draggedDeal.id)?.includes("Tarefa atrasada");
        const isRisk = risky(draggedDeal);
        return (
          <div
            style={{
              position: "fixed",
              left: drag.x,
              top: drag.y,
              width: drag.width,
              zIndex: 60,
              pointerEvents: "none",
            }}
            className={cn(
              "rounded-[8px] border bg-white p-3 shadow-2xl ring-2 ring-navy/20 rotate-[1.5deg] scale-[1.03]",
              isRisk ? "border-brand/40" : "border-navy/30",
            )}
          >
            <div className="flex items-start gap-1.5">
              <GripVertical size={14} className="mt-0.5 shrink-0 text-navy" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] leading-snug font-semibold text-ink">{c.nome}</div>
                <div className="truncate text-[11px] text-muted">
                  {placeOf(c)} · {draggedDeal.titulo}
                </div>
              </div>
              <UserAvatar userId={c.ownerId} size={22} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <DaysInStage deal={draggedDeal} />
              {draggedDeal.valor ? <span className="ml-auto text-[11.5px] font-semibold text-ink">{moneyShort(draggedDeal.valor)}</span> : null}
            </div>
            {next && (
              <div className={cn("mt-2 rounded-[6px] px-2 py-1.5 text-[11.5px]", overdue ? "bg-brand-soft/60" : "bg-soft/70")}>
                <div className="truncate font-medium text-ink">{next.titulo}</div>
                <DueLabel iso={next.dueAt} className="text-[11px]" />
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}

/** "i" no canto do cartão; no celular desce para a linha do número. */
const CANTO = "absolute! top-auto! right-1.5! bottom-2! sm:top-3! sm:right-3! sm:bottom-auto!";

export default function FunisPage() {
  return (
    <Suspense>
      <Kanban />
    </Suspense>
  );
}
