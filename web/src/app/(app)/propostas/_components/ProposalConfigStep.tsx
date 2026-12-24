"use client";

import type { RefObject } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Lock,
  Save,
  ShieldCheck,
  UserRound,
  Wrench,
} from "lucide-react";
import { Button, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import type { ProposalStandardConfig } from "@/lib/config";
import type { ProposalBudgetMeta, ProposalDocumentInput } from "@/lib/proposal";
import type { Contact, User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { buildTextOptionsList, type AttachedErpFile } from "./assets";
import { ErpBudgetCard } from "./ErpBudgetCard";

const renderTextOptions = (options: string[], current: string) =>
  buildTextOptionsList(options, current).map((opt) => (
    <option key={opt} value={opt}>
      {opt}
    </option>
  ));

interface ProposalConfigStepProps {
  draft: ProposalDocumentInput;
  standard: ProposalStandardConfig;
  contacts: Contact[];
  sellers: User[];
  activeContactId: string;
  activeSellerId: string;
  attachedErp?: AttachedErpFile;
  readingErp: boolean;
  totalPdfPages: number;
  erpInputRef: RefObject<HTMLInputElement | null>;
  isAdmin: boolean;
  adminUnlocked: boolean;
  canEditStandard: boolean;
  savingStandard: boolean;
  onBackToClients: () => void;
  onGoToPresentation: () => void;
  onToggleAdminUnlock: (unlocked: boolean) => void;
  onSaveOfficialStandard: () => void;
  onSelectContact: (contactId: string) => void;
  onSelectSeller: (sellerId: string) => void;
  onUploadErpPdf: (file: File | null) => void;
  onRemoveErp: () => void;
  onPatchDraft: (updater: (cur: ProposalDocumentInput) => ProposalDocumentInput) => void;
  onPatchOrcamento: (patch: Partial<ProposalBudgetMeta>) => void;
  onPatchTermos: (patch: Partial<ProposalDocumentInput["termos"]>) => void;
}

export function ProposalConfigStep({
  draft,
  standard,
  contacts,
  sellers,
  activeContactId,
  activeSellerId,
  attachedErp,
  readingErp,
  totalPdfPages,
  erpInputRef,
  isAdmin,
  adminUnlocked,
  canEditStandard,
  savingStandard,
  onBackToClients,
  onGoToPresentation,
  onToggleAdminUnlock,
  onSaveOfficialStandard,
  onSelectContact,
  onSelectSeller,
  onUploadErpPdf,
  onRemoveErp,
  onPatchDraft,
  onPatchOrcamento,
  onPatchTermos,
}: ProposalConfigStepProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line bg-white px-5 py-3.5 shadow-2xs">
        <div className="flex items-center gap-3">
          <Button size="xs" variant="outline" onClick={onBackToClients}>
            <ArrowLeft size={13} /> Trocar cliente
          </Button>
          <div>
            <div className="text-[11px] font-extrabold tracking-[0.1em] text-brand uppercase">
              Cliente selecionado
            </div>
            <div className="text-[15px] font-bold text-ink">
              {draft.cliente.nomeFantasia}{" "}
              <span className="font-normal text-muted">({draft.cliente.cidadeUf})</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && !adminUnlocked && (
            <Button variant="outline" size="sm" onClick={() => onToggleAdminUnlock(true)}>
              <ShieldCheck size={14} /> Editar Padrão (Admin)
            </Button>
          )}
          {isAdmin && adminUnlocked && (
            <>
              <Button variant="outline" size="sm" onClick={() => onToggleAdminUnlock(false)}>
                <Lock size={14} /> Bloquear modelo
              </Button>
              <Button
                variant="dark"
                size="sm"
                disabled={savingStandard}
                onClick={onSaveOfficialStandard}
              >
                <Save size={14} /> {savingStandard ? "Salvando…" : "Salvar Padrão Oficial"}
              </Button>
            </>
          )}
          <Button variant="primary" size="sm" onClick={onGoToPresentation}>
            Ver Apresentação Pronta (9 Slides) <ArrowRight size={14} />
          </Button>
        </div>
      </div>

      {/* Bloco 1: Upload Orçamento ERP + Leitura IA */}
      <ErpBudgetCard
        draft={draft}
        attachedErp={attachedErp}
        readingErp={readingErp}
        totalPdfPages={totalPdfPages}
        erpInputRef={erpInputRef}
        onUploadErpPdf={onUploadErpPdf}
        onRemoveErp={onRemoveErp}
        onPatchOrcamento={onPatchOrcamento}
        onPatchTermos={onPatchTermos}
      />

      {/* Bloco 2: Destinatário e Consultor */}
      <Card>
        <CardHeader
          kicker="2 · Destinatário & Consultor Comercial"
          title="Dados que vão na Capa (Slide 01), Diagnóstico (Slide 02) e Contato (Slide 09)"
          action={<Building2 size={16} className="text-navy-3" />}
        />
        <div className="space-y-4 border-t border-line/70 px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Contato Destinatário (A/C)">
              <Select value={activeContactId} onChange={(e) => onSelectContact(e.target.value)}>
                {contacts.length === 0 && <option value="">Equipe Técnica & Compras</option>}
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome} {c.cargo ? `— ${c.cargo}` : ""}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Consultor Responsável">
              <Select value={activeSellerId} onChange={(e) => onSelectSeller(e.target.value)}>
                {sellers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role})
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="WhatsApp Comercial do Consultor">
              <div
                className={cn(
                  "flex h-10 items-center justify-between rounded-[6px] border px-3 text-[13px]",
                  draft.vendedor.telefone
                    ? "border-line bg-soft/40 font-semibold text-ink"
                    : "border-warn/40 bg-warn-soft/50 text-warn",
                )}
              >
                <span>{draft.vendedor.telefone || "Não cadastrado no perfil"}</span>
                {!draft.vendedor.telefone && <AlertTriangle size={14} />}
              </div>
            </Field>
          </div>

          {canEditStandard && (
            <div className="grid gap-3 rounded-[8px] border border-warn/30 bg-warn-soft/20 p-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Nome Fantasia na Capa">
                <Input
                  value={draft.cliente.nomeFantasia}
                  onChange={(e) =>
                    onPatchDraft((cur) => ({
                      ...cur,
                      cliente: { ...cur.cliente, nomeFantasia: e.target.value },
                    }))
                  }
                />
              </Field>
              <Field label="CNPJ">
                <Input
                  value={draft.cliente.cnpj}
                  onChange={(e) =>
                    onPatchDraft((cur) => ({
                      ...cur,
                      cliente: { ...cur.cliente, cnpj: e.target.value },
                    }))
                  }
                />
              </Field>
              <Field label="WhatsApp do Consultor (Override)">
                <Input
                  value={draft.vendedor.telefone}
                  onChange={(e) =>
                    onPatchDraft((cur) => ({
                      ...cur,
                      vendedor: { ...cur.vendedor, telefone: e.target.value },
                    }))
                  }
                />
              </Field>
              <Field label="E-mail do Consultor">
                <Input
                  value={draft.vendedor.email}
                  onChange={(e) =>
                    onPatchDraft((cur) => ({
                      ...cur,
                      vendedor: { ...cur.vendedor, email: e.target.value },
                    }))
                  }
                />
              </Field>
            </div>
          )}
        </div>
      </Card>

      {/* Bloco 3: Frota & Condições Comerciais */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            kicker="3 · Diagnóstico de Frota (Slide 02)"
            title="Dados técnicos puxados do cliente"
            action={<Wrench size={16} className="text-navy-3" />}
          />
          <div className="space-y-3 border-t border-line/70 px-5 py-4">
            <div className="grid grid-cols-2 gap-3 text-[12.5px]">
              <div className="rounded-[6px] border border-line/80 bg-soft/40 p-2.5">
                <div className="text-[10.5px] font-bold text-muted uppercase">Colhedoras / Máquinas</div>
                <div className="font-bold text-ink">{draft.frota.numColhedoras > 0 ? `${draft.frota.numColhedoras} unidade(s)` : "Não informado"}</div>
              </div>
              <div className="rounded-[6px] border border-line/80 bg-soft/40 p-2.5">
                <div className="text-[10.5px] font-bold text-muted uppercase">Modelos / Frota</div>
                <div className="truncate font-bold text-ink">{draft.frota.marcaFrota}</div>
              </div>
              <div className="rounded-[6px] border border-line/80 bg-soft/40 p-2.5">
                <div className="text-[10.5px] font-bold text-muted uppercase">Prensa Atual</div>
                <div className="truncate font-bold text-ink">{draft.frota.prensa}</div>
              </div>
              <div className="rounded-[6px] border border-line/80 bg-soft/40 p-2.5">
                <div className="text-[10.5px] font-bold text-muted uppercase">Fornecedor / Base</div>
                <div className="truncate font-bold text-ink">{draft.frota.fornecedorAtual}</div>
              </div>
            </div>
            {canEditStandard && (
              <Field label="Objetivo técnico / diretrizes da implantação">
                <Textarea
                  rows={2}
                  value={draft.frota.gargaloPrincipal}
                  onChange={(e) =>
                    onPatchDraft((cur) => ({
                      ...cur,
                      frota: { ...cur.frota, gargaloPrincipal: e.target.value },
                    }))
                  }
                />
              </Field>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            kicker="4 · Condições Comerciais (Slide 08)"
            title="Condições editáveis nas Configurações"
            action={
              isAdmin ? (
                <Link href="/configuracoes/propostas" className="text-[11.5px] font-semibold text-brand hover:underline">
                  Adicionar / editar opções →
                </Link>
              ) : (
                <UserRound size={16} className="text-navy-3" />
              )
            }
          />
          <div className="space-y-3 border-t border-line/70 px-5 py-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Condição de Pagamento">
                <Select
                  value={draft.termos.condicaoPagamento}
                  onChange={(e) => onPatchTermos({ condicaoPagamento: e.target.value })}
                >
                  {renderTextOptions(standard.condicoesPagamento, draft.termos.condicaoPagamento)}
                </Select>
              </Field>

              <Field label="Validade (dias)">
                <Select
                  value={String(draft.termos.validadeDias)}
                  onChange={(e) => onPatchTermos({ validadeDias: Number(e.target.value) || 15 })}
                >
                  {!standard.validadesDias.includes(draft.termos.validadeDias) && (
                    <option value={String(draft.termos.validadeDias)}>{draft.termos.validadeDias} dias</option>
                  )}
                  {standard.validadesDias.map((d) => (
                    <option key={d} value={String(d)}>
                      {d} dias
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Frete & Logística">
                <Select value={draft.termos.frete} onChange={(e) => onPatchTermos({ frete: e.target.value })}>
                  {renderTextOptions(standard.opcoesFrete, draft.termos.frete)}
                </Select>
              </Field>

              <Field label="Prazo de Entrega">
                <Select
                  value={draft.termos.prazoEntrega}
                  onChange={(e) => onPatchTermos({ prazoEntrega: e.target.value })}
                >
                  {renderTextOptions(standard.opcoesEntrega, draft.termos.prazoEntrega)}
                </Select>
              </Field>
            </div>
          </div>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <Button variant="outline" onClick={onBackToClients}>
          <ArrowLeft size={14} /> Voltar aos clientes
        </Button>
        <Button variant="primary" size="lg" onClick={onGoToPresentation}>
          Avançar para Apresentação Oficial Pronta (9 Slides) <ArrowRight size={15} />
        </Button>
      </div>
    </div>
  );
}
