"use client";

import { useSaveConfig } from "@/lib/use-save-config";

import { useMemo, useState } from "react";
import { Button, Card, Field, Input, PageHeader } from "@/components/ui/primitives";
import { MoneyInput } from "@/components/ui/money-input";
import { classeOf, classeRegra, parseCarteira, type CarteiraConfig } from "@/lib/carteira";
import { validateConfig } from "@/lib/validate-config";
import { isAdmin } from "@/lib/constants";
import { reportError, useCurrentUser, useStore } from "@/lib/store";
import { useUI } from "@/lib/ui-store";

const dias = (v: string) => Number(v.replace(/\D/g, "")) || 0;

/** Limites da classe A/B/C (potencial mensal) e prazo da conta foco. Só o administrador muda. */
export default function CarteiraConfigPage() {
  const user = useCurrentUser();
  const toast = useUI((s) => s.toast);
  const companies = useStore((s) => s.companies);
  const saved = useStore((s) => s.config.carteira);
  const saveConfig = useSaveConfig();
  const [f, setF] = useState<CarteiraConfig>(saved);
  const [saving, setSaving] = useState(false);
  const admin = isAdmin(user);
  const [invalidA, setInvalidA] = useState(false);
  const [invalidB, setInvalidB] = useState(false);
  const error = validateConfig("carteira", f);

  const dist = useMemo(() => {
    const active = companies.filter((c) => c.status === "ativa" || c.status === "espera");
    const cfg = parseCarteira(f);
    const by = { A: 0, B: 0, C: 0, sem: 0, foco: 0 };
    for (const c of active) {
      const k = classeOf(c.potencialMensal, cfg);
      if (k) by[k] += 1;
      else by.sem += 1;
      if (c.foco) by.foco += 1;
    }
    return by;
  }, [companies, f]);

  const save = async () => {
    if (error) {
      toast("Confira os limites", { tone: "warn", sub: error });
      return;
    }
    setSaving(true);
    try {
      await saveConfig("carteira", parseCarteira(f));
      toast("Classes da carteira salvas", { tone: "ok", sub: classeRegra(parseCarteira(f)) });
    } catch (e) {
      reportError(e, "Não foi possível salvar");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <PageHeader title="Carteira" subtitle="A classe de cada cliente sai do potencial mensal do cadastro. Conta foco é o cliente que o vendedor não pode deixar sem contato." />
      <Card className="mb-5 p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Classe A a partir de (R$/mês)">
            <MoneyInput disabled={!admin} onInvalidChange={setInvalidA} value={f.classeA} onValueChange={(v) => setF((x) => ({ ...x, classeA: v ?? 0 }))} />
          </Field>
          <Field label="Classe B a partir de (R$/mês)" hint="abaixo disso é C">
            <MoneyInput disabled={!admin} onInvalidChange={setInvalidB} value={f.classeB} onValueChange={(v) => setF((x) => ({ ...x, classeB: v ?? 0 }))} />
          </Field>
          <Field label="Conta foco: prazo sem contato (dias)">
            <Input inputMode="numeric" disabled={!admin} value={f.focoDias || ""} onChange={(e) => setF((x) => ({ ...x, focoDias: dias(e.target.value) }))} />
          </Field>
        </div>
        {error ? <p role="alert" className="mt-3 text-sm text-brand">{error}</p> : <p className="mt-3 text-[12.5px] text-muted">{classeRegra(f)}</p>}
        {admin ? (
          <Button className="mt-3" variant="primary" size="sm" onClick={() => void save()} disabled={saving || invalidA || invalidB || !!error}>
            {saving ? "Salvando…" : "Salvar"}
          </Button>
        ) : (
          <p className="mt-3 text-[12.5px] text-muted">Só o administrador altera estes limites.</p>
        )}
      </Card>
      <Card className="p-4">
        <div className="label mb-2">Carteira ativa com estes limites</div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {[
            ["A", dist.A],
            ["B", dist.B],
            ["C", dist.C],
            ["Sem potencial", dist.sem],
            ["Contas foco", dist.foco],
          ].map(([k, n]) => (
            <div key={k} className="rounded-[8px] border border-line px-3 py-2">
              <div className="text-[20px] font-bold text-ink">{n}</div>
              <div className="text-[12px] text-muted">{k}</div>
            </div>
          ))}
        </div>
        {dist.sem > 0 && <p className="mt-2 text-[12px] text-amber-700">Cliente sem potencial mensal fica sem classe e conta como cadastro incompleto.</p>}
      </Card>
    </div>
  );
}
