"use client";

import { useSaveConfig } from "@/lib/use-save-config";

import { FileSpreadsheet, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  Empty,
  Field,
  Input,
  PageHeader,
  Select,
  Textarea,
} from "@/components/ui/primitives";
import { proposalStandardOf, type ProposalStandardConfig } from "@/lib/config";
import { isAdmin } from "@/lib/constants";
import { useCurrentUser, useStore } from "@/lib/store";
import { useUI } from "@/lib/ui-store";
import { useAction } from "@/lib/use-action";

/** Lista de opções de texto: escolher a padrão, remover e acrescentar. */
function OptionList({
  label,
  heading,
  value,
  options,
  removeTitle,
  placeholder,
  onDefault,
  onRemove,
  onAdd,
}: {
  label: string;
  /** Com título, a lista também marca qual opção é a padrão. */
  heading?: string;
  value: string;
  options: string[];
  removeTitle: string;
  placeholder: string;
  onDefault: (value: string) => void;
  onRemove: (value: string) => void;
  /** Devolve true quando a opção entrou, para limpar o campo. */
  onAdd: (value: string) => boolean;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    if (onAdd(draft)) setDraft("");
  };
  const list = (
    <ul className="divide-y divide-line/60 rounded-[6px] border border-line bg-white">
      {options.map((opt) => (
        <li key={opt} className="flex items-center justify-between gap-2 px-3 py-2 text-[13px]">
          <span className="min-w-0 truncate text-ink">
            {opt}
            {heading && value === opt && (
              <Badge tone="green" className="ml-2">
                Padrão
              </Badge>
            )}
          </span>
          <button type="button" onClick={() => onRemove(opt)} className="rounded p-1 text-muted hover:bg-brand-soft hover:text-brand" title={removeTitle}>
            <Trash2 size={14} />
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="space-y-4 border-t border-line/70 px-4 py-4">
      <Field label={label}>
        <Select value={value} onChange={(e) => onDefault(e.target.value)}>
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </Select>
      </Field>
      {heading ? (
        <div className="space-y-1.5">
          <div className="text-[12px] font-semibold text-ink">{heading}</div>
          {list}
        </div>
      ) : (
        list
      )}
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={placeholder}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <Button size="sm" variant="outline" onClick={add}>
          <Plus size={14} /> Adicionar
        </Button>
      </div>
    </div>
  );
}

export default function ConfigPropostasPage() {
  const user = useCurrentUser();
  const s = useStore();
  const saveConfig = useSaveConfig();
  const toast = useUI((x) => x.toast);
  const saveAction = useAction();

  const [form, setForm] = useState<ProposalStandardConfig>(() => proposalStandardOf(s.config.proposalStandard));
  const [newValidity, setNewValidity] = useState("");

  if (!isAdmin(user)) {
    return (
      <Empty
        icon={<FileSpreadsheet size={20} />}
        title="Área do administrador"
        text="Somente o administrador pode criar ou alterar condições comerciais e o padrão oficial das propostas."
      />
    );
  }

  const addOption = (field: "condicoesPagamento" | "opcoesFrete" | "opcoesEntrega", rawValue: string) => {
    const val = rawValue.trim();
    if (!val) return false;
    if (form[field].some((x) => x.toLowerCase() === val.toLowerCase())) {
      toast("Opção já cadastrada", { tone: "warn" });
      return false;
    }
    setForm((cur) => ({ ...cur, [field]: [...cur[field], val] }));
    return true;
  };

  const removeOption = (
    listField: "condicoesPagamento" | "opcoesFrete" | "opcoesEntrega",
    defaultField: "condicaoPagamento" | "frete" | "prazoEntrega",
    val: string,
  ) => {
    if (form[listField].length <= 1) {
      toast("Mantenha ao menos 1 opção cadastrada", { tone: "warn" });
      return;
    }
    setForm((cur) => {
      const next = cur[listField].filter((x) => x !== val);
      const nextDefault = cur[defaultField] === val ? (next[0] ?? "") : cur[defaultField];
      return { ...cur, [listField]: next, [defaultField]: nextDefault };
    });
  };

  const addValidity = () => {
    const n = Math.round(Number(newValidity));
    if (!Number.isFinite(n) || n < 1 || n > 365) {
      toast("Informe entre 1 e 365 dias", { tone: "warn" });
      return;
    }
    if (form.validadesDias.includes(n)) {
      toast("Prazo de validade já cadastrado", { tone: "warn" });
      return;
    }
    setForm((cur) => ({
      ...cur,
      validadesDias: [...cur.validadesDias, n].sort((a, b) => a - b),
    }));
    setNewValidity("");
  };

  const removeValidity = (days: number) => {
    if (form.validadesDias.length <= 1) {
      toast("Mantenha ao menos 1 validade cadastrada", { tone: "warn" });
      return;
    }
    setForm((cur) => {
      const next = cur.validadesDias.filter((d) => d !== days);
      const nextDefault = cur.validadeDias === days ? (next[0] ?? 15) : cur.validadeDias;
      return { ...cur, validadesDias: next, validadeDias: nextDefault };
    });
  };

  const optionProps = (listField: Parameters<typeof removeOption>[0], defaultField: Parameters<typeof removeOption>[1]) => ({
    value: form[defaultField],
    options: form[listField],
    onDefault: (value: string) => setForm((cur) => ({ ...cur, [defaultField]: value })),
    onRemove: (value: string) => removeOption(listField, defaultField, value),
    onAdd: (value: string) => addOption(listField, value),
  });

  const handleSave = () => {
    void saveAction.run(async () => {
      await saveConfig("proposalStandard", form);
      toast("Condições comerciais salvas", {
        sub: "Toda a equipe já passa a usar as novas opções e padrões no gerador de propostas.",
      });
    });
  };

  const handleReset = () => {
    setForm(proposalStandardOf(null));
    toast("Padrão restaurado no formulário", { sub: "Clique em Salvar alterações para aplicar." });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Condições da Proposta Comercial"
        subtitle="Cadastre formas de pagamento, validades em dias, frete e prazos de entrega disponíveis para a equipe ao montar propostas com orçamento ERP."
        actions={
          <>
            <Button size="sm" variant="outline" onClick={handleReset} disabled={saveAction.busy}>
              <RotateCcw size={14} /> Restaurar padrão
            </Button>
            <Button size="sm" variant="primary" onClick={handleSave} disabled={saveAction.busy}>
              <Save size={14} /> {saveAction.busy ? "Salvando…" : "Salvar alterações"}
            </Button>
          </>
        }
      />

      {saveAction.error && (
        <div className="rounded-[8px] border border-brand/30 bg-brand-soft px-4 py-2.5 text-[12.5px] font-medium text-brand">
          {saveAction.error}
        </div>
      )}

      {/* Pagamento e Validade */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            kicker="Pagamento"
            title="Condições de Pagamento"
            action={<Badge tone="navy">{form.condicoesPagamento.length} opções</Badge>}
          />
          <OptionList
            label="Condição padrão nas novas propostas"
            heading="Opções disponíveis"
            removeTitle="Remover condição"
            placeholder="Ex.: 30/60/90/120 dias ou Sinal 30% + 28 DDL"
            {...optionProps("condicoesPagamento", "condicaoPagamento")}
          />
        </Card>

        <Card>
          <CardHeader
            kicker="Vigência"
            title="Validade da Proposta (dias)"
            action={<Badge tone="navy">{form.validadesDias.length} opções</Badge>}
          />
          <div className="space-y-4 border-t border-line/70 px-4 py-4">
            <Field label="Validade padrão nas novas propostas">
              <Select
                value={String(form.validadeDias)}
                onChange={(e) => setForm((cur) => ({ ...cur, validadeDias: Number(e.target.value) || 15 }))}
              >
                {form.validadesDias.map((d) => (
                  <option key={d} value={d}>
                    {d} dias
                  </option>
                ))}
              </Select>
            </Field>

            <div className="space-y-1.5">
              <div className="text-[12px] font-semibold text-ink">Prazos disponíveis</div>
              <div className="flex flex-wrap gap-2">
                {form.validadesDias.map((d) => (
                  <span
                    key={d}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-line bg-soft/45 px-2.5 py-1.5 text-[12.5px] font-medium text-ink"
                  >
                    {d} dias
                    {form.validadeDias === d && <Badge tone="green">Padrão</Badge>}
                    <button
                      type="button"
                      onClick={() => removeValidity(d)}
                      className="ml-0.5 rounded p-0.5 text-muted hover:text-brand"
                      title="Remover prazo"
                    >
                      <Trash2 size={12} />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <div className="flex gap-2">
              <Input
                type="number"
                min={1}
                max={365}
                value={newValidity}
                onChange={(e) => setNewValidity(e.target.value)}
                placeholder="Ex.: 10, 45 ou 60 dias"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addValidity();
                  }
                }}
              />
              <Button size="sm" variant="outline" onClick={addValidity}>
                <Plus size={14} /> Adicionar dias
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* Frete e Prazo de Entrega */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader kicker="Logística" title="Opções de Frete" />
          <OptionList label="Frete padrão" removeTitle="Remover opção de frete" placeholder="Nova opção de frete..." {...optionProps("opcoesFrete", "frete")} />
        </Card>

        <Card>
          <CardHeader kicker="Atendimento" title="Prazos de Entrega / Implantação" />
          <OptionList
            label="Prazo de entrega padrão"
            removeTitle="Remover prazo"
            placeholder="Novo prazo de entrega / implantação..."
            {...optionProps("opcoesEntrega", "prazoEntrega")}
          />
        </Card>
      </div>

      {/* Regras de Exibição e Texto Padrão */}
      <Card>
        <CardHeader kicker="Política Padrão" title="Formato e Observações Oficiais" />
        <div className="space-y-4 border-t border-line/70 px-4 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Checkbox
              checked={form.mostrarValores}
              onChange={(on) => setForm((cur) => ({ ...cur, mostrarValores: on }))}
              label="Destacar valor total do orçamento ERP na capa e resumo"
              sub="O valor é lido do PDF do ERP anexado pelo vendedor."
            />
            <Checkbox
              checked={form.incluirInstitucional}
              onChange={(on) => setForm((cur) => ({ ...cur, incluirInstitucional: on }))}
              label="Incluir apresentação executiva Tawper (8 páginas A4)"
              sub="Sempre antes das páginas originais do orçamento do ERP."
            />
          </div>
          <Field
            label="Observações padrão da proposta"
            hint="Incluídas automaticamente nas condições comerciais"
          >
            <Textarea
              value={form.observacoesPadrao}
              onChange={(e) => setForm((cur) => ({ ...cur, observacoesPadrao: e.target.value }))}
              placeholder="Ex.: Preços e quantidades descritos no orçamento oficial do ERP Tawper anexo."
            />
          </Field>
        </div>
      </Card>
    </div>
  );
}
