"use client";

import { History, Search } from "lucide-react";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { businessDate } from "@/lib/dates";
import { UserAvatar, userName } from "@/components/crm/crm";
import { Badge, Button, Card, Empty, Input, PageHeader, Select } from "@/components/ui/primitives";
import { isManager } from "@/lib/constants";
import { fmtDateTime } from "@/lib/dates";
import { useCurrentUser, useStore } from "@/lib/store";
import type { AuditEntry } from "@/lib/types";
import { normalize } from "@/lib/utils";

const ORIGEM_LABEL: Record<AuditEntry["origem"], string> = { usuario: "Usuário", ia: "IA", automacao: "Automação", integracao: "Integração" };

type Page = {
  rows: AuditEntry[];
  next: string | null;
  counts: Record<string, number>;
  entities: string[];
  total: number;
};

export default function AuditoriaPage() {
  return <Suspense fallback={<p>Carregando histórico…</p>}><AuditResults /></Suspense>;
}

function AuditResults() {
  const s = useStore();
  const user = useCurrentUser();
  const params = useSearchParams();
  const origem = params.get("origem") ?? "", autor = params.get("autor") ?? "";
  const entidade = params.get("entidade") ?? "", q = params.get("q") ?? "";
  const empresa = params.get("empresa") ?? "", de = params.get("de") ?? "", ate = params.get("ate") ?? "";
  const cursor = params.get("cursor") ?? "";
  const allowed = isManager(user);
  const useRemote = process.env.NEXT_PUBLIC_TAWPER_USE_SUPABASE === "true";
  const invalid = Boolean(de && ate && de > ate);
  const key = params.toString();
  const requestId = user.id + ":" + key;
  const [remote, setRemote] = useState<{ id: string; data?: Page; error?: string }>();
  const [attempt, retry] = useState(0);
  function change(name: string, value: string) {
    const updated = new URLSearchParams(window.location.search);
    updated.delete("cursor");
    if (value) updated.set(name, value);
    else updated.delete(name);
    const url = window.location.pathname + "?" + updated.toString();
    if (name === "cursor" && value) window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }
  useEffect(() => {
    if (!allowed || !useRemote || invalid) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch("/api/auditoria?" + key, { signal: controller.signal, cache: "no-store" });
        if (!res.ok) throw new Error();
        const data: Page = await res.json();
        if (!controller.signal.aborted) setRemote({ id: requestId, data });
      } catch {
        if (!controller.signal.aborted) setRemote({ id: requestId, error: "Não foi possível carregar o histórico. Confira os filtros ou tente novamente." });
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [allowed, useRemote, invalid, key, requestId, attempt]);
  const local = useMemo(() => {
    if (useRemote || !allowed || invalid) return;
    const n = normalize(q);
    const all = s.audit.filter(a => {
      const c = s.companies.find(c => c.id === a.companyId);
      const day = businessDate(a.at);
      return (!origem || a.origem === origem) && (!autor || a.autorId === autor) &&
        (!empresa || a.companyId === empresa) && (!entidade || a.entidade === entidade) &&
        (!de || day >= de) && (!ate || day <= ate) &&
        (!n || normalize([c?.nome,c?.codigo,a.campo,a.para,a.de].join(" ")).includes(n));
    }).sort((a,b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
    const offset = Math.max(0, Number(cursor) || 0);
    return {
      rows: all.slice(offset, offset + 50), total: all.length,
      entities: Array.from(new Set(all.map(a => a.entidade))).sort(),
      counts: Object.fromEntries(Object.keys(ORIGEM_LABEL).map(k => [k, all.filter(a => a.origem === k).length])),
      next: offset + 50 < all.length ? String(offset + 50) : null,
    };
  }, [useRemote, allowed, invalid, s.audit, s.companies, origem, autor, empresa, entidade, de, ate, q, cursor]);

  if (!allowed) return <Empty icon={<History size={20} />} title="Área restrita" text="A auditoria completa está disponível para gestores e administradores." />;
  const current = useRemote && remote?.id === requestId ? remote : undefined;
  const page = invalid ? undefined : current?.data ?? local;
  const rows = page?.rows ?? [];
  const entidades = Array.from(new Set([...(page?.entities ?? []), entidade].filter(Boolean)));
  const counts = (o: AuditEntry["origem"]) => page ? page.counts[o] ?? 0 : "—";
  const companyOptions = s.companies.slice().sort((a,b) => a.nome.localeCompare(b.nome, "pt-BR"));

  return (
    <div>
      <PageHeader
        kicker="Histórico imutável · RN-10"
        title="Auditoria"
        subtitle="Quem alterou, o quê, quando, de onde veio a mudança (usuário, IA, automação ou integração), valor anterior e valor novo."
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {(["usuario", "ia", "automacao", "integracao"] as const).map((o) => (
          <button key={o} type="button" onClick={() => change("origem", origem === o ? "" : o)} className={`rounded-[6px] border bg-white p-3 text-left shadow-card ${origem === o ? "border-navy" : "border-line"}`}>
            <div className="label">{ORIGEM_LABEL[o]}</div>
            <div className="mt-1 text-[24px] font-bold text-ink">{counts(o)}</div>
          </button>
        ))}
      </div>
      <Card className="mb-4 p-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <Input maxLength={150} aria-label="Pesquisar na auditoria" value={q} onChange={(e) => change("q", e.target.value)} placeholder="Buscar por empresa, campo ou valor" className="pl-9" />
          </div>
          <Select aria-label="Empresa" value={empresa} onChange={e => change("empresa", e.target.value)} className="max-w-xs">
            <option value="">Todas as empresas</option>
            {companyOptions.map(c => <option key={c.id} value={c.id}>{c.codigo} · {c.nome}</option>)}
          </Select>
          <Select aria-label="Entidade" value={entidade} onChange={(e) => change("entidade", e.target.value)} className="w-auto">
            <option value="">Todas as entidades</option>
            {entidades.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </Select>
          <Select aria-label="Autor" value={autor} onChange={(e) => change("autor", e.target.value)} className="w-auto">
            <option value="">Todos os autores</option>
            <option value="ia">Tawper IA</option>
            <option value="sistema">Sistema</option>
            {s.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.short}
              </option>
            ))}
          </Select>
          <Select aria-label="Origem" value={origem} onChange={(e) => change("origem", e.target.value)} className="w-auto">
            <option value="">Todas as origens</option>
            {Object.entries(ORIGEM_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <label>De<Input type="date" value={de} onChange={e => change("de", e.target.value)} /></label>
          <label>Até<Input type="date" value={ate} onChange={e => change("ate", e.target.value)} /></label>
          <Button variant="ghost" onClick={() => window.history.replaceState(null, "", window.location.pathname)}>Limpar filtros</Button>
        </div>
        <div role="status" className="mt-3 text-sm text-muted">
          {invalid ? "Revise as datas. O início deve ser anterior ou igual ao fim." :
            current?.error ? <>{current.error} <Button onClick={() => { setRemote(undefined); retry(n => n+1); }}>Tentar novamente</Button></> :
            page ? rows.length + " nesta página · " + page.total + " encontrados" + (useRemote ? "" : " · demonstração local") : "Consultando histórico…"}
        </div>
      </Card>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-[12.5px]">
            <thead>
              <tr className="border-b border-line bg-soft/40 text-left">
                {["Quando", "Autor", "Origem", "Empresa", "Entidade · campo", "Antes", "Depois"].map((h) => (
                  <th key={h} className="label px-4 py-2.5">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const c = s.companies.find((x) => x.id === a.companyId);
                return (
                  <tr key={a.id} className="border-b border-line/70 last:border-b-0 hover:bg-soft/40">
                    <td className="px-4 py-2.5 whitespace-nowrap text-muted tabular-nums">{fmtDateTime(a.at)}</td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex items-center gap-2 whitespace-nowrap">
                        <UserAvatar userId={a.autorId} size={22} />
                        {userName(s.users, a.autorId)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={a.origem === "ia" ? "ai" : a.origem === "automacao" ? "navy" : "outline"}>{ORIGEM_LABEL[a.origem]}</Badge>
                    </td>
                    <td className="min-w-[180px] px-4 py-2.5">
                      {c ? (
                        <Link href={`/empresas/${c.id}?tab=auditoria`} className="font-semibold text-ink hover:text-brand">
                          {c.nome}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="text-muted">{a.entidade} ·</span> <span className="font-medium">{a.campo}</span>
                    </td>
                    <td className="max-w-[220px] px-4 py-2.5 text-muted">
                      <span className="line-clamp-2 line-through decoration-muted/40">{a.de ?? "—"}</span>
                    </td>
                    <td className="max-w-[260px] px-4 py-2.5 font-medium text-ink">
                      <span className="line-clamp-2">{a.para ?? "—"}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {page && rows.length === 0 && <div className="px-4 py-10 text-center text-[13px] text-muted">Nenhum registro com esses filtros.</div>}
      </Card>
      <div className="mt-4 flex gap-3">
        {cursor && <Button onClick={() => change("cursor", "")}>Primeira página</Button>}
        {page?.next && <Button onClick={() => change("cursor", page.next!)}>Próxima página</Button>}
      </div>
    </div>
  );
}
