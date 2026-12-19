"use client";

import { FileSpreadsheet, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Badge, Button, Card, CardHeader, Input, PageHeader, Select, Textarea } from "@/components/ui/primitives";
import { isManager } from "@/lib/constants";
import { businessDate } from "@/lib/dates";
import { refDaLinha, type LinhaVenda } from "@/lib/sales-import";
import { refreshCrm, reportError, useCurrentUser, useStore } from "@/lib/store";
import { useUI } from "@/lib/ui-store";
import { cn, money, plural } from "@/lib/utils";

const STATUS: Record<LinhaVenda["status"], { label: string; tone: "green" | "amber" | "neutral" | "red" }> = {
  ok: { label: "Pronta", tone: "green" },
  erro: { label: "Corrigir", tone: "red" },
  duplicada: { label: "Já importada", tone: "neutral" },
  exemplo: { label: "Exemplo", tone: "neutral" },
};

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    reader.readAsDataURL(file);
  });
}

const dataBR = (iso?: string) => (iso ? iso.split("-").reverse().join("/") : "—");

/** Importa a aba "Vendas" da planilha: confere cada linha, deixa corrigir empresa e vendedor e só então grava. */
export default function ImportarVendasPage() {
  const user = useCurrentUser();
  const toast = useUI((s) => s.toast);
  const companies = useStore((s) => s.companies);
  const users = useStore((s) => s.users);
  const vendas = useStore((s) => s.vendas);
  const fileRef = useRef<HTMLInputElement>(null);
  const [texto, setTexto] = useState("");
  const [linhas, setLinhas] = useState<LinhaVenda[] | null>(null);
  const [aba, setAba] = useState<string | undefined>();
  const [busy, setBusy] = useState<"" | "conferir" | "gravar">("");
  const [filtro, setFiltro] = useState<"todas" | LinhaVenda["status"]>("todas");

  const importadas = useMemo(() => vendas.filter((v) => v.origem === "importada"), [vendas]);
  const companyLabel = useMemo(() => new Map(companies.map((c) => [`${c.nome} · ${c.codigo}`, c.id])), [companies]);

  if (!isManager(user)) return <PageHeader title="Importar vendas" subtitle="Só gestor e administrador importam vendas." />;

  const conferir = async (file?: File) => {
    setBusy("conferir");
    try {
      const payload = file ? { acao: "conferir", arquivoBase64: await toBase64(file) } : { acao: "conferir", texto };
      const res = await fetch("/api/admin/vendas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = (await res.json().catch(() => ({}))) as { linhas?: LinhaVenda[]; aba?: string; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Falha ao conferir a planilha.");
      setLinhas(body.linhas ?? []);
      setAba(body.aba);
      setFiltro("todas");
      if (!body.linhas?.length) toast("Nenhuma venda encontrada", { tone: "warn", sub: "A aba Vendas está vazia abaixo do cabeçalho." });
    } catch (e) {
      reportError(e, "Não foi possível conferir");
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  /** Corrigir empresa ou vendedor de uma linha: se não sobrar problema, ela fica pronta. */
  const fix = (idx: number, patch: Partial<Pick<LinhaVenda, "companyId" | "sellerId">>) =>
    setLinhas((ls) =>
      (ls ?? []).map((l, i) => {
        if (i !== idx) return l;
        const next = { ...l, ...patch };
        if (patch.companyId) {
          const c = companies.find((x) => x.id === patch.companyId);
          if (c) next.ref = refDaLinha(c.codigo, next.data, next.valor, next.descricao);
          next.empresa = c ? `${c.nome} · ${c.codigo}` : next.empresa;
        }
        const problemas = [
          !next.companyId && "Escolha a empresa.",
          !next.sellerId && "Escolha o vendedor.",
          !next.data && "Data inválida na planilha.",
          !next.valor && "Valor inválido na planilha.",
          next.data && next.data > businessDate(new Date()) && "Data no futuro.",
        ].filter(Boolean) as string[];
        if (!problemas.length && ls?.some((r,j) => j !== i && r.ref === next.ref && (r.status === "ok" || r.status === "duplicada")))
          return { ...next, problemas:["Esta venda já consta na conferência."], status:"duplicada" };
        return { ...next, problemas, status: problemas.length ? "erro" : "ok" };
      }),
    );

  const prontas = (linhas ?? []).filter((l) => l.status === "ok");
  const count = (s: LinhaVenda["status"]) => (linhas ?? []).filter((l) => l.status === s).length;

  const gravar = async () => {
    if (!prontas.length) return;
    setBusy("gravar");
    try {
      const res = await fetch("/api/admin/vendas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "gravar", vendas: prontas.map((l) => ({ companyId: l.companyId, sellerId: l.sellerId, data: l.data, valor: l.valor, descricao: l.descricao, ref: l.ref })) }),
      });
      const body = (await res.json().catch(() => ({}))) as { gravadas?: number; jaExistiam?: number; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Falha ao gravar as vendas.");
      toast(plural(body.gravadas ?? 0, "venda importada", "vendas importadas"), { tone: "ok", sub: body.jaExistiam ? `${body.jaExistiam} já estavam no sistema.` : "Já contam em Metas e no Painel." });
      setLinhas((ls) => (ls ?? []).map((l) => (l.status === "ok" ? { ...l, status: "duplicada", problemas: ["Importada agora."] } : l)));
      await refreshCrm();
    } catch (e) {
      reportError(e, "Não foi possível gravar");
    } finally {
      setBusy("");
    }
  };

  const visiveis = (linhas ?? []).map((l, i) => ({ l, i })).filter(({ l }) => filtro === "todas" || l.status === filtro);
  const sellers = users;

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Importar vendas"
        subtitle='Aba "Vendas" da planilha de migração: uma linha por venda, com código da empresa, data, valor, o que foi vendido e vendedor. Nada é gravado antes da conferência.'
      />

      <Card className="mb-5">
        <CardHeader title="1. Enviar a planilha" kicker={importadas.length ? `${plural(importadas.length, "venda importada", "vendas importadas")} até agora · ${money(importadas.reduce((s, v) => s + v.valor, 0))}` : "Nenhuma venda importada ainda"} />
        <div className="grid gap-4 px-4 pb-4 md:grid-cols-2">
          <div className="rounded-[8px] border border-dashed border-line p-4 text-center">
            <FileSpreadsheet size={22} className="mx-auto mb-2 text-muted" />
            <p className="mb-3 text-[12.5px] text-muted">Arquivo .xlsx: o sistema lê a aba &quot;Vendas&quot;.</p>
            <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => void conferir(e.target.files?.[0])} />
            <Button variant="primary" onClick={() => fileRef.current?.click()} disabled={busy !== ""}>
              <Upload size={15} /> {busy === "conferir" ? "Conferindo…" : "Escolher planilha"}
            </Button>
          </div>
          <div>
            <Textarea rows={5} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ou copie as linhas da aba Vendas no Excel (com o cabeçalho) e cole aqui." />
            <Button className="mt-2" onClick={() => void conferir()} disabled={busy !== "" || !texto.trim()}>
              Conferir o que colei
            </Button>
          </div>
        </div>
      </Card>

      {linhas && (
        <Card>
          <CardHeader title="2. Conferir e gravar" kicker={aba ? `Aba "${aba}" · ${plural(linhas.length, "linha", "linhas")}` : plural(linhas.length, "linha", "linhas")} />
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 pb-3">
            {(["todas", "ok", "erro", "duplicada", "exemplo"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setFiltro(s)}
                className={cn("rounded-full border px-3 py-1 text-[12px]", filtro === s ? "border-navy bg-navy text-white" : "border-line bg-white text-muted hover:text-ink")}
              >
                {s === "todas" ? `Todas (${linhas.length})` : `${STATUS[s].label} (${count(s)})`}
              </button>
            ))}
            <div className="ml-auto">
              <Button variant="primary" onClick={gravar} disabled={busy !== "" || !prontas.length}>
                {busy === "gravar" ? "Gravando…" : `Gravar ${plural(prontas.length, "venda", "vendas")} · ${money(prontas.reduce((s, l) => s + (l.valor ?? 0), 0))}`}
              </Button>
            </div>
          </div>
          <ul className="divide-y divide-line">
            {visiveis.map(({ l, i }) => (
              <li key={`${l.linha}-${l.ref}`} className="grid gap-2 px-4 py-3 md:grid-cols-[70px_minmax(0,1.4fr)_110px_120px_minmax(0,1fr)] md:items-start">
                <div className="flex items-center gap-2 md:block">
                  <span className="text-[11.5px] text-muted">Linha {l.linha}</span>
                  <Badge tone={STATUS[l.status].tone} className="md:mt-1">
                    {STATUS[l.status].label}
                  </Badge>
                </div>
                <div className="min-w-0">
                  {l.companyId || l.status !== "erro" ? (
                    <div className="truncate text-[13px] font-medium text-ink">{l.empresa ?? (l.nome || l.codigo)}</div>
                  ) : (
                    <Input
                      list="importar-empresas"
                      placeholder={`Empresa: ${l.nome || l.codigo}`}
                      onChange={(e) => {
                        const id = companyLabel.get(e.target.value);
                        if (id) fix(i, { companyId: id });
                      }}
                    />
                  )}
                  <div className="truncate text-[11.5px] text-muted">{l.descricao || "sem descrição"}</div>
                </div>
                <div className="text-[12.5px] text-ink">{dataBR(l.data)}</div>
                <div className="text-[13px] font-semibold text-ink">{l.valor ? money(l.valor) : "—"}</div>
                <div className="min-w-0">
                  {l.sellerId || l.status !== "erro" ? (
                    <div className="truncate text-[12.5px] text-ink">{users.find((u) => u.id === l.sellerId)?.short ?? l.vendedorTexto}</div>
                  ) : (
                    <Select value="" onChange={(e) => e.target.value && fix(i, { sellerId: e.target.value })} aria-label="Vendedor">
                      <option value="">Vendedor: {l.vendedorTexto || "escolha"}</option>
                      {sellers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.short}
                        </option>
                      ))}
                    </Select>
                  )}
                  {l.problemas.length > 0 && <div className={cn("mt-1 text-[11.5px]", l.status === "erro" ? "text-brand" : "text-muted")}>{l.problemas.join(" ")}</div>}
                </div>
              </li>
            ))}
            {!visiveis.length && <li className="px-4 py-6 text-center text-[13px] text-muted">Nada neste filtro.</li>}
          </ul>
          <datalist id="importar-empresas">
            {companies.map((c) => (
              <option key={c.id} value={`${c.nome} · ${c.codigo}`} />
            ))}
          </datalist>
        </Card>
      )}
    </div>
  );
}
