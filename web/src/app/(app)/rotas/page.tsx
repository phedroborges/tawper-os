"use client";

import { AlertTriangle, ArrowDown, ArrowUp, CalendarDays, Car, Check, CheckCheck, Clock, ExternalLink, LocateFixed, MapPin, Navigation, Route, Search, Settings2, SlidersHorizontal, Sparkles, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useRef, useState } from "react";
import { AIBadge } from "@/components/ai/ai";
import { ClasseBadge, CompanyLink, matchesRota, RegionSelect, RotaSelect, StagePill, UserAvatar } from "@/components/crm/crm";
import { RouteMap, type DrivingRouteSummary } from "@/components/maps/RouteMap";
import { Badge, Button, Card, CardHeader, Empty, Field, Input, PageHeader, Select } from "@/components/ui/primitives";
import { isManager, placeOf } from "@/lib/constants";
import { addDays, dayDiff, fmtDateShort, fmtTime, longToday, startOfDay } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { estimateRoadKm, openGoogleMapsNavigation, openGoogleMapsRoute, optimizeRouteOrder, type LatLng, type RouteStrategy } from "@/lib/geo";
import { matchesRegionFilter, regionFilterLabel } from "@/lib/regions";
import { fallbackDriveMinutes, isBusinessDay, scheduleRoute, toBusinessDay, WORK_END, WORK_START } from "@/lib/route-schedule";
import { composeRouteDescription } from "@/lib/route-text";
import { alertsOf, daysInStage, lastInteractionAt, openDealOf, stageOf } from "@/lib/selectors";
import { useCurrentUser, useStore } from "@/lib/store";
import { useUI } from "@/lib/ui-store";
import { cn, normalize } from "@/lib/utils";
import { routeLabel } from "@/lib/sales-routes";
import { classeOf } from "@/lib/carteira";
import { geoLabel } from "@/lib/constants";

import { MAX_STOPS, stopEligibility } from "@/lib/route-eligibility";

function posOfCompany(c: Parameters<typeof stopEligibility>[0]) {
  return stopEligibility(c).pos;
}

function toDateInputValue(d: Date) {
  const x = startOfDay(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

function fromDateInputValue(value: string) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1, WORK_START, 0, 0, 0);
}

const weekday = (d: Date) => d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });

/** Planejamento de rota: a IA prioriza, o Google mede a estrada e a agenda encaixa as visitas na jornada. */
export default function RotasPage() {
  const companies = useStore((s) => s.companies);
  const contacts = useStore((s) => s.contacts);
  const deals = useStore((s) => s.deals);
  const activities = useStore((s) => s.activities);
  const interactions = useStore((s) => s.interactions);
  const quotes = useStore((s) => s.quotes);
  const suggestions = useStore((s) => s.suggestions);
  const strategies = useStore((s) => s.strategies);
  const users = useStore((s) => s.users);
  const conversations = useStore((s) => s.conversations);
  const routes = useStore((s) => s.routes);
  const salesRoutes = useStore((s) => s.salesRoutes);
  const carteiraCfg = useStore((s) => s.config.carteira);
  const planRoute = useStore((s) => s.planRoute);
  const confirmRoute = useStore((s) => s.confirmRoute);
  const deleteRoute = useStore((s) => s.deleteRoute);
  const user = useCurrentUser();
  const manager = isManager(user);
  const now = useNow();
  const toast = useUI((u) => u.toast);
  const [regiao, setRegiao] = useState("");
  const [rota, setRota] = useState("");
  /** Rota cadastrada escolhida nos atalhos do topo ("" = nenhuma). */
  const [routeId, setRouteId] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [q, setQ] = useState("");
  const [owner, setOwner] = useState("");
  const [dataVisita, setDataVisita] = useState(() => toDateInputValue(toBusinessDay(addDays(now, 2))));
  const [picked, setPicked] = useState<string[] | null>(null);
  const [computed, setDriving] = useState<{ key: string; summary: DrivingRouteSummary | null; error?: string } | null>(null);
  const pending = useRef(false);
  const intent = useRef<{ key: string; id: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [startKey, setStartKey] = useState<string>("");
  const [gpsOrigin, setGpsOrigin] = useState<LatLng | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [strategy, setStrategy] = useState<RouteStrategy>("balanced");
  const [manualOrder, setManualOrder] = useState(false);
  /** Rota salva que está desenhada no mapa. */
  const [viewing, setViewing] = useState<string | null>(null);
  const data = useMemo(
    () => ({ companies, contacts, deals, activities, interactions, quotes, suggestions, strategies, users, conversations, salesRoutes, config: { carteira: carteiraCfg } }),
    [companies, contacts, deals, activities, interactions, quotes, suggestions, strategies, users, conversations, salesRoutes, carteiraCfg],
  );

  const companyMap = useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies]);
  const posMap = useMemo(() => new Map(companies.map((c) => [c.id, posOfCompany(c)])), [companies]);

  const mine = useMemo(
    () => companies.filter((c) => (c.status === "ativa" || c.status === "espera") && (manager || c.ownerId === user.id)),
    [companies, manager, user.id],
  );

  const candidates = useMemo(() => {
    const al = alertsOf(data, { now });
    const n = q.trim() ? normalize(q.trim()) : "";
    return mine
      .filter((c) => {
        if (!matchesRegionFilter(regiao, c.uf)) return false;
        if (!matchesRota(rota, c.rotas)) return false;
        if (routeId && !c.rotaIds?.includes(routeId)) return false;
        if (owner && c.ownerId !== owner) return false;
        if (n && !normalize(`${c.nome} ${c.cidade ?? ""} ${c.uf ?? ""}`).includes(n)) return false;
        return true;
      })
      .map((c) => {
        const deal = openDealOf(data, c.id);
        const last = lastInteractionAt(data, c.id);
        const myAlerts = al.filter((a) => a.companyId === c.id);
        let score = 0;
        const motivos: string[] = [];
        const semContato = last ? -dayDiff(last, now) : 999;
        if (myAlerts.some((a) => a.tipo === "atraso")) { score += 3; motivos.push("atividade atrasada"); }
        if (c.urgencia === "Alta") { score += 3; motivos.push("urgência alta"); }
        const classe = classeOf(c.potencialMensal, carteiraCfg);
        if (classe === "A") { score += 3; motivos.push("classe A"); }
        else if (classe === "B") { score += 1; motivos.push("classe B"); }
        else if (!classe && c.potencial === "Alto") { score += 2; motivos.push("potencial alto"); }
        if (myAlerts.some((a) => a.tipo === "foco")) { score += 4; motivos.unshift("conta foco sem contato"); }
        else if (c.foco) { score += 1; motivos.push("conta foco"); }
        if (deal && ["homologacao", "posvenda", "relacionamento", "negociacao"].includes(deal.stageId)) { score += 2; motivos.push(`etapa pede visita (${stageOf(deal).nome})`); }
        if (myAlerts.some((a) => a.tipo === "estagnacao")) { score += 1; motivos.push("parada na etapa"); }
        // Quanto mais tempo sem contato, mais sobe: 1 ponto a cada 15 dias, até 4.
        if (semContato > 20) { score += Math.min(4, Math.floor(semContato / 15)); motivos.push(semContato >= 999 ? "nunca teve contato" : `${semContato} dias sem contato`); }
        return { c, deal, score, motivos, semContato };
      })
      .sort((a, b) => b.score - a.score || b.semContato - a.semContato);
  }, [data, mine, regiao, rota, routeId, owner, q, now, carteiraCfg]);

  const candidateMap = useMemo(() => new Map(candidates.map((item) => [item.c.id, item])), [candidates]);

  const myRoutes = useMemo(
    () =>
      routes
        .filter((r) => (manager || r.ownerId === user.id) && (!owner || r.ownerId === owner))
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === "planejada" ? -1 : 1;
          return a.status === "planejada" ? a.data.localeCompare(b.data) : b.data.localeCompare(a.data);
        }),
    [routes, manager, user.id, owner],
  );
  const viewed = viewing ? myRoutes.find((r) => r.id === viewing) : undefined;

  /** Rotas cadastradas que aparecem nos atalhos: as minhas (vendedor) ou as do vendedor filtrado (gestor). */
  const shortcutRoutes = useMemo(() => {
    const who = manager ? owner : user.id;
    const list = salesRoutes.filter((r) => !who || r.ownerId === who);
    const count = new Map<string, number>();
    for (const c of mine) for (const id of c.rotaIds ?? []) count.set(id, (count.get(id) ?? 0) + 1);
    return list.map((r) => ({ r, n: count.get(r.id) ?? 0 })).filter((x) => x.n > 0);
  }, [salesRoutes, manager, owner, user.id, mine]);

  const mapStops = useMemo(() => {
    const ids = new Set(candidates.map((x) => x.c.id));
    const extra = viewed ? viewed.paradas.map((p) => companyMap.get(p.companyId)).filter((c) => c && !ids.has(c.id)) : [];
    return [...candidates.map((x) => x.c), ...extra].map((c) => ({
      id: c!.id,
      nome: c!.nome,
      cidade: c!.cidade,
      uf: c!.uf,
      latitude: c!.latitude,
      longitude: c!.longitude,
      ownerId: c!.ownerId,
      geoPrecisao: c!.geoPrecisao,
      sub: [classeOf(c!.potencialMensal, carteiraCfg) ? `Classe ${classeOf(c!.potencialMensal, carteiraCfg)}` : "", c!.foco ? "conta foco" : "", c!.rotas?.length ? `Rota: ${c!.rotas.join(" + ")}` : ""].filter(Boolean).join(" · ") || undefined,
    }));
  }, [candidates, viewed, companyMap, carteiraCfg]);
  const semLocal = useMemo(() => candidates.filter((x) => !posOfCompany(x.c)).length, [candidates]);

  const posOf = useCallback((id: string) => posMap.get(id), [posMap]);

  /** Cidades de partida: qualquer cidade da carteira com cliente localizado (média dos clientes de lá). */
  const originCities = useMemo(() => {
    const acc = new Map<string, { key: string; label: string; lat: number; lng: number; n: number }>();
    for (const c of mine) {
      const pos = posOfCompany(c);
      if (!c.cidade || !pos) continue;
      const key = `${normalize(c.cidade)}|${c.uf ?? ""}`;
      const cur = acc.get(key) ?? { key, label: c.uf ? `${c.cidade}/${c.uf}` : c.cidade, lat: 0, lng: 0, n: 0 };
      cur.lat += pos.lat;
      cur.lng += pos.lng;
      cur.n += 1;
      acc.set(key, cur);
    }
    return [...acc.values()]
      .map((x) => ({ key: x.key, label: x.label, pos: { lat: x.lat / x.n, lng: x.lng / x.n } }))
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  }, [mine]);

  const startPoint = useMemo(() => {
    if (startKey === "gps" && gpsOrigin) return { label: "Sua localização atual", pos: gpsOrigin };
    const found = originCities.find((x) => x.key === startKey);
    return found ? { label: found.label, pos: found.pos } : null;
  }, [startKey, gpsOrigin, originCities]);

  const optimization = useMemo(() => {
    if (!picked?.length || manualOrder) return null;
    const stops = picked.map((id) => {
      const cand = candidateMap.get(id);
      return {
        id,
        pos: posOf(id),
        score: cand?.score ?? 0,
        urgent: cand?.c.urgencia === "Alta" || (cand?.motivos.includes("atividade atrasada") ?? false),
      };
    });
    return optimizeRouteOrder(stops, startPoint?.pos, strategy);
  }, [picked, manualOrder, candidateMap, posOf, startPoint, strategy]);

  const stopOrder = useMemo(() => (manualOrder ? picked ?? [] : optimization?.orderedIds ?? picked ?? []), [manualOrder, optimization, picked]);

  /** Sem o Google: distância em linha reta × 1,35 entre as cidades da ordem. */
  const kmFallback = useMemo(() => {
    if (!picked?.length) return 0;
    return estimateRoadKm(stopOrder.map(posOf).filter((p): p is NonNullable<typeof p> => !!p));
  }, [picked, stopOrder, posOf]);
  const routeKey = JSON.stringify(stopOrder.map(id => [id, posOf(id)]));
  const driving = computed?.key === routeKey ? computed.summary : null;
  const kmEstimado = driving?.distanceKm ?? kmFallback;
  const invalid = stopOrder.filter(id => !stopEligibility(companyMap.get(id)).valid);
  const routeName = routeId ? salesRoutes.find(r => r.id === routeId)?.nome ?? regionFilterLabel(regiao) : rota && rota !== "__sem__" ? rota : regionFilterLabel(regiao);

  /** Agenda encaixada na jornada: 8h às 18h, almoço, dia útil e folgas de estrada. */
  const agenda = useMemo(() => {
    const exact = driving && driving.legSeconds.length === stopOrder.length - 1 ? driving.legSeconds : null;
    return scheduleRoute(
      fromDateInputValue(dataVisita),
      stopOrder.map((id, i) => {
        if (i === 0) return { id, driveMinutes: 0 };
        if (exact) return { id, driveMinutes: Math.round(exact[i - 1] / 60) };
        const a = posOf(stopOrder[i - 1]);
        const b = posOf(id);
        return { id, driveMinutes: a && b ? fallbackDriveMinutes(estimateRoadKm([a, b])) : 60 };
      }),
    );
  }, [stopOrder, driving, dataVisita, posOf]);

  const routeDescricao = useMemo(
    () =>
      composeRouteDescription(
        undefined,
        stopOrder.map((id) => {
          const row = candidateMap.get(id);
          return { nome: row?.c.nome ?? "Conta", cidade: row?.c.cidade, uf: row?.c.uf, motivo: row?.motivos[0] };
        }),
        kmEstimado,
      ),
    [stopOrder, candidateMap, kmEstimado],
  );

  const resetSelection = () => {
    setDriving(null);
    setPicked(null);
    setManualOrder(false);
  };

  const changeDate = (value: string) => {
    if (!value) return;
    const chosen = fromDateInputValue(value);
    if (isBusinessDay(chosen)) return setDataVisita(value);
    const next = toBusinessDay(chosen);
    setDataVisita(toDateInputValue(next));
    toast("Sem visita em fim de semana ou feriado", { tone: "warn", sub: `A viagem foi para ${weekday(next)}.` });
  };

  const navigateStop = (companyId: string) => {
    const pos = posOf(companyId);
    if (!pos) return toast("Sem coordenadas", { tone: "warn", sub: "Cadastre CEP/GPS ou cidade da conta para navegar." });
    openGoogleMapsNavigation(pos);
  };

  const navigateFullRoute = (ids: string[]) => {
    const pts = ids.map(posOf).filter((p): p is NonNullable<typeof p> => !!p);
    if (pts.length === 0) return toast("Sem coordenadas", { tone: "warn", sub: "As contas da rota precisam de cidade ou GPS." });
    openGoogleMapsRoute(pts, startPoint?.pos);
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      toast("GPS indisponível neste navegador", { tone: "warn" });
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsOrigin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setStartKey("gps");
        setManualOrder(false);
        setGpsLoading(false);
        toast("Ponto de partida definido pela sua localização", { tone: "ok" });
      },
      () => {
        setGpsLoading(false);
        toast("Não foi possível obter sua localização", { tone: "warn", sub: "Escolha uma cidade de partida ao lado." });
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  };

  const togglePick = (id: string) => {
    setViewing(null);
    setManualOrder(false);
    const cur = picked ?? [];
    const check = stopEligibility(companyMap.get(id));
    if (!cur.includes(id) && !check.valid) return toast(check.reason, { tone: "warn" });
    if (!cur.includes(id) && cur.length >= MAX_STOPS) {
      toast(`No máximo ${MAX_STOPS} paradas por rota`, { tone: "warn", sub: "O Google traça até 25 paradas. Divida em duas rotas." });
      return;
    }
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    setPicked(next.length ? next : null);
  };

  /** Marca todos os clientes da lista que têm local no mapa (até 25). */
  const pickAll = () => {
    const ids = candidates.filter((x) => posOfCompany(x.c)).map((x) => x.c.id);
    if (!ids.length) return toast("Nenhum cliente desta lista tem local no mapa", { tone: "warn", sub: "Complete a localização no cadastro." });
    setViewing(null);
    setManualOrder(false);
    setPicked(ids.slice(0, MAX_STOPS));
    if (semLocal) toast(`${semLocal} sem localização ficaram fora da seleção`, { tone: "warn" });
    if (ids.length > MAX_STOPS) toast(`Marcados os ${MAX_STOPS} primeiros por prioridade`, { tone: "warn", sub: `A lista tem ${ids.length}: o Google traça até 25 paradas por rota.` });
  };

  const moveStop = (index: number, dir: -1 | 1) => {
    const base = [...stopOrder];
    const target = index + dir;
    if (target < 0 || target >= base.length) return;
    [base[index], base[target]] = [base[target], base[index]];
    setManualOrder(true);
    setPicked(base);
  };

  const onRouteComputed = (summary: DrivingRouteSummary | null, error?: string) => {
    if (viewing) return;
    setDriving(summary || error ? { key: routeKey, summary, error } : null);
  };

  const submit = async (task: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    try {
      await task();
    } catch (error) {
      toast("Não foi possível concluir a operação", { tone: "warn", sub: error instanceof Error ? error.message : "Confira as rotas antes de repetir." });
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  const save = (confirm: boolean) => submit(async () => {
    if (!stopOrder.length || invalid.length || !dataVisita) return;
    const key = JSON.stringify([routeKey, dataVisita, user.id, routeName, startPoint?.pos, strategy]);
    if (!intent.current || intent.current.key !== key) intent.current = { key, id: crypto.randomUUID() };
    await planRoute({
      requestId: intent.current.id,
      regiao: routeName,
      data: (agenda.stops[0]?.arrive ?? fromDateInputValue(dataVisita)).toISOString(),
      paradas: stopOrder.map((id, i) => {
        const x = candidateMap.get(id);
        return {
          companyId: id,
          objetivo: x?.motivos[0] ? `Visita: ${x.motivos[0]}` : "Visita de relacionamento",
          motivo: x?.motivos.join(" · ") || "Prioridade da região",
          horario: agenda.stops[i]?.arrive.toISOString(),
        };
      }),
      kmEstimado,
      ownerId: user.id,
      confirm,
      descricao: routeDescricao,
    });
    toast(confirm ? `Rota confirmada: ${stopOrder.length} visitas${stopOrder.length > 1 ? ` · ${kmEstimado} km` : ""}` : `Rota planejada: ${stopOrder.length} paradas${stopOrder.length > 1 ? ` · ${kmEstimado} km` : ""}`, {
      tone: "ai",
      sub: confirm ? "Visitas e tarefas de confirmação criadas para você" : "Confirme quando quiser criar as visitas",
    });
    intent.current = null;
    resetSelection();
  });

  const confirmExisting = (routeId: string, stops: number) => submit(async () => {
    await confirmRoute(routeId);
    toast(`Rota confirmada: ${stops} visitas criadas`, { tone: "ok", sub: "Cada visita ganhou uma tarefa de confirmação com o cliente" });
  });

  const removeRoute = (routeId: string) => submit(async () => {
    await deleteRoute(routeId);
    if (viewing === routeId) setViewing(null);
    toast("Rota planejada cancelada", { tone: "info" });
  });

  const orderedForMap = viewed ? viewed.paradas.map((p) => p.companyId) : stopOrder.length >= 2 ? stopOrder : null;
  const lastDay = agenda.stops.length ? agenda.stops[agenda.stops.length - 1].arrive : null;

  return (
    <div>
      <PageHeader
        kicker={`Visitas e rotas · ${longToday(now)}`}
        title="Rotas"
        subtitle={`Marque os clientes e confira a ordem sugerida e a distância. As visitas entram das ${WORK_START}h às ${WORK_END}h, com almoço, sem fim de semana.`}
        actions={
          manager ? (
            <Link href="/rotas/gerenciar">
              <Button variant="outline" size="sm">
                <Settings2 size={14} /> Gerenciar rotas
              </Button>
            </Link>
          ) : undefined
        }
      />

      {shortcutRoutes.length > 0 && (
        <div className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          <button
            type="button"
            onClick={() => {
              setRouteId("");
              resetSelection();
            }}
            className={cn("shrink-0 rounded-full border px-3 py-1.5 text-[12.5px] font-medium", !routeId ? "border-navy bg-navy text-white" : "border-line bg-white text-ink")}
          >
            {manager && !owner ? "Todas" : "Todas as minhas"}
          </button>
          {shortcutRoutes.map(({ r, n }) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setRouteId(routeId === r.id ? "" : r.id);
                resetSelection();
              }}
              className={cn("shrink-0 rounded-full border px-3 py-1.5 text-[12.5px] font-medium", routeId === r.id ? "border-navy bg-navy text-white" : "border-line bg-white text-ink")}
            >
              {manager && !owner ? routeLabel(r, users) : r.nome} <span className={routeId === r.id ? "text-white/70" : "text-muted"}>{n}</span>
            </button>
          ))}
        </div>
      )}

      <div className="mb-3 flex items-end gap-2 sm:hidden">
        <div className="relative min-w-0 flex-1">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente ou cidade" className="pl-9" />
        </div>
        <Button variant={showFilters ? "primary" : "outline"} size="sm" className="h-10" onClick={() => setShowFilters((v) => !v)}>
          <SlidersHorizontal size={14} /> Filtros
        </Button>
      </div>

      <div className={cn("mb-4 flex-wrap items-end gap-3", showFilters ? "flex" : "hidden sm:flex")}>
        <Field label="Buscar conta" className="hidden w-full sm:block sm:w-60">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou cidade..." className="pl-9" />
          </div>
        </Field>
        {manager && (
          <Field label="Filtrar carteira de" className="w-full sm:w-44">
            <Select value={owner} onChange={(e) => setOwner(e.target.value)} className="w-full">
              <option value="">Todos</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.short}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Rota (por nome)" hint="junta a mesma rota de vários vendedores" className="w-full sm:w-56">
          <RotaSelect
            value={rota}
            onChange={(v) => {
              setRota(v);
              resetSelection();
            }}
            companies={mine}
            className="w-full"
          />
        </Field>
        <Field label="Região" hint="filtra a lista e o mapa" className="w-full sm:w-56">
          <RegionSelect
            value={regiao}
            onChange={(v) => {
              setRegiao(v);
              resetSelection();
            }}
            ufs={mine.map((c) => c.uf)}
            className="w-full"
          />
        </Field>
        <Field label="Data da viagem" hint="dia da 1ª visita" className="w-full sm:w-44">
          <Input type="date" value={dataVisita} min={toDateInputValue(now)} onChange={(e) => changeDate(e.target.value)} />
        </Field>
        <Field label="Ponto de partida" hint="onde você está" className="w-full sm:w-60">
          <div className="flex gap-1.5">
            <Select
              value={startKey}
              onChange={(e) => {
                setStartKey(e.target.value);
                setManualOrder(false);
              }}
              className="min-w-0 flex-1"
            >
              <option value="">Automático (corredor)</option>
              {gpsOrigin && <option value="gps">Minha localização atual (GPS)</option>}
              {originCities.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </Select>
            <Button
              type="button"
              size="sm"
              variant={startKey === "gps" ? "primary" : "outline"}
              onClick={useMyLocation}
              disabled={gpsLoading}
              title="Usar minha localização atual (GPS)"
              className="h-10 px-2.5"
            >
              <LocateFixed size={15} className={gpsLoading ? "animate-pulse" : ""} />
            </Button>
          </div>
        </Field>
        <Field label="Inteligência da ordem" className="w-full sm:w-48">
          <Select
            value={strategy}
            onChange={(e) => {
              setStrategy(e.target.value as RouteStrategy);
              setManualOrder(false);
            }}
            className="w-full"
          >
            <option value="balanced">Caminho + Urgência</option>
            <option value="shortest">Menor km possível</option>
            <option value="urgent_first">Urgentes primeiro</option>
          </Select>
        </Field>
      </div>

      {/* A rota fica em evidência, acima do mapa. */}
      {picked && picked.length > 0 && !viewed && (
        <Card className="mb-4 border-ai/40 shadow-card">
          <CardHeader
            kicker={`${routeName} · Visitas na agenda de ${user.name}${startPoint ? ` · saindo de ${startPoint.label}` : ""}`}
            title={`${stopOrder.length} ${stopOrder.length === 1 ? "visita" : "visitas"} · começa ${weekday(agenda.stops[0]?.arrive ?? fromDateInputValue(dataVisita))}`}
            action={
              <div className="flex items-center gap-2">
                {manualOrder && (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      setManualOrder(false);
                    }}
                  >
                    <Sparkles size={12} /> Reotimizar
                  </Button>
                )}
                <AIBadge label={driving ? "Por estrada" : "Estimativa local"} />
              </div>
            }
          />
          <p className="px-4 py-2 text-xs text-muted" role="status">
            {manager && <span className="mb-1 block font-semibold text-ink">O filtro de vendedor só seleciona clientes. As visitas ficam na sua agenda.</span>}
            {computed?.key === routeKey && computed.error && <span className="mb-1 block text-amber-800">{computed.error} A agenda usa estimativas.</span>}
            {stopOrder.length} selecionados · {stopOrder.length - invalid.length} com coordenadas válidas · {invalid.length} sem local válido · {stopOrder.filter(id => stopEligibility(companyMap.get(id)).approximate).length} aproximados
          </p>
          {optimization && stopOrder.length >= 2 && (
            <div className="mx-4 mb-1 flex flex-wrap items-center gap-2 rounded-[6px] bg-ai-soft/70 px-3 py-2 text-[12.5px] text-ink">
              <Sparkles size={14} className="shrink-0 text-ai" />
              <span>
                Comece por <b>{candidateMap.get(stopOrder[0]!)?.c.nome}</b> ({optimization.firstReason})
                {optimization.savedKm >= 3 && (
                  <>
                    {" "}
                    · economia estimada de <b className="text-ok">~{optimization.savedKm} km</b> sem zigue-zague
                  </>
                )}
                .
              </span>
            </div>
          )}
          {agenda.days > 1 && lastDay && (
            <div className="mx-4 flex items-start gap-2 rounded-[6px] bg-amber-50 px-3 py-2 text-[12.5px] text-amber-950">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                Esta rota não cabe em um dia. Ela precisa de <b>{agenda.days} dias</b> e termina {weekday(lastDay)}. Tire paradas ou planeje a pernoite.
              </span>
            </div>
          )}
          <ol className="grid gap-x-6 px-4 py-3 md:grid-cols-2 xl:grid-cols-3">
            {stopOrder.map((id, i) => {
              const x = candidateMap.get(id);
              const slot = agenda.stops[i];
              if (!x || !slot) return null;
              const novoDia = i > 0 && agenda.stops[i - 1].day !== slot.day;
              return (
                <li key={id} className="flex items-start gap-2.5 py-1.5">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ai text-[11px] font-bold text-white">{i + 1}</span>
                  <div className="min-w-0 flex-1 text-[12.5px]">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-semibold text-ink">{x.c.nome}</span>
                      {x.c.urgencia === "Alta" && (
                        <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold text-brand">
                          Urgente
                        </span>
                      )}
                    </div>
                    <div className="text-muted">
                      {(agenda.days > 1 || novoDia) && <span className="font-medium text-ink">{weekday(slot.arrive)} · </span>}
                      {fmtTime(slot.arrive.toISOString())} às {fmtTime(slot.leave.toISOString())} · {x.c.cidade}/{x.c.uf}
                    </div>
                    {x.motivos[0] && <div className="truncate text-[11px] text-navy-3">{x.motivos[0]}</div>}
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={i === 0}
                      onClick={() => moveStop(i, -1)}
                      title="Subir parada"
                      className="rounded p-1 text-muted hover:bg-soft hover:text-ink disabled:opacity-25"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={i === stopOrder.length - 1}
                      onClick={() => moveStop(i, 1)}
                      title="Descer parada"
                      className="rounded p-1 text-muted hover:bg-soft hover:text-ink disabled:opacity-25"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={!posOf(id)}
                      title={posOf(id) ? "Abrir no Google Maps" : "Sem coordenadas"}
                      onClick={() => navigateStop(id)}
                      className="inline-flex items-center gap-1 rounded-[6px] px-1.5 py-1 text-[11.5px] font-medium text-navy hover:bg-soft disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Navigation size={12} /> Ir
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePick(id)}
                      title="Tirar da rota"
                      className="rounded p-1 text-muted hover:bg-brand-soft/60 hover:text-brand"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Car size={14} />
                {driving ? `${driving.distanceText} · ${driving.durationText} de estrada` : stopOrder.length > 1 && !invalid.length ? `~${kmEstimado} km (estimativa local a 60 km/h)` : "Marque 2 contas para medir a distância"}
              </span>
              <span className="inline-flex items-center gap-1.5" title="Já somados: 20% de folga na estrada, 20 min de portaria, 10 min de espera e 1 h por visita">
                <Clock size={14} /> horários com folga de estrada, portaria e espera
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={resetSelection}>
                <X size={14} /> Limpar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => navigateFullRoute(stopOrder)} title="Abre a rota completa no Google Maps">
                <ExternalLink size={14} /> Navegar
              </Button>
              <Button size="sm" variant="ghost" disabled={saving || !!invalid.length || !dataVisita} onClick={() => save(false)}>
                Só planejar
              </Button>
              <Button size="sm" variant="primary" disabled={saving || !!invalid.length || !dataVisita} onClick={() => save(true)}>
                Confirmar e criar visitas
              </Button>
            </div>
          </div>
        </Card>
      )}

      {viewed && (
        <Card className="mb-4 border-navy-3/30 shadow-card">
          <CardHeader
            kicker={`Rota ${viewed.status} · ${fmtDateShort(viewed.data)}`}
            title={viewed.paradas.length === 1 ? "1 parada · sem trecho entre clientes" : `${viewed.paradas.length} paradas · ${viewed.kmEstimado} km`}
            action={
              <Button size="xs" variant="ghost" onClick={() => setViewing(null)}>
                <X size={13} /> Fechar
              </Button>
            }
          />
          <ol className="grid gap-x-6 px-4 pb-3 md:grid-cols-2 xl:grid-cols-3">
            {viewed.paradas.map((p, i) => (
              <li key={p.companyId} className="flex items-start gap-3 py-1.5 text-[12.5px]">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-navy text-[11px] font-bold text-white">{i + 1}</span>
                <div className="min-w-0">
                  <CompanyLink company={companyMap.get(p.companyId)} className="text-[12.5px]" />
                  <div className="text-muted">{p.horario ? `${weekday(new Date(p.horario))} · ${fmtTime(p.horario)} · ` : ""}{p.objetivo}</div>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <div className="mb-5">
        <RouteMap
          stops={mapStops}
          orderedIds={orderedForMap}
          pickedIds={picked ?? undefined}
          onToggleStop={!viewed ? togglePick : undefined}
          optimizeWaypoints={false}
          onRouteComputed={onRouteComputed}
          height={360}
          users={users}
        />
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted">
          <span>{candidates.length - semLocal} no mapa</span>
          {semLocal > 0 && <span className="text-amber-700">{semLocal} sem localização: complete no cadastro do cliente</span>}
          <span>Pino tracejado = local aproximado (centro da cidade)</span>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_clamp(360px,30vw,520px)]">
        <Card className="order-2 min-w-0 xl:order-1">
          <CardHeader
            kicker={`${candidates.length} conta(s) · ${routeId ? salesRoutes.find((r) => r.id === routeId)?.nome ?? "" : regionFilterLabel(regiao)}${picked?.length ? ` · ${picked.length} selecionada(s)` : ""}`}
            title="Clientes por prioridade de visita"
            action={
              candidates.length > 0 ? (
                <Button size="xs" variant="outline" onClick={pickAll}>
                  <CheckCheck size={13} /> Selecionar todos{candidates.length > MAX_STOPS ? ` (até ${MAX_STOPS})` : ""}
                </Button>
              ) : undefined
            }
          />
          {candidates.length === 0 ? (
            <Empty icon={<MapPin size={22} />} title={regiao || q ? "Nenhuma conta com esse filtro" : "Nenhuma conta disponível"} text={regiao || q ? "Ajuste a busca ou troque a região." : "Cadastre empresas ativas ou revise a carteira."} />
          ) : (
            <ul>
              {candidates.map(({ c, deal, score, motivos }) => {
                const on = picked?.includes(c.id);
                const order = stopOrder.indexOf(c.id);
                const hasPos = Boolean(posOf(c.id));
                const approx = hasPos && c.geoPrecisao === "cidade";
                return (
                  <li key={c.id} className={cn("flex items-start gap-3 border-b border-line/70 px-4 py-3 last:border-b-0", on && "bg-ai-soft/50")}>
                    <button
                      type="button"
                      disabled={!on && !hasPos}
                      title={stopEligibility(c).reason || undefined}
                      onClick={() => togglePick(c.id)}
                      aria-label={on ? `Tirar ${c.nome} da rota` : `Incluir ${c.nome} na rota`}
                      className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-[4px] border-2", on ? "border-ai bg-ai text-white" : "border-line text-transparent")}
                    >
                      <Check size={11} strokeWidth={3} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {order >= 0 && <span className="grid size-5 place-items-center rounded-full bg-navy text-[10px] font-bold text-white">{order + 1}</span>}
                        <CompanyLink company={c} className="text-[13.5px]" />
                        <StagePill deal={deal} />
                        {deal && <span className="hidden text-[11.5px] text-muted sm:inline">{daysInStage(deal)}d na etapa</span>}
                        <ClasseBadge company={c} />
                        {!hasPos && <Badge tone="amber">sem local</Badge>}
                        {approx && (
                          <span title={geoLabel(c)}>
                            <Badge tone="outline">local aprox.</Badge>
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[12px] text-muted">
                        <MapPin size={11} className="mr-0.5 inline" />
                        {placeOf(c)}
                        {c.colhedoras ? ` · ${c.colhedoras} colhedoras` : ""}
                      </div>
                      {motivos.length > 0 && (
                        <div className="mt-0.5 truncate text-[11.5px] text-navy-3" title={motivos.join(" · ")}>
                          {motivos[0]}
                          {motivos.length > 1 ? ` · +${motivos.length - 1}` : ""}
                        </div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="label">prioridade</div>
                      <div className="text-[18px] font-bold text-ink">{score}</div>
                    </div>
                    <UserAvatar userId={c.ownerId} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="order-1 min-w-0 space-y-5 xl:order-2">
          {myRoutes.length === 0 && <Empty icon={<Route size={22} />} title="Nenhuma visita planejada" text="Marque clientes na lista ou no mapa, monte o trajeto e confirme." />}
          {myRoutes.map((route) => (
            <Card key={route.id} className={cn(route.status === "planejada" && "border-amber-300/60", viewing === route.id && "ring-2 ring-navy-3/30")}>
              <CardHeader
                kicker={`Rota ${route.status} · ${fmtDateShort(route.data)} · ${route.regiao}`}
                title={route.paradas.length === 1 ? "1 parada · sem trecho entre clientes" : `${route.paradas.length} paradas · ${route.kmEstimado} km`}
                action={route.status === "planejada" ? <Badge tone="amber">planejada</Badge> : <CalendarDays size={16} className="text-muted" />}
              />
              <ol className="px-4 pb-2">
                {route.paradas.map((p, i) => (
                  <li key={p.companyId} className="flex gap-3 py-1.5">
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-navy text-[11px] font-bold text-white">{i + 1}</span>
                    <div className="min-w-0 text-[12.5px]">
                      <CompanyLink company={companyMap.get(p.companyId)} className="text-[12.5px]" />
                      <div className="text-[11.5px] text-muted">{p.horario ? `${fmtTime(p.horario)} · ` : ""}{p.objetivo}</div>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap justify-end gap-2 border-t border-line/70 px-4 py-3">
                {route.status === "planejada" && (
                  <Button size="sm" variant="ghost" disabled={saving} onClick={() => removeRoute(route.id)} title="Excluir rota planejada">
                    <Trash2 size={14} className="text-brand" />
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    resetSelection();
                    setViewing(viewing === route.id ? null : route.id);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  <MapPin size={14} /> {viewing === route.id ? "Tirar do mapa" : "Ver no mapa"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => navigateFullRoute(route.paradas.map((p) => p.companyId))}>
                  <ExternalLink size={14} /> Navegar
                </Button>
                {route.status === "planejada" && (
                  <Button size="sm" variant="primary" disabled={saving || !route.paradas.length || route.paradas.some(p => !stopEligibility(companyMap.get(p.companyId)).valid)} onClick={() => confirmExisting(route.id, route.paradas.length)}>
                    Confirmar e criar visitas
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
