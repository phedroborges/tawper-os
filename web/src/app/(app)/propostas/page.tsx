"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Lock, Settings, Unlock } from "lucide-react";
import { CadastroResumo } from "@/components/crm/CadastroResumo";
import { Badge, Button, Card, PageHeader } from "@/components/ui/primitives";
import { EXECUTIVE_PAGES } from "@/lib/budget-pdf";
import { proposalStandardOf, type ProposalStandardConfig } from "@/lib/config";
import { isAdmin as checkIsAdmin, papelRotulo } from "@/lib/constants";
import {
  buildInitialProposalInput,
  buildProposalPdfBytes,
  defaultSellerEmail,
  proposalPhone,
  type ProposalBudgetMeta,
  type ProposalDocumentInput,
} from "@/lib/proposal";
import { cadastroOfCompany, companiesWithPhone, openDealOf, visibleCompanies } from "@/lib/selectors";
import { useCurrentUser, useStore } from "@/lib/store";
import { buildTawperPresentationDeck, type PresentationDeckMode } from "@/lib/tawper-presentation";
import type { Quote } from "@/lib/types";
import { useUI } from "@/lib/ui-store";
import { useSaveConfig } from "@/lib/use-save-config";
import { normalize } from "@/lib/utils";
import {
  buildProposalPdfFileName,
  loadProposalPdfAssets,
  type AttachedErpFile,
  type ParsedErpResponse,
  type PdfAssetBundle,
  type WizardStep,
} from "./_components/assets";
import { ClientSelectStep, type ClientSelectItem } from "./_components/ClientSelectStep";
import { PresentationStep, ProposalPdfPreviewModal } from "./_components/PresentationStep";
import { ProposalConfigStep } from "./_components/ProposalConfigStep";
import { ProposalStepper } from "./_components/ProposalStepper";

function PropostasInner() {
  const s = useStore();
  const saveConfig = useSaveConfig();
  const user = useCurrentUser();
  const { toast, open: openFlow } = useUI();
  const params = useSearchParams();
  const initialCompanyId = params.get("empresa");

  const isAdmin = checkIsAdmin(user);
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const canEditStandard = isAdmin && adminUnlocked;
  const [savingStandard, setSavingStandard] = useState(false);

  const [step, setStep] = useState<WizardStep>(() => (initialCompanyId ? 2 : 1));
  const [q, setQ] = useState("");
  const [onlyEligible, setOnlyEligible] = useState(false);
  const phones = useMemo(() => companiesWithPhone(s), [s]);
  const [onlyWithDeal, setOnlyWithDeal] = useState(false);
  const [companyId, setCompanyId] = useState<string | null>(initialCompanyId ?? null);

  const clientItems = useMemo<ClientSelectItem[]>(() => {
    const n = normalize(q);
    return visibleCompanies(s, user)
      .filter((c) => c.status === "ativa" || c.status === "espera")
      .map((c) => ({
        company: c,
        eligibility: cadastroOfCompany(s, c, phones),
        deal: openDealOf(s, c.id),
      }))
      .filter((item) => !onlyEligible || item.eligibility.complete)
      .filter((item) => !onlyWithDeal || Boolean(item.deal))
      .filter(
        ({ company: c }) =>
          !n ||
          normalize(`${c.nome} ${c.razaoSocial ?? ""} ${c.cnpj ?? ""} ${c.cidade ?? ""} ${c.codigo}`).includes(n),
      )
      .sort((a, b) => a.company.nome.localeCompare(b.company.nome, "pt-BR"));
  }, [s, user, q, onlyWithDeal, onlyEligible, phones]);

  const company = useMemo(
    () =>
      companyId
        ? visibleCompanies(s, user).find((c) => c.id === companyId && (c.status === "ativa" || c.status === "espera"))
        : undefined,
    [s, user, companyId],
  );

  const deal = company ? openDealOf(s, company.id) : undefined;
  /** Proposta só sai para cliente com o cadastro mínimo completo (os 8 itens). */
  const cad = company ? cadastroOfCompany(s, company) : null;
  const cadOk = Boolean(cad?.complete);

  const contacts = useMemo(() => {
    if (!company) return [];
    return s.contacts
      .filter((c) => c.companyId === company.id && c.ativo)
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [s.contacts, company]);

  const sellers = useMemo(
    () =>
      s.users.filter(
        (u) =>
          u.role === "vendedor" ||
          u.role === "representante" ||
          u.role === "gestor" ||
          u.role === "admin" ||
          u.id === company?.ownerId,
      ),
    [s.users, company?.ownerId],
  );

  const [draftOverridesByCompany, setDraftOverridesByCompany] = useState<Record<string, ProposalDocumentInput>>({});
  const [selectedContactIdByCompany, setSelectedContactIdByCompany] = useState<Record<string, string>>({});
  const [selectedSellerIdByCompany, setSelectedSellerIdByCompany] = useState<Record<string, string>>({});
  const [erpFileByCompany, setErpFileByCompany] = useState<Record<string, AttachedErpFile | undefined>>({});
  const [erpMetaByCompany, setErpMetaByCompany] = useState<Record<string, Partial<ProposalBudgetMeta> | undefined>>({});
  const [termsOverrideByCompany, setTermsOverrideByCompany] = useState<
    Record<string, Partial<ProposalDocumentInput["termos"]> | undefined>
  >({});

  const [readingErp, setReadingErp] = useState(false);
  const [busyPdf, setBusyPdf] = useState(false);
  const [savingQuote, setSavingQuote] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [deckMode, setDeckMode] = useState<PresentationDeckMode>("executive");
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);

  const assetCacheRef = useRef<PdfAssetBundle | null>(null);
  const erpInputRef = useRef<HTMLInputElement | null>(null);
  const deckFrameRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data && typeof data === "object" && data.type === "TAWPER_DECK_SLIDE_CHANGE" && typeof data.index === "number") {
        setActiveSlideIndex(data.index);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const activeContactId = company ? selectedContactIdByCompany[company.id] ?? contacts[0]?.id ?? "" : "";
  const activeContact = contacts.find((c) => c.id === activeContactId) ?? contacts[0];

  const activeSellerId = company
    ? selectedSellerIdByCompany[company.id] ?? deal?.ownerId ?? company.ownerId ?? user.id
    : user.id;
  const activeSeller = s.users.find((u) => u.id === activeSellerId) ?? user;

  const standard = useMemo(() => proposalStandardOf(s.config.proposalStandard), [s.config.proposalStandard]);

  const baseDraft = useMemo(() => {
    if (!company) return null;
    const base = buildInitialProposalInput({
      company,
      contact: activeContact ?? null,
      contacts,
      owner: activeSeller,
      deal,
      standard,
    });
    const erpMeta = erpMetaByCompany[company.id];
    const termsOver = termsOverrideByCompany[company.id];
    return {
      ...base,
      orcamento: erpMeta ? { ...base.orcamento, ...erpMeta } : base.orcamento,
      termos: termsOver ? { ...base.termos, ...termsOver } : base.termos,
    };
  }, [company, activeContact, contacts, activeSeller, deal, standard, erpMetaByCompany, termsOverrideByCompany]);

  const draft: ProposalDocumentInput | null = useMemo(() => {
    if (!company || !baseDraft) return null;
    if (!canEditStandard) return baseDraft;
    const custom = draftOverridesByCompany[company.id];
    if (!custom) return baseDraft;
    return {
      ...custom,
      orcamento: erpMetaByCompany[company.id]
        ? { ...custom.orcamento, ...erpMetaByCompany[company.id] }
        : custom.orcamento,
      termos: termsOverrideByCompany[company.id]
        ? { ...custom.termos, ...termsOverrideByCompany[company.id] }
        : custom.termos,
    };
  }, [company, baseDraft, canEditStandard, draftOverridesByCompany, erpMetaByCompany, termsOverrideByCompany]);

  const builtDeck = useMemo(() => {
    if (!draft) return null;
    return buildTawperPresentationDeck(draft, {
      mode: deckMode,
      baseUrl: "/apresentacao-tawper",
      initialSlideIndex: 0,
    });
  }, [draft, deckMode]);

  const patchDraft = (updater: (cur: ProposalDocumentInput) => ProposalDocumentInput) => {
    if (!canEditStandard || !company || !draft) return;
    setDraftOverridesByCompany((prev) => ({ ...prev, [company.id]: updater(draft) }));
  };

  const patchTermos = (patch: Partial<ProposalDocumentInput["termos"]>) => {
    if (!company) return;
    setTermsOverrideByCompany((prev) => ({ ...prev, [company.id]: { ...prev[company.id], ...patch } }));
  };

  const patchOrcamento = (patch: Partial<ProposalBudgetMeta>) => {
    if (!company) return;
    setErpMetaByCompany((prev) => ({ ...prev, [company.id]: { ...prev[company.id], ...patch } }));
  };

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  };

  const handleChooseClient = (id: string) => {
    setCompanyId(id);
    closePreview();
    setActiveSlideIndex(0);
    setStep(2);
  };

  const handleSelectContact = (contactId: string) => {
    if (!company) return;
    setSelectedContactIdByCompany((prev) => ({ ...prev, [company.id]: contactId }));
    const found = contacts.find((c) => c.id === contactId);
    if (!found || !canEditStandard) return;
    patchDraft((cur) => ({
      ...cur,
      cliente: {
        ...cur.cliente,
        destinatarioNome: found.nome || cur.cliente.destinatarioNome,
        destinatarioCargo: found.cargo || cur.cliente.destinatarioCargo,
        destinatarioPapel: papelRotulo(found.papel),
        destinatarioFone: found.whatsapp || cur.cliente.destinatarioFone,
        destinatarioEmail: found.email || cur.cliente.destinatarioEmail,
      },
    }));
  };

  const handleSelectSeller = (sellerId: string) => {
    if (!company) return;
    setSelectedSellerIdByCompany((prev) => ({ ...prev, [company.id]: sellerId }));
    const found = s.users.find((u) => u.id === sellerId);
    if (!found || !canEditStandard) return;
    patchDraft((cur) => ({
      ...cur,
      vendedor: {
        userId: found.id,
        nome: found.name,
        cargo: found.title || papelRotulo(found.role),
        telefone: proposalPhone(found.phone),
        email: defaultSellerEmail(found),
        regiao: found.regions?.join(" · ") || cur.vendedor.regiao,
      },
    }));
  };

  const handleErpPdfUpload = async (file: File | null) => {
    if (!file || !company) return;
    if (file.size > 10 * 1024 * 1024) {
      toast("Arquivo excede 10 MB", { tone: "warn", sub: "Reduza ou compacte o PDF do ERP antes de anexar." });
      return;
    }

    setReadingErp(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const form = new FormData();
      form.set("arquivo", file);
      const res = await fetch("/api/propostas/ler-orcamento", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as ParsedErpResponse;
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Não foi possível ler o PDF do orçamento.");
      }

      setErpFileByCompany((prev) => ({ ...prev, [company.id]: { file, bytes, usedAi: Boolean(data.usedAi) } }));

      patchOrcamento({
        numeroExterno: data.numeroOrcamento || "",
        nomeArquivo: data.fileName || file.name,
        valorTotal: typeof data.valorTotal === "number" ? data.valorTotal : null,
        resumoEscopo:
          data.resumoExecutivo ||
          "Escopo técnico-comercial conforme orçamento oficial emitido no ERP Tawper.",
        destaques:
          data.destaques && data.destaques.length > 0
            ? data.destaques
            : [
                "Orçamento oficial emitido no ERP Tawper anexado integralmente ao final do documento",
                "Padronização de mangueiras, terminais, sistema de cores e suporte técnico em campo",
              ],
        condicaoDetectada: data.condicaoDetectada || "",
        paginasAnexo: data.pageCount || 1,
      });

      if (data.condicaoDetectada) {
        const matched = standard.condicoesPagamento.find(
          (c) => normalize(c) === normalize(data.condicaoDetectada || ""),
        );
        if (matched) patchTermos({ condicaoPagamento: matched });
      }

      toast(`Orçamento ERP anexado (${data.pageCount || 1} pág.)`, {
        sub: data.usedAi
          ? "IA leu o PDF, resumiu o escopo no slide comercial e anexou as páginas originais."
          : "PDF validado e pronto para ser anexado no final da proposta.",
      });
    } catch (e) {
      toast("Erro ao processar PDF do ERP", {
        tone: "warn",
        sub: e instanceof Error ? e.message : "Verifique se o arquivo é um PDF válido.",
      });
    } finally {
      setReadingErp(false);
    }
  };

  const removeErpAttachment = () => {
    if (!company) return;
    setErpFileByCompany((prev) => ({ ...prev, [company.id]: undefined }));
    setErpMetaByCompany((prev) => ({ ...prev, [company.id]: undefined }));
  };

  const saveAsOfficialStandard = async () => {
    if (!isAdmin || !draft) return;
    setSavingStandard(true);
    try {
      const nextStandard: ProposalStandardConfig = {
        ...standard,
        validadeDias: draft.termos.validadeDias,
        condicaoPagamento: draft.termos.condicaoPagamento,
        prazoEntrega: draft.termos.prazoEntrega,
        frete: draft.termos.frete,
        mostrarValores: draft.termos.mostrarValores,
        observacoesPadrao: draft.termos.observacoes,
      };
      await saveConfig("proposalStandard", nextStandard);
      setAdminUnlocked(false);
      toast("Padrão oficial atualizado", {
        sub: "Condições comerciais e diretrizes aplicadas às novas propostas.",
      });
    } catch (e) {
      toast("Erro ao salvar padrão", {
        tone: "warn",
        sub: e instanceof Error ? e.message : "Somente o administrador pode alterar o padrão.",
      });
    } finally {
      setSavingStandard(false);
    }
  };

  const loadAssetsOnce = async (): Promise<PdfAssetBundle> => {
    if (assetCacheRef.current) return assetCacheRef.current;
    const bundle = await loadProposalPdfAssets();
    assetCacheRef.current = bundle;
    return bundle;
  };

  const validateCurrent = async (action: "preflight" | "manual" = "preflight") => {
    if (!company || !cadOk) throw new Error("Revise os oito itens do cadastro.");
    if (process.env.NEXT_PUBLIC_TAWPER_USE_SUPABASE !== "true") return;
    const res = await fetch("/api/quotes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, companyId: company.id, dealId: deal?.id, contactId: activeContact?.id }),
    });
    const result = await res.json();
    if (!res.ok || !result.ok) throw new Error(result.error ?? "Atualize a ficha e confira os requisitos.");
  };

  const generatePdf = async (mode: "download" | "preview") => {
    if (!draft || !company) return;
    setBusyPdf(true);
    try {
      await validateCurrent();
      const assets = await loadAssetsOnce();
      const attached = erpFileByCompany[company.id];
      const bytes = await buildProposalPdfBytes(draft, {
        ...assets,
        erpPdfBytes: attached?.bytes ?? null,
      });
      const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
      const fileName = buildProposalPdfFileName(draft.termos.codigo, draft.cliente.nomeFantasia);

      if (mode === "download") {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        toast("PDF executivo gerado", {
          sub: attached
            ? `${EXECUTIVE_PAGES} slides Tawper + ${draft.orcamento.paginasAnexo} pág(s). do orçamento ERP (${fileName})`
            : fileName,
        });
      } else {
        const nextUrl = URL.createObjectURL(blob);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return nextUrl;
        });
      }
    } catch (e) {
      toast("Erro ao gerar PDF", {
        tone: "warn",
        sub: e instanceof Error ? e.message : "Não foi possível montar o arquivo PDF.",
      });
    } finally {
      setBusyPdf(false);
    }
  };

  const sendDeckCommand = (payload: Record<string, unknown>) => {
    deckFrameRef.current?.contentWindow?.postMessage(payload, "*");
  };

  const printHtmlPresentation = async () => {
    try {
      await validateCurrent();
    } catch (e) {
      toast("Confira o cadastro", { tone: "warn", sub: e instanceof Error ? e.message : "Tente novamente." });
      return;
    }
    if (deckFrameRef.current?.contentWindow) {
      deckFrameRef.current.contentWindow.focus();
      deckFrameRef.current.contentWindow.print();
    }
  };

  const already = Boolean(
    deal &&
      (deal.checklist.proposta_enviada ||
        s.quotes.some((quote) => quote.dealId === deal.id && quote.status === "enviado") ||
        s.interactions.some(
          (i) => i.dealId === deal.id && i.kind === "quote" && i.titulo === "Proposta comercial enviada manualmente",
        )),
  );

  const saveAndMarkSent = async () => {
    if (!deal || !company || !draft) {
      toast("Sem negócio aberto", { tone: "warn", sub: "Abra ou retome a oportunidade na empresa." });
      return;
    }

    const attached = erpFileByCompany[company.id];
    const hasValor = typeof draft.orcamento.valorTotal === "number" && draft.orcamento.valorTotal > 0;
    const numeroErp = draft.orcamento.numeroExterno.trim() || draft.termos.codigo;

    setSavingQuote(true);
    try {
      if (attached && !hasValor) throw new Error("Confira o valor do orçamento anexado antes de registrar.");
      if (attached && hasValor) {
        const form = new FormData();
        form.set("arquivo", attached.file);
        form.set("companyId", company.id);
        form.set("dealId", deal.id);
        form.set("numero", numeroErp);
        form.set("valor", String(draft.orcamento.valorTotal));
        form.set("condicao", draft.termos.condicaoPagamento);
        form.set("validade", String(draft.termos.validadeDias));
        form.set("contactId", activeContact?.id ?? "");
        form.set("observacoes", draft.orcamento.resumoEscopo);

        const res = await fetch("/api/quotes", { method: "POST", body: form });
        const data = (await res.json().catch(() => ({}))) as { error?: string; quote?: Quote };
        if (!res.ok || !data.quote) throw new Error(data.error || "O servidor não confirmou o orçamento.");
        s.upsertQuote(data.quote);
        s.afterQuoteSent(data.quote);
      } else {
        await validateCurrent("manual");
      }

      s.setChecklist(deal.id, { proposta_enviada: true });
      toast("Proposta registrada como enviada", {
        sub: attached
          ? "Orçamento ERP vinculado ao negócio."
          : "Envio manual registrado. Nenhuma mensagem disparada.",
      });
    } catch (e) {
      toast("Não foi possível salvar no funil", {
        tone: "warn",
        sub: e instanceof Error ? e.message : "Erro ao registrar envio.",
      });
    } finally {
      setSavingQuote(false);
    }
  };

  const attachedErp = company ? erpFileByCompany[company.id] : undefined;
  const totalPdfPages = EXECUTIVE_PAGES + (draft?.orcamento.paginasAnexo || 0);

  return (
    <div className="space-y-5 pb-10">
      <PageHeader
        kicker="Comercial · Apresentação Oficial Tawper (9 Slides)"
        title="Gerador de Proposta Comercial Tawper"
        subtitle="Apresentação oficial em HTML resumida em 9 slides (< 10), personalizada com os dados do cliente, condições comerciais e orçamento do ERP anexo."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <Link href="/configuracoes/propostas">
                <Button variant="outline" size="xs">
                  <Settings size={13} /> Condições comerciais
                </Button>
              </Link>
            )}
            <Badge tone={canEditStandard ? "amber" : "navy"}>
              {canEditStandard ? <Unlock size={12} /> : <Lock size={12} />}
              {canEditStandard ? "Modo Administrador" : "Padrão Oficial Bloqueado"}
            </Badge>
          </div>
        }
      />

      <ProposalStepper
        step={step}
        companyName={company?.nome}
        canOpenStep2={Boolean(company)}
        canOpenStep3={Boolean(company && draft && cadOk)}
        onSelectStep={setStep}
      />

      {step === 1 && (
        <ClientSelectStep
          items={clientItems}
          selectedCompanyId={companyId}
          query={q}
          onlyWithDeal={onlyWithDeal}
          onlyEligible={onlyEligible}
          onQueryChange={setQ}
          onOnlyWithDealChange={setOnlyWithDeal}
          onOnlyEligibleChange={setOnlyEligible}
          onChooseClient={handleChooseClient}
        />
      )}

      {step >= 2 && company && cad && !cadOk && (
        <Card className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button size="xs" variant="outline" onClick={() => setStep(1)}>
              <ArrowLeft size={13} /> Trocar cliente
            </Button>
            <div className="text-[15px] font-bold text-ink">{company.nome}</div>
          </div>
          <p className="text-[13px] text-muted">
            A proposta só é gerada para cliente com o cadastro completo. Complete os itens abaixo e volte aqui.
          </p>
          <CadastroResumo
            cad={cad}
            action={
              <Button size="xs" variant="primary" onClick={() => openFlow({ kind: "editCompany", companyId: company.id })}>
                Completar cadastro
              </Button>
            }
          />
        </Card>
      )}

      {step === 2 && company && draft && cadOk && (
        <ProposalConfigStep
          draft={draft}
          standard={standard}
          contacts={contacts}
          sellers={sellers}
          activeContactId={activeContactId}
          activeSellerId={activeSellerId}
          attachedErp={attachedErp}
          readingErp={readingErp}
          totalPdfPages={totalPdfPages}
          erpInputRef={erpInputRef}
          isAdmin={isAdmin}
          adminUnlocked={adminUnlocked}
          canEditStandard={canEditStandard}
          savingStandard={savingStandard}
          onBackToClients={() => setStep(1)}
          onGoToPresentation={() => setStep(3)}
          onToggleAdminUnlock={setAdminUnlocked}
          onSaveOfficialStandard={() => void saveAsOfficialStandard()}
          onSelectContact={handleSelectContact}
          onSelectSeller={handleSelectSeller}
          onUploadErpPdf={(file) => void handleErpPdfUpload(file)}
          onRemoveErp={removeErpAttachment}
          onPatchDraft={patchDraft}
          onPatchOrcamento={patchOrcamento}
          onPatchTermos={patchTermos}
        />
      )}

      {step === 3 && company && draft && builtDeck && cadOk && (
        <PresentationStep
          draft={draft}
          builtDeck={builtDeck}
          deckMode={deckMode}
          activeSlideIndex={activeSlideIndex}
          deckFrameRef={deckFrameRef}
          attachedErp={attachedErp}
          totalPdfPages={totalPdfPages}
          busyPdf={busyPdf}
          readingErp={readingErp}
          savingQuote={savingQuote}
          hasOpenDeal={Boolean(deal)}
          alreadySent={already}
          onDeckModeChange={(nextMode) => {
            setDeckMode(nextMode);
            setActiveSlideIndex(0);
          }}
          onSelectSlide={(index) => {
            setActiveSlideIndex(index);
            sendDeckCommand({ type: "TAWPER_DECK_GOTO", index });
          }}
          onSendDeckCommand={sendDeckCommand}
          onPrintHtml={() => void printHtmlPresentation()}
          onGeneratePdf={(mode) => void generatePdf(mode)}
          onSaveAndMarkSent={() => void saveAndMarkSent()}
          onBackToConfig={() => setStep(2)}
        />
      )}

      {previewUrl && draft && (
        <ProposalPdfPreviewModal
          previewUrl={previewUrl}
          draft={draft}
          onClose={closePreview}
          onDownload={() => void generatePdf("download")}
        />
      )}
    </div>
  );
}

export default function PropostasPage() {
  return (
    <Suspense>
      <PropostasInner />
    </Suspense>
  );
}
