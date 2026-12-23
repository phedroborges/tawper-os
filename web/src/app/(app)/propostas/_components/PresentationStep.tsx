"use client";

import type { RefObject } from "react";
import { ArrowLeft, Check, CheckCircle2, Download, Eye, Maximize2, Printer } from "lucide-react";
import { Modal } from "@/components/ui/overlay";
import { Button, Card, Segmented, Select } from "@/components/ui/primitives";
import type { ProposalDocumentInput } from "@/lib/proposal";
import type { buildTawperPresentationDeck, PresentationDeckMode } from "@/lib/tawper-presentation";
import { cn } from "@/lib/utils";
import type { AttachedErpFile } from "./assets";

interface PresentationStepProps {
  draft: ProposalDocumentInput;
  builtDeck: ReturnType<typeof buildTawperPresentationDeck>;
  deckMode: PresentationDeckMode;
  activeSlideIndex: number;
  deckFrameRef: RefObject<HTMLIFrameElement | null>;
  attachedErp?: AttachedErpFile;
  totalPdfPages: number;
  busyPdf: boolean;
  readingErp: boolean;
  savingQuote: boolean;
  hasOpenDeal: boolean;
  alreadySent: boolean;
  onDeckModeChange: (mode: PresentationDeckMode) => void;
  onSelectSlide: (index: number) => void;
  onSendDeckCommand: (payload: Record<string, unknown>) => void;
  onPrintHtml: () => void;
  onGeneratePdf: (mode: "download" | "preview") => void;
  onSaveAndMarkSent: () => void;
  onBackToConfig: () => void;
}

export function PresentationStep({
  draft,
  builtDeck,
  deckMode,
  activeSlideIndex,
  deckFrameRef,
  attachedErp,
  totalPdfPages,
  busyPdf,
  readingErp,
  savingQuote,
  hasOpenDeal,
  alreadySent,
  onDeckModeChange,
  onSelectSlide,
  onSendDeckCommand,
  onPrintHtml,
  onGeneratePdf,
  onSaveAndMarkSent,
  onBackToConfig,
}: PresentationStepProps) {
  return (
    <div className="space-y-4">
      <Card className="overflow-hidden border-line bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 border-t-4 border-brand border-b border-b-line bg-white px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CheckCircle2 size={15} className="text-ok" />
              <span className="text-[11px] font-extrabold tracking-[0.12em] text-navy uppercase">
                Apresentação Oficial Tawper · {draft.termos.codigo} · {builtDeck.slides.length} Slides
              </span>
            </div>
            <h2 className="mt-1 text-[18px] font-bold tracking-tight text-ink">
              {draft.cliente.nomeFantasia}{" "}
              <span className="text-[13px] font-normal text-muted">
                · A/C {draft.cliente.destinatarioNome} · Consultor: {draft.vendedor.nome}
              </span>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              value={deckMode}
              onChange={onDeckModeChange}
              options={[
                { value: "executive", label: "Executiva (9 slides)" },
                { value: "complete", label: "Completa (34 slides · HTML)" },
              ]}
            />
            <Button variant="outline" size="sm" onClick={onPrintHtml}>
              <Printer size={14} /> Imprimir / HTML → PDF
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={busyPdf || readingErp}
              onClick={() => onGeneratePdf("download")}
            >
              <Download size={14} />{" "}
              {busyPdf
                ? "Gerando PDF…"
                : attachedErp
                  ? `Baixar PDF executivo + ERP (${totalPdfPages} págs.)`
                  : "Baixar PDF executivo (9 slides)"}
            </Button>
            <Button
              variant={alreadySent ? "success" : "outline"}
              size="sm"
              disabled={!hasOpenDeal || alreadySent || savingQuote || readingErp}
              onClick={onSaveAndMarkSent}
            >
              <Check size={14} />{" "}
              {savingQuote
                ? "Salvando…"
                : alreadySent
                  ? "Marcada como enviada"
                  : attachedErp
                    ? "Registrar envio manual com ERP"
                    : "Registrar envio manual"}
            </Button>
          </div>
        </div>

        {/* Atalhos rápidos dos slides da apresentação oficial */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-soft/40 px-4 py-2.5">
          {builtDeck.slides.length <= 12 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {builtDeck.slides.map((sl) => (
                <button
                  key={sl.id}
                  type="button"
                  onClick={() => onSelectSlide(sl.index)}
                  className={cn(
                    "rounded-[5px] px-2.5 py-1 text-[11.5px] font-semibold transition-colors",
                    activeSlideIndex === sl.index
                      ? "bg-brand text-white"
                      : "border border-line bg-white text-ink hover:border-navy/40",
                  )}
                >
                  {String(sl.index + 1).padStart(2, "0")} · {sl.title.split("·")[0].trim()}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-medium text-muted">Ir para slide:</span>
              <Select
                value={String(activeSlideIndex)}
                onChange={(e) => onSelectSlide(Number(e.target.value) || 0)}
                className="h-8 w-auto min-w-[260px] text-[12px]"
              >
                {builtDeck.slides.map((sl) => (
                  <option key={sl.id} value={String(sl.index)}>
                    {String(sl.index + 1).padStart(2, "0")} / {builtDeck.slides.length} — {sl.title}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onSendDeckCommand({ type: "TAWPER_DECK_FULLSCREEN" })}
            >
              <Maximize2 size={13} /> Tela cheia
            </Button>
            <Button
              variant="ghost"
              size="xs"
              disabled={busyPdf || readingErp}
              onClick={() => onGeneratePdf("preview")}
            >
              <Eye size={13} /> Ver PDF com Anexo
            </Button>
            <Button variant="ghost" size="xs" onClick={onBackToConfig}>
              <ArrowLeft size={13} /> Voltar
            </Button>
          </div>
        </div>

        {/* Palco 16:9 + barra de controles sem faixas laterais */}
        <div className="relative aspect-[16/9.6] min-h-[540px] w-full overflow-hidden bg-[#0c101a]">
          <iframe
            ref={deckFrameRef}
            srcDoc={builtDeck.html}
            title={`Apresentação Comercial Tawper · ${draft.cliente.nomeFantasia}`}
            className="h-full w-full border-0"
          />
        </div>
      </Card>
    </div>
  );
}

interface ProposalPdfPreviewModalProps {
  previewUrl: string;
  draft: ProposalDocumentInput;
  onClose: () => void;
  onDownload: () => void;
}

export function ProposalPdfPreviewModal({
  previewUrl,
  draft,
  onClose,
  onDownload,
}: ProposalPdfPreviewModalProps) {
  return (
    <Modal
      title={`PDF Consolidado · ${draft.termos.codigo} (${draft.cliente.nomeFantasia})`}
      onClose={onClose}
      size="xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Fechar
          </Button>
          <Button variant="primary" onClick={onDownload}>
            <Download size={14} /> Baixar PDF executivo
          </Button>
        </>
      }
    >
      <div className="h-[72vh] w-full overflow-hidden rounded-[6px] border border-line bg-soft">
        <iframe
          src={previewUrl}
          title={`Pré-visualização da proposta ${draft.termos.codigo}`}
          className="h-full w-full"
        />
      </div>
    </Modal>
  );
}
