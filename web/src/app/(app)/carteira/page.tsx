"use client";

import { AlertTriangle, ArrowUpDown, LayoutGrid, List, Plus, Search, SlidersHorizontal, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ClasseBadge, DaysInStage, DueLabel, matchesRota, StagePill, StatusBadge, UserAvatar, userName, RegionSelect } from "@/components/crm/crm";
import type { MetricaId } from "@/lib/metricas";
import { classeOf, compareOwner } from "@/lib/carteira";
import { distinctRouteNames } from "@/lib/sales-routes";
import { Badge, Card, CountUp, Input, LinkButton, PageHeader, Segmented, Select } from "@/components/ui/primitives";
import { InfoCorner, InfoTip } from "@/components/ui/InfoTip";
import { FUNNELS, MARCAS, PRENSAS, isManager, placeOf } from "@/lib/constants";
import { matchesRegionFilter } from "@/lib/regions";
import { dayDiff, fmtAgo, fmtDate } from "@/lib/dates";
import { useIsMobile, useNow } from "@/lib/hooks";
import { alertsOf, currentDealOf, isStagnant, lastInteractionAt, nextStepOf, ofCompany, riscosPorCliente, visibleCompanies } from "@/lib/selectors";
import { CARTEIRA_PAGE_SIZE, clampVisibleCount, nextVisibleCount, remainingCount } from "@/lib/window-slice";
import type { Company } from "@/lib/types";
import { useCurrentUser, useStore } from "@/lib/store";
import { useUI } from "@/lib/ui-store";
import { digitsQueryMatch } from "@/lib/br-ids";
import { cn, normalize } from "@/lib/utils";

/** O cliente entra na situação escolhida no filtro? `semProximo` só é consultado quando faz diferença. */
function matchesStatus(c: Company, status: string, semProximo: () => boolean) {
  switch (status) {
    case "so_ativas": return c.status === "ativa";
    case "ativas": return c.status === "ativa" || c.status === "espera";
    case "sem_proximo": return c.status === "ativa" && semProximo();
    case "espera": return c.status === "espera";
    case "perdidas": return c.status === "perdida";
    case "arquivadas": return c.status === "arquivada";
    default: return c.status !== "arquivada";
  }
}

function KpiCard({
  label,
  value,
  sub,
  active,
  tone,
  info,
  onClick,
}: {
  label: string;
  value: number;
  sub: string;
  active?: boolean;
  tone?: "danger" | "warn" | "neutral";
  info: MetricaId;
  onClick: () => void;
}) {
  return (
    // No celular os quatro cartões são estreitos: o "i" desce para a linha do número.
    <InfoCorner id={info} className={cn("top-auto! right-1.5! bottom-2.5! sm:top-3! sm:right-3! sm:bottom-auto!", active && "text-white/80 hover:text-white")}>
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "lift min-w-0 rounded-[10px] border p-2 text-left hover:border-navy-3/40 active:scale-[0.98] sm:p-3.5",
          active
            ? "border-navy bg-navy text-white shadow-[0_8px_18px_-8px_rgba(10,29,63,0.55)]"
            : tone === "danger" && value > 0
            ? "border-brand/30 bg-brand-soft/40 text-ink shadow-card"
            : "border-line bg-white text-ink shadow-card"
        )}
      >
        <div className={cn("line-clamp-2 text-[10.5px] leading-tight font-medium sm:text-[11.5px]", active ? "text-white/80" : "text-muted")}>{label}</div>
        <div className={cn("mt-1 text-[20px] font-bold tracking-tight tabular-nums sm:text-[26px]", active ? "text-white" : tone === "danger" && value > 0 ? "text-brand" : "text-ink")}>
          <CountUp value={value} />
        </div>
        <div className={cn("mt-0.5 hidden truncate text-[11px] sm:block", active ? "text-white/70" : "text-muted")}>{sub}</div>
      </button>
    </InfoCorner>
  );
}

export default function CarteiraPage() {
  const s = useStore();
  const user = useCurrentUser();
  const now = useNow();
  const router = useRouter();
  const { open } = useUI();
  const manager = isManager(user);
  const [viewPref, setView] = useState<"tabela" | "cartoes">("tabela");
  // Tabela de 6 colunas não cabe no celular: lá a carteira é sempre em cartões.
  const view = useIsMobile() ? "cartoes" : viewPref;
  const [q, setQ] = useState("");
  const [owner, setOwner] = useState("");
  const [regiao, setRegiao] = useState("");
  const [rota, setRota] = useState("");
  const [funil, setFunil] = useState("");
  const [etapa, setEtapa] = useState("");
  const [status, setStatus] = useState("ativas");
  const [marca, setMarca] = useState("");
  const [prensa, setPrensa] = useState("");
  const [risco, setRisco] = useState(false);
  /** "" todas · A/B/C · "sem" sem potencial · "foco" só contas foco */
  const [classe, setClasse] = useState("");
  const carteiraCfg = useStore((st) => st.config.carteira);
  const [maisFiltros, setMaisFiltros] = useState(false);
  const [filtrosCelular, setFiltrosCelular] = useState(false);
  const [sortField, setSortField] = useState<"risco" | "nome" | "etapa" | "proximo" | "interacao" | "classe" | "responsavel">("risco");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const toggleSort = (field: typeof sortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  const alerts = useMemo(() => alertsOf(s, { now }), [s, now]);
  const riscos = useMemo(() => riscosPorCliente(alerts), [alerts]);
  const supportIds = useMemo(() => {
    const ids = new Set<string>();
    for (const a of s.activities) {
      if (a.status === "pendente" && a.tipo === "Suporte") ids.add(a.companyId);
    }
    return ids;
  }, [s.activities]);

  const allVisible = useMemo(() => visibleCompanies(s, user), [s, user]);
  const rotas = useMemo(
    () => distinctRouteNames(allVisible.filter((c) => !owner || c.ownerId === owner)),
    [allVisible, owner],
  );
  const countTotal = useMemo(() => allVisible.filter((c) => c.status !== "arquivada").length, [allVisible]);
  const statusTotal = allVisible.filter((c) => matchesStatus(c, status, () => !nextStepOf(s, c.id))).length;
  const countRisco = useMemo(() => allVisible.filter((c) => riscos.has(c.id)).length, [allVisible, riscos]);
  const countSemProximo = useMemo(() => allVisible.filter((c) => c.status === "ativa" && !nextStepOf(s, c.id)).length, [allVisible, s]);
  const countEspera = useMemo(() => allVisible.filter((c) => c.status === "espera").length, [allVisible]);

  const rows = useMemo(() => {
    const n = normalize(q);
    const names = new Map(s.users.map(u => [u.id, u.short]));
    names.set("ia", "Tawper IA");
    names.set("sistema", "Sistema");
    return allVisible
      .map((c) => ({
        c,
        deal: currentDealOf(s, c.id),
        next: nextStepOf(s, c.id),
        last: lastInteractionAt(s, c.id),
      }))
      .filter(({ c, deal, next }) => {
        if (!matchesStatus(c, status, () => !next)) return false;
        if (owner && c.ownerId !== owner) return false;
        if (!matchesRegionFilter(regiao, c.uf)) return false;
        if (!matchesRota(rota, c.rotas)) return false;
        if (funil && deal?.funnel !== funil) return false;
        if (etapa && deal?.stageId !== etapa) return false;
        if (marca && c.marcaAtual !== marca) return false;
        if (prensa && c.prensa !== prensa) return false;
        if (risco && !riscos.has(c.id)) return false;
        if (classe === "foco" && !c.foco) return false;
        if (classe && classe !== "foco") {
          const k = classeOf(c.potencialMensal, carteiraCfg) ?? "sem";
          if (k !== classe) return false;
        }
        if (n) {
          const haystack = normalize(
            `${c.nome} ${c.razaoSocial ?? ""} ${(c.rotas ?? []).join(" ")} ${c.cidade ?? ""} ${c.uf ?? ""} ${c.codigo ?? ""} ${c.cnpj ?? ""} ${c.ramo ?? ""}`
          );
          const hasText = haystack.includes(n);
          const companyContacts = ofCompany(s.contacts, c.id);
          const hasDigits = digitsQueryMatch(q, c.cnpj, c.cpf, ...companyContacts.map((ct) => ct.whatsapp));
          const hasContact = companyContacts.some((ct) => normalize(ct.nome).includes(n));
          if (!hasText && !hasDigits && !hasContact) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const mul = sortDir === "asc" ? 1 : -1;
        if (sortField === "responsavel") return compareOwner(a.c, b.c, names, mul);
        if (sortField === "nome") {
          return mul * a.c.nome.localeCompare(b.c.nome, "pt-BR");
        }
        if (sortField === "etapa") {
          const sa = a.deal?.stageId ?? "";
          const sb = b.deal?.stageId ?? "";
          return mul * sa.localeCompare(sb);
        }
        if (sortField === "interacao") {
          const ta = a.last ? new Date(a.last).getTime() : 0;
          const tb = b.last ? new Date(b.last).getTime() : 0;
          return mul * (ta - tb);
        }
        if (sortField === "classe") {
          const rank = (c: typeof a.c) => (c.foco ? 0 : 1) * 10 + ({ A: 0, B: 1, C: 2 }[classeOf(c.potencialMensal, carteiraCfg) ?? "C"] ?? 3) + (c.potencialMensal ? 0 : 1);
          return mul * (rank(a.c) - rank(b.c)) || (b.c.potencialMensal ?? 0) - (a.c.potencialMensal ?? 0);
        }
        if (sortField === "proximo") {
          const da = a.next?.dueAt ?? "9999";
          const db = b.next?.dueAt ?? "9999";
          return mul * da.localeCompare(db);
        }
        const ra = riscos.has(a.c.id) ? 0 : 1;
        const rb = riscos.has(b.c.id) ? 0 : 1;
        if (ra !== rb) return mul * (ra - rb);
        return mul * ((a.next?.dueAt ?? "9").localeCompare(b.next?.dueAt ?? "9") || a.c.id.localeCompare(b.c.id));
      });
  }, [allVisible, s, q, owner, regiao, rota, funil, etapa, status, marca, prensa, risco, classe, carteiraCfg, riscos, sortField, sortDir]);

  const stages = funil ? FUNNELS[funil as "aquisicao"].stages : [...FUNNELS.aquisicao.stages, ...FUNNELS.recorrencia.stages];
  const limpar = () => {
    setQ("");
    setRota("");
    setOwner("");
    setRegiao("");
    setFunil("");
    setEtapa("");
    setMarca("");
    setPrensa("");
    setRisco(false);
    setClasse("");
    setStatus("ativas");
    setSortField("risco");
    setSortDir("asc");
  };
  const hasFilters = q || owner || regiao || rota || sortDir !== "asc" || funil || etapa || marca || prensa || risco || classe || status !== "ativas" || sortField !== "risco";

  // Fatiamento progressivo: desenha 50 contas por vez (~90% menos nós no DOM) e carrega mais ao rolar.
  const filterKey = `${view}|${q}|${owner}|${regiao}|${rota}|${funil}|${etapa}|${status}|${marca}|${prensa}|${risco}|${classe}|${sortField}|${sortDir}`;
  const [sliceState, setSliceState] = useState<{ key: string; count: number }>({ key: filterKey, count: CARTEIRA_PAGE_SIZE });
  const visibleLimit = clampVisibleCount(sliceState.key === filterKey ? sliceState.count : CARTEIRA_PAGE_SIZE, rows.length);
  const visibleRows = useMemo(() => rows.slice(0, visibleLimit), [rows, visibleLimit]);
  const remaining = remainingCount(visibleRows.length, rows.length);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (remaining <= 0 || typeof IntersectionObserver === "undefined") return;
    const node = loadMoreRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSliceState((prev) => {
            const current = prev.key === filterKey ? prev.count : CARTEIRA_PAGE_SIZE;
            return { key: filterKey, count: nextVisibleCount(current, rows.length) };
          });
        }
      },
      { rootMargin: "320px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [filterKey, remaining, rows.length]);

  return (
    <div>
      <PageHeader
        kicker={manager ? "Carteira completa" : "Minha carteira"}
        title="Carteira"
        subtitle={`${rows.length} de ${statusTotal} contas neste status · clique nas colunas para ordenar`}
        actions={
          <>
            <Segmented
              className="max-md:hidden"
              value={view}
              onChange={setView}
              options={[
                { value: "tabela", label: <span className="inline-flex items-center gap-1.5"><List size={14} /> Tabela</span> },
                { value: "cartoes", label: <span className="inline-flex items-center gap-1.5"><LayoutGrid size={14} /> Cartões</span> },
              ]}
            />
            <LinkButton href="/empresas/nova" variant="primary">
              <Plus size={16} /> Nova empresa
            </LinkButton>
          </>
        }
      />

      {/* Cards de métricas rápidas e filtros da carteira */}
      <div className="stagger mb-3 grid grid-cols-4 gap-2 sm:mb-4 sm:grid-cols-2 sm:gap-3 xl:grid-cols-4">
        <KpiCard
          label="Total da carteira"
          info="total_carteira"
          value={countTotal}
          sub="todas as contas sob gestão"
          active={status === "todas" && !risco}
          onClick={() => {
            setStatus("todas");
            setRisco(false);
          }}
        />
        <KpiCard
          label="Contas com risco"
          info="risco_cliente"
          value={countRisco}
          sub="atraso, estagnação, sem ação ou recompra"
          tone="danger"
          active={risco}
          onClick={() => {
            setRisco(!risco);
            if (!risco) setStatus("ativas");
          }}
        />
        <KpiCard
          label="Sem próximo passo"
          info="sem_proximo_carteira"
          value={countSemProximo}
          sub="precisam de atividade urgente"
          tone="danger"
          active={status === "sem_proximo"}
          onClick={() => {
            setStatus(status === "sem_proximo" ? "ativas" : "sem_proximo");
            setRisco(false);
          }}
        />
        <KpiCard
          label="Em espera"
          info="em_espera"
          value={countEspera}
          sub="negociações pausadas"
          tone="warn"
          active={status === "espera"}
          onClick={() => {
            setStatus(status === "espera" ? "ativas" : "espera");
            setRisco(false);
          }}
        />
      </div>

      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, cidade, UF, código ou contato" className="pl-9" />
          </div>
          <button
            type="button"
            onClick={() => setFiltrosCelular((v) => !v)}
            className={cn("inline-flex h-10 items-center gap-1.5 rounded-[6px] border px-3 text-[12.5px] md:hidden", filtrosCelular || hasFilters ? "border-navy text-navy" : "border-line text-muted")}
          >
            <SlidersHorizontal size={14} /> Filtros{hasFilters ? " ·" : ""}
          </button>
          <div className={cn("contents", !filtrosCelular && "max-md:hidden")}>
          {manager && (
            <Select value={owner} onChange={(e) => setOwner(e.target.value)} className="w-auto min-w-[140px]">
              <option value="">Todos os responsáveis</option>
              {s.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.short}
                </option>
              ))}
            </Select>
          )}
          <Select value={rota} onChange={(e) => setRota(e.target.value)} className="w-auto min-w-[150px]" aria-label="Rota">
            <option value="">Todas as rotas</option>
            {rotas.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
            <option value="__sem__">Sem rota</option>
          </Select>
          <Select value={classe} onChange={(e) => setClasse(e.target.value)} className="w-auto" aria-label="Classe">
            <option value="">Todas as classes</option>
            <option value="A">Classe A</option>
            <option value="B">Classe B</option>
            <option value="C">Classe C</option>
            <option value="sem">Sem potencial</option>
            <option value="foco">Só contas foco</option>
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto">
            <option value="ativas">Ativas e em espera</option>
            <option value="so_ativas">Só ativas</option>
            <option value="sem_proximo">Sem próximo passo</option>
            <option value="espera">Só em espera</option>
            <option value="perdidas">Perdidas</option>
            {manager && <option value="arquivadas">Arquivados</option>}
            <option value="todas">Todas (sem arquivados)</option>
          </Select>
          <button
            type="button"
            onClick={() => setRisco((v) => !v)}
            className={cn("inline-flex h-10 items-center gap-1.5 rounded-[6px] border px-3 text-[12.5px] transition", risco ? "border-brand bg-brand text-white" : "border-line bg-white text-muted hover:text-ink")}
          >
            <AlertTriangle size={14} /> Só com risco
          </button>
          <button type="button" onClick={() => setMaisFiltros((v) => !v)} className="inline-flex h-10 items-center gap-1.5 rounded-[6px] px-2.5 text-[12.5px] text-muted hover:text-ink">
            <SlidersHorizontal size={14} /> {maisFiltros ? "menos filtros" : "mais filtros"}
          </button>
          </div>
          {hasFilters && (
            <button type="button" onClick={limpar} className="inline-flex h-10 items-center gap-1 px-2 text-[12.5px] text-muted hover:text-ink">
              <X size={14} /> limpar
            </button>
          )}
        </div>
        {maisFiltros && (
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-2">
          <RegionSelect value={regiao} onChange={setRegiao} ufs={s.companies.map((c) => c.uf)} />
          <Select value={funil} onChange={(e) => { setFunil(e.target.value); setEtapa(""); }} className="w-auto">
            <option value="">Os dois funis</option>
            <option value="aquisicao">Aquisição</option>
            <option value="recorrencia">Recorrência</option>
          </Select>
          <Select value={etapa} onChange={(e) => setEtapa(e.target.value)} className="w-auto">
            <option value="">Todas as etapas</option>
            {stages.filter((st) => !st.terminal).map((st) => (
              <option key={`${st.funnel}-${st.id}`} value={st.id}>
                {st.nome}
              </option>
            ))}
          </Select>
          <Select value={marca} onChange={(e) => setMarca(e.target.value)} className="w-auto">
            <option value="">Todas as marcas</option>
            {MARCAS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Select>
          <Select value={prensa} onChange={(e) => setPrensa(e.target.value)} className="w-auto">
            <option value="">Qualquer prensa</option>
            {PRENSAS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Select>
        </div>
        )}
      </Card>

      {view === "tabela" ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[940px] text-[13px]">
              <thead>
                <tr className="border-b border-line bg-soft/40 text-left select-none">
                  {([["nome","Empresa"], ["responsavel","Responsável"], ["etapa","Etapa"], ["proximo","Próximo passo"], ["interacao","Última interação"]] as const).map(([key, label]) => (
                    <th key={key} scope="col" className="label px-4 py-2.5"
                      aria-sort={sortField === key ? (sortDir === "asc" ? "ascending" : "descending") : key === "nome" && sortField === "classe" ? "other" : undefined}>
                      <button type="button" onClick={() => toggleSort(key)} className="inline-flex items-center gap-1 hover:text-ink">
                        {label} {sortField === key ? (sortDir === "asc" ? "↑" : "↓") : <ArrowUpDown size={11} className="text-muted/60" />}
                      </button>
                      {key === "nome" && (
                        <button type="button" onClick={() => toggleSort("classe")}
                          className={cn("ml-2 normal-case hover:text-ink", sortField === "classe" ? "text-ink" : "text-muted/70")}>
                          · por classe {sortField === "classe" ? (sortDir === "asc" ? "↑" : "↓") : ""}
                        </button>
                      )}
                      {key === "nome" && <InfoTip id="classe" className="ml-1" />}
                      {key === "etapa" && <InfoTip id="parada_etapa" className="ml-1" />}
                    </th>
                  ))}
                  <th className="label px-4 py-2.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="stagger">
                {visibleRows.map(({ c, deal, next, last }) => {
                  const risk = riscos.has(c.id);
                  const daysAgo = last ? dayDiff(last, now) : null;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => router.push(`/empresas/${c.id}`)}
                      className={cn(
                        "cursor-pointer border-b border-line/70 last:border-b-0 hover:bg-soft/40 transition [content-visibility:auto] [contain-intrinsic-size:auto_68px]",
                        risk && "bg-brand-soft/20 hover:bg-brand-soft/35"
                      )}
                    >
                      <td className="min-w-[230px] px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link href={`/empresas/${c.id}`} className="text-[13.5px] font-semibold text-ink hover:text-brand" onClick={(e) => e.stopPropagation()}>
                            {c.nome}
                          </Link>
                          <ClasseBadge company={c} />
                          {risk && (
                            <InfoTip id="risco_cliente" motivos={riscos.get(c.id)} className="bg-brand-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-brand">
                              risco
                            </InfoTip>
                          )}
                          {c.status !== "ativa" && <StatusBadge c={c} />}
                          {supportIds.has(c.id) && <Badge tone="amber">em suporte</Badge>}
                          {c.importadoDe && <Badge tone="outline">{c.importadoDe}</Badge>}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-muted">
                          {placeOf(c)}
                          {c.potencial ? ` · potencial ${c.potencial.toLowerCase()}` : ""}
                          {c.colhedoras ? ` · ${c.colhedoras} colhedoras` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-2">
                          <UserAvatar userId={c.ownerId} size={24} />
                          {userName(s.users, c.ownerId)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <StagePill deal={deal} />
                        {deal?.status === "aberta" && (
                          <div className="mt-1">
                            <DaysInStage deal={deal} />
                          </div>
                        )}
                      </td>
                      <td className="max-w-[300px] min-w-[220px] px-4 py-3">
                        {c.status === "arquivada" ? (
                          <span className="text-[12px] text-muted">Arquivado{c.arquivadoEm ? ` em ${fmtDate(c.arquivadoEm)}` : ""} · {c.motivoArquivo ?? "sem motivo"}</span>
                        ) : c.status === "espera" ? (
                          <span className="text-[12px] text-warn">Em espera · {c.standby?.motivo ?? "pausada"}</span>
                        ) : next ? (
                          <>
                            <div className="truncate font-medium text-ink">{next.titulo}</div>
                            <DueLabel iso={next.dueAt} />
                          </>
                        ) : c.status === "ativa" ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              open({ kind: "newActivity", companyId: c.id });
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
                            title="Agendar próximo passo"
                          >
                            <AlertTriangle size={13} /> Sem próximo passo
                          </button>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[12.5px]">
                        {last ? (
                          daysAgo !== null && daysAgo < -15 ? (
                            <span className="rounded bg-brand-soft px-1.5 py-0.5 font-medium text-brand" title={`Sem contato há mais de 15 dias`}>
                              {fmtAgo(last, now)}
                            </span>
                          ) : daysAgo !== null && daysAgo < -8 ? (
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-900" title={`Sem contato há mais de 8 dias`}>
                              {fmtAgo(last, now)}
                            </span>
                          ) : (
                            <span className="text-muted">{fmtAgo(last, now)}</span>
                          )
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end">
                          <button
                            type="button"
                            onClick={() => open({ kind: "quick", companyId: c.id })}
                            className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-navy/20 bg-navy/5 px-2.5 text-[12px] font-medium whitespace-nowrap text-navy transition hover:border-navy hover:bg-navy hover:text-white"
                            title={`Registrar atividade com ${c.nome}`}
                          >
                            <Sparkles size={13} />
                            <span>Registrar atividade</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && <div className="px-4 py-12 text-center text-[13px] text-muted">Nenhuma conta com esses filtros.</div>}
        </Card>
      ) : (
        <div className="stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleRows.map(({ c, deal, next, last }) => (
            <Link
              key={c.id}
              href={`/empresas/${c.id}`}
              className={cn(
                "lift min-w-0 rounded-[10px] border bg-white p-4 shadow-card active:scale-[0.99]",
                riscos.has(c.id) ? "border-brand/40 bg-brand-soft/10" : "border-line"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[14px] font-semibold text-ink">{c.nome}</span>
                    <ClasseBadge company={c} />
                    {riscos.has(c.id) && (
                      <InfoTip id="risco_cliente" motivos={riscos.get(c.id)} className="bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                        risco
                      </InfoTip>
                    )}
                  </div>
                  <div className="text-[11.5px] text-muted">
                    {placeOf(c)} · {c.colhedoras ? `${c.colhedoras} colhedoras` : "frota ?"}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <UserAvatar userId={c.ownerId} />
                  <span className="text-[12px] text-ink/80 font-medium hidden sm:inline">{userName(s.users, c.ownerId)}</span>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <StagePill deal={deal} />
                {deal?.status === "aberta" && <DaysInStage deal={deal} />}
                {deal && isStagnant(deal, now) && <Badge tone="red">parada</Badge>}
                {c.status !== "ativa" && <StatusBadge c={c} />}
              </div>
              <div className="mt-3 min-h-[38px] rounded-[5px] bg-soft/40 px-2.5 py-2 text-[12px]">
                {next ? (
                  <>
                    <div className="truncate font-medium text-ink">{next.titulo}</div>
                    <DueLabel iso={next.dueAt} />
                  </>
                ) : c.status === "arquivada" ? (
                  <span className="text-muted">Arquivado · {c.motivoArquivo ?? "sem motivo"}</span>
                ) : c.status === "espera" ? (
                  <span className="text-warn">Em espera · {c.standby?.motivo ?? "pausada"}</span>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      open({ kind: "newActivity", companyId: c.id });
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
                    title="Agendar próximo passo"
                  >
                    <AlertTriangle size={12} /> Sem próximo passo
                  </button>
                )}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-line/70 pt-2.5 text-[12px] text-muted">
                <span>{last ? `Contato: ${fmtAgo(last, now)}` : "Sem contato"}</span>
                <div className="flex items-center gap-1.5" onClick={(e) => e.preventDefault()}>
                  <button
                    type="button"
                    onClick={() => open({ kind: "quick", companyId: c.id })}
                    className="inline-flex h-7 items-center gap-1.5 rounded-[5px] border border-navy/20 bg-navy/5 px-2.5 text-[11.5px] font-medium text-navy hover:border-navy hover:bg-navy hover:text-white"
                    title={`Registrar atividade com ${c.nome}`}
                  >
                    <Sparkles size={12} /> Registrar atividade
                  </button>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
      {remaining > 0 && (
        <div ref={loadMoreRef} className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-line bg-white px-4 py-2.5 text-[12.5px] text-muted shadow-card">
          <span>
            Exibindo <strong className="text-ink tabular-nums">{visibleRows.length}</strong> de <strong className="text-ink tabular-nums">{rows.length}</strong> contas
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSliceState({ key: filterKey, count: nextVisibleCount(visibleLimit, rows.length) })}
              className="rounded-[6px] border border-line bg-soft px-3 py-1.5 text-[12px] font-medium text-ink transition hover:border-navy hover:text-navy"
            >
              Carregar mais {Math.min(CARTEIRA_PAGE_SIZE, remaining)}
            </button>
            <button
              type="button"
              onClick={() => setSliceState({ key: filterKey, count: rows.length })}
              className="rounded-[6px] px-2.5 py-1.5 text-[12px] font-medium text-muted transition hover:text-ink"
            >
              Mostrar todas ({rows.length})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
