"use client";

import type { RefObject } from "react";
import { FileText, FileUp, Sparkles, Trash2 } from "lucide-react";
import { Button, Card, CardHeader, Checkbox, Field, Input, Textarea } from "@/components/ui/primitives";
import { EXECUTIVE_PAGES } from "@/lib/budget-pdf";
import type { ProposalBudgetMeta, ProposalDocumentInput } from "@/lib/proposal";
import type { AttachedErpFile } from "./assets";

interface ErpBudgetCardProps {
  draft: ProposalDocumentInput;
  attachedErp?: AttachedErpFile;
  readingErp: boolean;
  totalPdfPages: number;
  erpInputRef: RefObject<HTMLInputElement | null>;
  onUploadErpPdf: (file: File | null) => void;
  onRemoveErp: () => void;
  onPatchOrcamento: (patch: Partial<ProposalBudgetMeta>) => void;
  onPatchTermos: (patch: Partial<ProposalDocumentInput["termos"]>) => void;
}

export function ErpBudgetCard({
  draft,
  attachedErp,
  readingErp,
  totalPdfPages,
  erpInputRef,
  onUploadErpPdf,
  onRemoveErp,
  onPatchOrcamento,
  onPatchTermos,
}: ErpBudgetCardProps) {
  return (
    <Card className="border-t-4 border-brand">
      <CardHeader
        kicker="1 · Orçamento Oficial do Sistema Externo (ERP)"
        title="Anexar orçamento em PDF e alimentar o slide comercial"
        action={<FileText size={16} className="text-brand" />}
      />
      <div className="space-y-4 border-t border-line/70 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-dashed border-line bg-soft/40 p-4">
          <div className="space-y-1">
            <div className="text-[13.5px] font-bold text-ink">
              {attachedErp
                ? `${attachedErp.file.name} (${draft.orcamento.paginasAnexo} pág. originais)`
                : "Nenhum orçamento PDF do ERP anexado ainda"}
            </div>
            <p className="text-[12px] text-muted">
              A IA extrai número, valor total e resumo qualitativo para o Slide 08 da apresentação, e anexa as páginas originais do orçamento ERP ao final do PDF.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={erpInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                onUploadErpPdf(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            {attachedErp && (
              <Button variant="outline" size="sm" onClick={onRemoveErp}>
                <Trash2 size={14} /> Remover PDF
              </Button>
            )}
            <Button
              variant="dark"
              size="sm"
              disabled={readingErp}
              onClick={() => erpInputRef.current?.click()}
            >
              <FileUp size={14} />
              {readingErp
                ? "Lendo PDF com IA…"
                : attachedErp
                  ? "Substituir orçamento (PDF)"
                  : "Adicionar orçamento em PDF (ERP)"}
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Número do Orçamento (ERP)">
            <Input
              value={draft.orcamento.numeroExterno}
              placeholder="Ex.: 004512"
              onChange={(e) => onPatchOrcamento({ numeroExterno: e.target.value })}
            />
          </Field>
          <Field
            label="Valor Total do Orçamento (R$)"
            hint={draft.termos.mostrarValores ? "Exibido no Slide 08" : "Oculto na proposta"}
          >
            <Input
              type="number"
              step="0.01"
              min="0"
              value={draft.orcamento.valorTotal ?? ""}
              placeholder="Ex.: 28500.00"
              onChange={(e) => {
                const raw = Number(e.target.value);
                onPatchOrcamento({ valorTotal: Number.isFinite(raw) && raw > 0 ? raw : null });
              }}
            />
          </Field>
          <Field label="Exibição de Valores">
            <div className="flex h-10 items-center rounded-[6px] border border-line bg-white px-3">
              <Checkbox
                checked={draft.termos.mostrarValores}
                onChange={(v) => onPatchTermos({ mostrarValores: v })}
                label="Mostrar valor total no Slide 08"
              />
            </div>
          </Field>
        </div>

        <Field
          label="Resumo Executivo do Escopo (exibido no Slide 08 Comercial)"
          hint={attachedErp?.usedAi ? "Extraído pela IA" : undefined}
        >
          <Textarea
            rows={3}
            value={draft.orcamento.resumoEscopo}
            onChange={(e) => onPatchOrcamento({ resumoEscopo: e.target.value })}
          />
        </Field>

        {attachedErp && (
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-good">
            <Sparkles size={14} />
            <span>
              PDF consolidado terá{" "}
              <strong>
                {EXECUTIVE_PAGES} slides oficiais Tawper + {draft.orcamento.paginasAnexo} página(s) do orçamento ERP = {totalPdfPages} páginas
              </strong>
              .
            </span>
          </div>
        )}
      </div>
    </Card>
  );
}
