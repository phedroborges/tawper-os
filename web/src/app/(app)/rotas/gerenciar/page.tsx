"use client";

import { ArrowLeft, Check, LocateFixed, MapPin, Pencil, Plus, Route, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { UserAvatar } from "@/components/crm/crm";
import { Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, CardHeader, Empty, Field, Input, PageHeader, Select } from "@/components/ui/primitives";
import { isManager } from "@/lib/constants";
import { companiesOfRoute, routeNameKey } from "@/lib/sales-routes";
import { deleteSalesRoute, saveSalesRoute, useCurrentUser, useStore } from "@/lib/store";
import type { Company, SalesRoute } from "@/lib/types";
import { useUI } from "@/lib/ui-store";
import { cn, normalize } from "@/lib/utils";

type Summary = Awaited<ReturnType<typeof import("@/server/geo/locate-companies").locationSummary>>;

async function fetchSummary(): Promise<Summary> {
  const res = await fetch("/api/admin/localizar-clientes", { cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as Summary & { error?: string };
  if (!res.ok) throw new Error(body.error || "Falha ao ler as localizações.");
  return body;
}

/** Localização automática dos clientes: lotes no servidor até acabar, com progresso na tela. */
function LocatePanel() {
  const toast = useUI((u) => u.toast);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; place: number; city: number; none: number; skipped: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => fetchSummary().then(setSummary), []);

  useEffect(() => {
    let alive = true;
    fetchSummary()
      .then((x) => alive && setSummary(x))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, []);

  const run = async () => {
    setRunning(true);
    setError(null);
    const acc = { done: 0, place: 0, city: 0, none: 0, skipped: 0 };
    setProgress({ ...acc });
    try {
      for (let guard = 0; guard < 200; guard++) {
        const res = await fetch("/api/admin/localizar-clientes", { method: "POST" });
        const body = (await res.json().catch(() => ({}))) as { processed: number; place: number; city: number; none: number; skipped: number; remaining: number; errors: string[]; error?: string };
        if (!res.ok) throw new Error(body.error || "Falha ao localizar os clientes.");
        acc.done += body.processed;
        acc.place += body.place;
        acc.city += body.city;
        acc.none += body.none;
        acc.skipped += body.skipped;
        setProgress({ ...acc });
        if (body.errors.length) throw new Error(body.errors[0]);
        if (body.remaining === 0) break;
        if (!body.processed || guard === 199) throw new Error("Ainda há pendências. Atualize o resumo e retome a localização.");
      }
      toast("Localização concluída", { tone: "ok", sub: `${acc.place} achados pelo nome · ${acc.city} no centro da cidade · ${acc.none} sem local` });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast("A localização parou", { tone: "warn", sub: msg });
    } finally {
      setRunning(false);
      await load().catch(() => undefined);
    }
  };

  return (
    <Card className="mb-5">
      <CardHeader kicker="Mapa" title="Localização dos clientes" />
      <div className="space-y-3 px-4 pb-4">
        {summary && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              { label: "Local exato", hint: "pino, GPS ou CEP", n: summary.exata, tone: "text-ok" },
              { label: "Achado pelo nome", hint: "conferir no cadastro", n: summary.nome, tone: "text-navy" },
              { label: "Aproximado", hint: "centro da cidade", n: summary.cidade, tone: "text-amber-700" },
              { label: "Precisão desconhecida", hint: "ponto antigo a conferir", n: summary.semPrecisao, tone: "text-amber-700" },
              { label: "Sem local", hint: "sem ponto válido", n: summary.sem, tone: "text-brand" },
            ].map((x) => (
              <div key={x.label} className="rounded-[8px] border border-line px-3 py-2">
                <div className={cn("text-[20px] font-bold", x.tone)}>{x.n}</div>
                <div className="text-[12px] font-medium text-ink">{x.label}</div>
                <div className="text-[11px] text-muted">{x.hint}</div>
              </div>
            ))}
          </div>
        )}
        <p className="text-[12.5px] text-muted">
          {summary && <>
            Base sem mescladas ({summary.total}) · Planejamento e mapa da equipe ({summary.ativas} ativas e {summary.espera} em espera).
            Fora do lote e do planejamento ({summary.perdidas} perdidas e {summary.arquivadas} arquivadas). Com ponto sem precisão informada ({summary.semPrecisao}).
            <br />Sem ponto válido · {summary.pendentes} pendentes de consulta, {summary.semResultado} já consultadas sem resultado e {summary.revisar} com coordenada para revisar.
            Dessas, {summary.semCidade} sem cidade utilizável no cadastro.<br />
          </>}
          Ao iniciar, o Google recebe nome e dados de localização das pendências. O lote grava o ponto encontrado ou o centro aproximado da cidade,
          sem alterar cidade ou UF. Em caso de falha, retome pelo mesmo botão. Ajuste pontos aproximados no cadastro.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="sm" onClick={() => void run()} disabled={running || !summary?.pendentes}>
            <LocateFixed size={14} className={running ? "animate-pulse" : ""} /> {running ? "Localizando…" : "Localizar clientes no mapa"}
          </Button>
          {progress && (
            <span className="text-[12.5px] text-muted">
              {progress.done} processados · {progress.place} pelo nome · {progress.city} aproximados · {progress.none} sem local · {progress.skipped} ignorados por alteração simultânea
            </span>
          )}
        </div>
        {error && <div className="rounded-[6px] bg-brand-soft px-3 py-2 text-[12.5px] text-brand">{error}</div>}
      </div>
    </Card>
  );
}

function RouteEditor({ route, onClose }: { route: SalesRoute | null; onClose: () => void }) {
  const companies = useStore((s) => s.companies);
  const users = useStore((s) => s.users);
  const salesRoutes = useStore((s) => s.salesRoutes);
  const toast = useUI((u) => u.toast);
  const [nome, setNome] = useState(route?.nome ?? "");
  const [ownerId, setOwnerId] = useState(route?.ownerId ?? "");
  const [ids, setIds] = useState<string[]>(() => (route ? companiesOfRoute(companies, route.id).map((c) => c.id) : []));
  const [q, setQ] = useState("");
  const [uf, setUf] = useState("");
  const [carteira, setCarteira] = useState("");
  const [onlyPicked, setOnlyPicked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const active = useMemo(() => companies.filter((c) => c.status !== "arquivada"), [companies]);
  const ufs = useMemo(() => [...new Set(active.map((c) => c.uf).filter((x): x is string => Boolean(x)))].sort(), [active]);
  const picked = useMemo(() => new Set(ids), [ids]);
  const list = useMemo(() => {
    const n = normalize(q.trim());
    return active
      .filter((c) => (!onlyPicked || picked.has(c.id)) && (!uf || c.uf === uf) && (!carteira || c.ownerId === carteira))
      .filter((c) => !n || normalize(`${c.nome} ${c.razaoSocial ?? ""} ${c.cidade ?? ""} ${c.uf ?? ""} ${c.codigo}`).includes(n))
      .sort((a, b) => Number(picked.has(b.id)) - Number(picked.has(a.id)) || a.nome.localeCompare(b.nome, "pt-BR"))
      .slice(0, 300);
  }, [active, q, uf, carteira, onlyPicked, picked]);
  const sameName = useMemo(
    () => salesRoutes.find((r) => r.id !== route?.id && (r.ownerId ?? "") === ownerId && routeNameKey(r.nome) === routeNameKey(nome) && nome.trim()),
    [salesRoutes, route, ownerId, nome],
  );
  const ownerShort = (id?: string) => users.find((u) => u.id === id)?.short ?? "sem vendedor";
  const toggle = (c: Company) => setIds((cur) => (cur.includes(c.id) ? cur.filter((x) => x !== c.id) : [...cur, c.id]));

  const save = async () => {
    setError(null);
    if (nome.trim().length < 2) return setError("Dê um nome à rota.");
    if (sameName) return setError(`Já existe a rota "${sameName.nome}" para ${ownerShort(ownerId || undefined)}.`);
    setSaving(true);
    try {
      await saveSalesRoute({ id: route?.id, nome, ownerId: ownerId || null, companyIds: ids });
      toast(route ? "Rota atualizada" : "Rota criada", { tone: "ok", sub: `${nome.trim()} · ${ids.length} empresa(s) · ${ownerShort(ownerId || undefined)}` });
      onClose();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast("Não foi possível salvar a rota", { tone: "warn", sub: msg });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      onClose={onClose}
      size="lg"
      kicker={route ? "Editar rota" : "Nova rota"}
      title={nome.trim() || "Rota sem nome"}
      icon={<Route size={18} />}
      footer={
        <>
          <span className="mr-auto text-[12.5px] text-muted">{ids.length} empresa(s) na rota</span>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void save()} disabled={saving}>
            {saving ? "Salvando…" : "Salvar rota"}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome da rota" required hint="ex.: Sudoeste Goiano">
          <Input value={nome} onChange={(e) => { setNome(e.target.value); setError(null); }} placeholder="Nome da rota" autoFocus={!route} />
        </Field>
        <Field label="Vendedor responsável" hint="um vendedor pode ter várias rotas">
          <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            <option value="">Sem vendedor</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {sameName && <div className="mt-2 rounded-[6px] bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">Já existe a rota &quot;{sameName.nome}&quot; para este vendedor (acento e maiúscula não diferenciam).</div>}

      <div className="mt-4 mb-2 text-[13px] font-semibold text-ink">Empresas da rota</div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-48">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, cidade, código" className="pl-8" />
        </div>
        <Select value={uf} onChange={(e) => setUf(e.target.value)} className="w-auto" aria-label="UF">
          <option value="">Todas as UFs</option>
          {ufs.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </Select>
        <Select value={carteira} onChange={(e) => setCarteira(e.target.value)} className="w-auto" aria-label="Carteira">
          <option value="">Todas as carteiras</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              Carteira de {u.short}
            </option>
          ))}
        </Select>
        <label className="inline-flex items-center gap-1.5 text-[12.5px] text-ink">
          <input type="checkbox" checked={onlyPicked} onChange={(e) => setOnlyPicked(e.target.checked)} /> só as da rota
        </label>
      </div>
      <ul className="max-h-[46vh] overflow-y-auto rounded-[8px] border border-line">
        {list.length === 0 && <li className="px-3 py-6 text-center text-[12.5px] text-muted">Nenhuma empresa com esse filtro.</li>}
        {list.map((c) => {
          const on = picked.has(c.id);
          const otherWallet = ownerId && c.ownerId !== ownerId;
          return (
            <li key={c.id} className={cn("border-b border-line/70 last:border-b-0", on && "bg-ai-soft/40")}>
              <button type="button" onClick={() => toggle(c)} className="flex w-full items-center gap-3 px-3 py-2 text-left">
                <span className={cn("grid size-5 shrink-0 place-items-center rounded-[4px] border-2", on ? "border-ai bg-ai text-white" : "border-line text-transparent")}>
                  <Check size={11} strokeWidth={3} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-ink">{c.nome}</span>
                  <span className="block truncate text-[11.5px] text-muted">
                    {[c.cidade, c.uf].filter(Boolean).join("/") || "sem cidade"}
                    {c.rotas?.length ? ` · já em: ${c.rotas.join(", ")}` : ""}
                  </span>
                </span>
                {otherWallet ? <Badge tone="amber">carteira de {ownerShort(c.ownerId)}</Badge> : <UserAvatar userId={c.ownerId} size={22} />}
              </button>
            </li>
          );
        })}
      </ul>
      {list.length === 300 && <div className="mt-1 text-[11.5px] text-muted">Mostrando as 300 primeiras: use a busca ou os filtros.</div>}
      {error && <div className="mt-3 rounded-[6px] bg-brand-soft px-3 py-2 text-[12.5px] text-brand">{error}</div>}
    </Modal>
  );
}

export default function GerenciarRotasPage() {
  const user = useCurrentUser();
  const companies = useStore((s) => s.companies);
  const salesRoutes = useStore((s) => s.salesRoutes);
  const users = useStore((s) => s.users);
  const toast = useUI((u) => u.toast);
  const [owner, setOwner] = useState("");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<SalesRoute | "new" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const rows = useMemo(() => {
    const n = normalize(q.trim());
    return salesRoutes
      .filter((r) => !owner || (owner === "__sem__" ? !r.ownerId : r.ownerId === owner))
      .filter((r) => !n || normalize(r.nome).includes(n))
      .map((r) => {
        const list = companiesOfRoute(companies, r.id);
        const cities = [...new Set(list.map((c) => c.cidade).filter(Boolean))] as string[];
        return { r, n: list.length, cities, semLocal: list.filter((c) => c.latitude == null).length };
      })
      .sort((a, b) => a.r.nome.localeCompare(b.r.nome, "pt-BR") || (a.r.ownerId ?? "").localeCompare(b.r.ownerId ?? ""));
  }, [salesRoutes, companies, owner, q]);
  const semRota = useMemo(() => companies.filter((c) => (c.status === "ativa" || c.status === "espera") && !c.rotaIds?.length).length, [companies]);

  if (!isManager(user)) {
    return <Empty icon={<Route size={22} />} title="Só gestor ou administrador" text="As rotas são montadas pela gestão e atribuídas a cada vendedor." />;
  }

  const remove = async (id: string) => {
    try {
      await deleteSalesRoute(id);
      toast("Rota excluída", { tone: "info", sub: "As empresas continuam na carteira; só saíram desta rota." });
    } catch (e) {
      toast("Não foi possível excluir a rota", { tone: "warn", sub: e instanceof Error ? e.message : String(e) });
    } finally {
      setConfirmDelete(null);
    }
  };

  return (
    <div>
      <Link href="/rotas" className="mb-2 inline-flex items-center gap-1 text-[12.5px] text-muted hover:text-ink">
        <ArrowLeft size={13} /> Rotas
      </Link>
      <PageHeader
        title="Gerenciar rotas"
        subtitle="Crie a rota, escolha as empresas e atribua a um vendedor. Uma empresa pode estar em mais de uma rota e um vendedor pode ter várias."
        actions={
          <Button variant="primary" size="sm" onClick={() => setEditing("new")}>
            <Plus size={14} /> Nova rota
          </Button>
        }
      />

      <LocatePanel />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-56">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar rota" className="pl-8" />
        </div>
        <Select value={owner} onChange={(e) => setOwner(e.target.value)} className="w-auto" aria-label="Vendedor">
          <option value="">Todos os vendedores</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.short}
            </option>
          ))}
          <option value="__sem__">Sem vendedor</option>
        </Select>
        <span className="text-[12.5px] text-muted">
          {rows.length} rota(s) · {semRota} cliente(s) sem rota entre ativos e em espera
        </span>
      </div>

      {rows.length === 0 ? (
        <Empty icon={<Route size={22} />} title="Nenhuma rota" text="Crie a primeira rota e escolha as empresas dela." />
      ) : (
        <Card>
          <ul>
            {rows.map(({ r, n, cities, semLocal }) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 border-b border-line/70 px-4 py-3 last:border-b-0">
                {r.ownerId ? <UserAvatar userId={r.ownerId} size={30} /> : <span className="grid size-[30px] place-items-center rounded-full bg-soft text-muted">?</span>}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-semibold text-ink">{r.nome}</span>
                    <span className="text-[12px] text-muted">{users.find((u) => u.id === r.ownerId)?.name ?? "sem vendedor"}</span>
                  </div>
                  <div className="truncate text-[12px] text-muted">
                    <MapPin size={11} className="mr-0.5 inline" />
                    {n} empresa(s){cities.length ? ` · ${cities.slice(0, 4).join(", ")}${cities.length > 4 ? ` e mais ${cities.length - 4}` : ""}` : ""}
                    {semLocal ? ` · ${semLocal} sem local` : ""}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => setEditing(r)}>
                    <Pencil size={13} /> Editar
                  </Button>
                  {confirmDelete === r.id ? (
                    <>
                      <Button size="sm" variant="primary" onClick={() => void remove(r.id)}>
                        Excluir mesmo
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>
                        Não
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(r.id)} title="Excluir rota">
                      <Trash2 size={14} className="text-brand" />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {editing && <RouteEditor route={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
