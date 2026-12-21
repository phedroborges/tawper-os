"use client";

import { parseMoneyInput } from "@/lib/money-input";
import { Save } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { UserAvatar } from "@/components/crm/crm";
import { Button, Card, CardHeader, Field, Input, PageHeader } from "@/components/ui/primitives";
import { isManager } from "@/lib/constants";
import { budgetUsers, previstoDoMes, custoDoMes, mesKey, type OrcamentoRca } from "@/lib/indicadores";
import { fetchOrcamento, saveOrcamento } from "@/lib/orcamento-client";
import { reportError, useCurrentUser, useStore } from "@/lib/store";
import { useUI } from "@/lib/ui-store";
import { money } from "@/lib/utils";

const asInput = (n?: number) => (n === undefined ? "" : n.toLocaleString("pt-BR"));
/** Orçamento dos RCAs: base geral, valor próprio de cada vendedor e o gasto real do mês. Só gestor e admin. */
export default function OrcamentoRcaPage() {
  const user = useCurrentUser();
  const toast = useUI((s) => s.toast);
  const users = useStore((s) => s.users);
  const [orc, setOrc] = useState<OrcamentoRca | null>(null);
  const sellers = useMemo(() => budgetUsers(users, orc), [users, orc]);
  const [loadError, setLoadError] = useState("");
  const [mes, setMes] = useState(() => mesKey(new Date()));
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const manager = isManager(user);

  useEffect(() => {
    if (!manager) return;
    let alive = true;
    fetchOrcamento()
      .then((o) => alive && setOrc(o))
      .catch((e: unknown) => alive && setLoadError(e instanceof Error ? e.message : "Falha ao ler o orçamento."));
    return () => {
      alive = false;
    };
  }, [manager]);

  if (!manager) return <PageHeader title="Orçamento dos RCAs" subtitle="Só gestor e administrador veem esta tela." />;

  const val = (key: string, saved?: number) => (key in draft ? draft[key] : asInput(saved));
  const set = (key: string, v: string) => setDraft((d) => ({ ...d, [key]: v }));
  const dirty = Object.keys(draft).length > 0;

  const save = async () => {
    const itens: Parameters<typeof saveOrcamento>[0] = [];
    for (const [key, raw] of Object.entries(draft)) {
      const [kind, profileId, m] = key.split("|");
      const n = parseMoneyInput(raw);
      if ((raw.trim() && n === null) || (n !== null && n > 10_000_000)) {
        toast("Confira o valor em reais", { tone: "warn", sub: "Use vírgula para centavos. Exemplo 2.500,50. Máximo de R$ 10 milhões." });
        return;
      }
      if (kind === "geral") {
        if (n === null) {
          toast("Informe o orçamento geral", { tone: "warn" });
          return;
        }
        itens.push({ orcamento: n });
      } else if (kind === "own") itens.push({ profileId, orcamento: n });
      else if (kind === "gasto") itens.push({ profileId, mes: m, gasto: n });
    }
    setSaving(true);
    try {
      setOrc(await saveOrcamento(itens));
      setDraft({});
      toast("Orçamento salvo", { tone: "ok" });
    } catch (e) {
      reportError(e, "Não foi possível salvar o orçamento");
    } finally {
      setSaving(false);
    }
  };

  const totals = orc
    ? sellers.reduce(
        (acc, s) => {
          const c = custoDoMes(orc, s.id, mes);
          acc.conta += c.valor;
          if (c.real) { acc.real += c.valor; acc.informados++; }
          acc.previsto += previstoDoMes(orc, s.id, mes);
          return acc;
        },
        { conta: 0, real: 0, previsto: 0, informados: 0 },
      )
    : null;

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Orçamento dos RCAs"
        subtitle="Quanto cada vendedor custa por mês (viagem, combustível, hospedagem, ajuda de custo). Entra no CAC e no ROI do Painel. O RCA não vê esta tela."
        actions={
          <Button variant="primary" onClick={save} disabled={!dirty || saving || !orc || orc.semTabela}>
            <Save size={15} /> {saving ? "Salvando…" : "Salvar"}
          </Button>
        }
      />
      {loadError && <div className="mb-3 rounded-[6px] bg-brand-soft px-3 py-2 text-[12.5px] font-medium text-brand">{loadError}</div>}
      {orc?.semTabela && (
        <div className="mb-3 rounded-[6px] bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
          O banco ainda não tem a tabela do orçamento. Falta aplicar a migration 0034; até lá vale a base de R$ 2.500 por RCA e nada pode ser salvo.
        </div>
      )}
      {!orc && !loadError && <div className="text-[13px] text-muted">Carregando…</div>}

      {orc && (
        <>
          <Card className="mb-5">
            <CardHeader title="Base geral" kicker="Vale para quem não tem valor próprio" />
            <div className="grid gap-3 px-4 pb-4 sm:grid-cols-[220px_minmax(0,1fr)] sm:items-end">
              <Field label="Orçamento por RCA (R$/mês)">
                <Input inputMode="decimal" value={val("geral", orc.geral)} onChange={(e) => set("geral", e.target.value)} placeholder="2.500" />
              </Field>
              <p className="text-[12px] text-muted sm:pb-2">Combinado: R$ 2.500 por vendedor por mês, em média. Quem gasta diferente ganha valor próprio abaixo.</p>
            </div>
          </Card>

          <Card className="mb-5">
            <CardHeader title="Por vendedor" kicker="Valor próprio e o gasto real do mês, do relatório de gastos" />
            <div className="flex flex-wrap items-end gap-3 border-b border-line px-4 pb-3">
              <Field label="Mês do gasto real">
                <Input type="month" value={mes} max={mesKey(new Date())} onChange={(e) => e.target.value && setMes(e.target.value)} />
              </Field>
              {totals && (
                <div className="flex flex-wrap gap-4 pb-2 text-[12.5px] text-muted">
                  <span>
                    Previsto: <b className="text-ink">{money(totals.previsto)}</b>
                  </span>
                  <span>
                    Gasto informado: <b className="text-ink">{totals.informados ? money(totals.real) : "—"} ({totals.informados}/{sellers.length})</b>
                  </span>
                  <span>
                    Custo estimado do mês: <b className="text-ink">{money(totals.conta)}</b>
                  </span>
                </div>
              )}
            </div>
            <ul className="divide-y divide-line">
              {sellers.map((s) => {
                const own = orc.porVendedor[s.id];
                const m = orc.meses.find((x) => x.profileId === s.id && x.mes === mes);
                const conta = custoDoMes(orc, s.id, mes);
                return (
                  <li key={s.id} className="grid grid-cols-2 gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_180px_180px] sm:items-end">
                    <div className="col-span-2 flex min-w-0 items-center gap-2.5 sm:col-span-1 sm:pb-2">
                      <UserAvatar userId={s.id} size={30} />
                      <div className="min-w-0">
                        <div className="truncate text-[13.5px] font-medium text-ink">{s.name}</div>
                        <div className="text-[11.5px] text-muted">
                          Conta {money(conta.valor)} {conta.real ? "(gasto real)" : "(orçado)"}
                        </div>
                      </div>
                    </div>
                    <Field label="Valor próprio">
                      <Input inputMode="decimal" value={val(`own|${s.id}`, own)} onChange={(e) => set(`own|${s.id}`, e.target.value)} placeholder={orc.geral.toLocaleString("pt-BR")} />
                    </Field>
                    <Field label="Gasto real">
                      <Input inputMode="decimal" value={val(`gasto|${s.id}|${mes}`, m?.gasto)} onChange={(e) => set(`gasto|${s.id}|${mes}`, e.target.value)} placeholder="—" />
                    </Field>
                  </li>
                );
              })}
              {!sellers.length && <li className="px-4 py-6 text-center text-[13px] text-muted">Nenhum vendedor na equipe.</li>}
            </ul>
          </Card>
          <p className="text-[12px] text-muted">Valores por mês. Campo vazio volta a valer o de cima: sem gasto real, conta o orçamento; sem valor próprio, conta a base geral.</p>
        </>
      )}
    </div>
  );
}
