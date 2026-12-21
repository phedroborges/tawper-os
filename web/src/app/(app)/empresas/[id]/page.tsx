"use client";

import {
  Archive,
  ArrowRight,
  Building2,
  Check,
  ChevronRight,
  Circle,
  Ellipsis,
  GitMerge,
  Headset,
  Megaphone,
  MessageCircle,
  Mic,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Trophy,
  UserPlus,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { DealTab } from "@/components/company/DealTab";
import { CopilotCard, StrategyTab } from "@/components/company/StrategyTab";
import { ClasseBadge, CompanyLink, NextStepCard, StagePill, StageStepper, StatusBadge, TaskRow, Timeline, UrgencyBadge, UserAvatar, userName } from "@/components/crm/crm";
import { MenuItem, Popover } from "@/components/ui/overlay";
import { Badge, Button, Card, CardHeader, Empty } from "@/components/ui/primitives";
import { FUNNELS, getStage, isAdmin, isManager, isMuriloLouis, papelRotulo, placeOf } from "@/lib/constants";
import { fmtAgo, fmtDate, fmtDateTime } from "@/lib/dates";
import { cadastroOfCompany, canSeeCompany, criterionMet, currentDealOf, daysInStage, inSupport, lastInteractionAt, openDealOf, pendingOf, timelineOf } from "@/lib/selectors";
import { CadastroResumo } from "@/components/crm/CadastroResumo";
import { reportError, useCurrentUser, useStore } from "@/lib/store";
import { peerOf } from "@/lib/contact-match";
import { useUI } from "@/lib/ui-store";
import { useAdvanceDeal } from "@/lib/use-advance";
import { canonicalWhatsApp, formatCNPJ, formatCPF, formatWhatsApp } from "@/lib/br-ids";
import { cn, money } from "@/lib/utils";
import { aiTranscribe } from "@/server/ai/actions";

type Tab = "timeline" | "atividades" | "negocio" | "estrategia" | "contatos" | "auditoria";
type TimelineFilter = "todos" | "notas" | "atividades" | "cobrancas";

function EmpresaView() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const s = useStore();
  const user = useCurrentUser();
  const { open, toast, openInbox } = useUI();
  const { advance } = useAdvanceDeal();
  const initialTab = params.get("tab") as Tab | null;
  const [tab, setTab] = useState<Tab>(initialTab && initialTab !== ("conversa" as Tab) ? initialTab : "timeline");
  const [timelineFilter, setTimelineFilter] = useState<TimelineFilter>("todos");
  const [note, setNote] = useState("");
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const tape = useRef<{ rec: MediaRecorder; stream: MediaStream; chunks: Blob[] } | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      const cur = tape.current;
      if (cur && cur.rec.state !== "inactive") cur.rec.stop();
    };
  }, []);

  const company = s.companies.find((c) => c.id === id);
  const deal = company ? openDealOf(s, company.id) : undefined;
  const lastDeal = company ? currentDealOf(s, company.id) : undefined;
  const pending = company ? pendingOf(s, company.id) : [];
  const done = company ? s.activities.filter((a) => a.companyId === company.id && a.status === "concluida").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")) : [];
  const contacts = company ? s.contacts.filter((c) => c.companyId === company.id) : [];
  const timeline = company ? timelineOf(s, company.id) : [];
  const audit = company ? s.audit.filter((a) => a.companyId === company.id) : [];
  const cad = company ? cadastroOfCompany(s, company) : null;
  const influencer = company?.influenciadoraId ? s.companies.find((c) => c.id === company.influenciadoraId) : undefined;
  const dependents = company ? s.companies.filter((c) => c.influenciadoraId === company.id) : [];
  const pendingSug = company ? s.suggestions.find((x) => x.companyId === company.id && x.status === "pendente") : undefined;
  const wins = company ? s.deals.filter((d) => d.companyId === company.id && d.status === "ganha") : [];

  if (!company) return <Empty title="Empresa não encontrada" text="Talvez a demo tenha sido reiniciada." action={<Link href="/carteira" className="font-semibold text-navy-3">Voltar para a carteira</Link>} />;
  if (!canSeeCompany(user, company))
    return <Empty icon={<Building2 size={20} />} title="Conta de outra carteira" text={`Esta conta pertence a ${userName(s.users, company.ownerId)}. Vendedores veem apenas a própria carteira (matriz de permissões).`} />;

  const stage = deal ? getStage(deal.funnel, deal.stageId) : undefined;
  const nextStage = deal ? FUNNELS[deal.funnel].stages[FUNNELS[deal.funnel].stages.findIndex((x) => x.id === deal.stageId) + 1] : undefined;

  /** Avança de um clique (mesma regra da ficha do cliente na conversa). */
  const reabrir = () => {
    if (!company) return;
    s.reopenCompany(company.id)
      .then(() => toast("Cliente reaberto", { sub: "Voltou para Qualificação, com um primeiro passo de retomada" }))
      .catch((e) => reportError(e, "Não foi possível reabrir o cliente"));
  };

  const restaurar = () => {
    if (!company) return;
    s.restoreCompany(company.id)
      .then(() => toast("Cliente restaurado", { sub: "Tarefas canceladas continuam no histórico. Confira a agenda e defina o próximo passo." }))
      .catch((e) => reportError(e, "Não foi possível restaurar o cliente"));
  };

  const avancar = () => {
    if (deal) advance(deal, company);
  };

  /** Abre o WhatsApp na lateral, já na conversa do contato (o principal, se nenhum for escolhido). */
  const startConversation = (contact = contacts.find((c) => c.whatsapp && c.ativo) ?? contacts.find((c) => c.whatsapp)) => {
    const peer = peerOf(contact);
    if (!peer) {
      toast("Nenhum contato com WhatsApp", { tone: "warn", sub: "Cadastre o WhatsApp de um contato para conversar." });
      open({ kind: "contact", companyId: company.id });
      return;
    }
    if (isManager(user)) openInbox(peer);
    else window.open(`https://wa.me/${canonicalWhatsApp(contact?.whatsapp)}`, "_blank", "noopener");
  };

  const addNote = () => {
    if (!note.trim()) return;
    s.addInteraction({ companyId: company.id, dealId: deal?.id, canal: "Nota", autorId: user.id, kind: "note", titulo: "Nota interna", conteudo: note.trim() })
      .then(() => {
        setNote("");
        toast("Nota adicionada ao histórico");
      })
      .catch((e) => reportError(e, "Não foi possível salvar a nota"));
  };

  const toggleNoteAudio = async () => {
    if (recording) {
      const cur = tape.current;
      if (cur && cur.rec.state !== "inactive") cur.rec.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast("Áudio indisponível neste navegador", { tone: "warn" });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      tape.current = { rec, stream, chunks };
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        tape.current = null;
        if (alive.current) setRecording(false);
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        if (blob.size < 400) return;
        if (alive.current) setTranscribing(true);
        const fd = new FormData();
        fd.append("file", blob, "nota.webm");
        void aiTranscribe(fd)
          .then((res) => {
            if (!alive.current) return;
            if (!res?.trim()) return void toast("Não consegui transcrever o áudio", { sub: "Escreva a nota ou tente gravar de novo.", tone: "warn" });
            setNote((prev) => [prev.trim(), res.trim()].filter(Boolean).join(" "));
          })
          .catch(() => {
            if (alive.current) toast("Não consegui transcrever o áudio", { tone: "warn" });
          })
          .finally(() => {
            if (alive.current) setTranscribing(false);
          });
      };
      rec.start();
      setRecording(true);
    } catch {
      toast("Permita o uso do microfone para gravar áudio", { tone: "warn" });
    }
  };

  const filteredTimeline = timeline.filter((item) => {
    if (timelineFilter === "todos") return true;
    if (timelineFilter === "notas") return item.source === "interaction" && item.interaction?.kind === "note";
    if (timelineFilter === "cobrancas") return item.source === "interaction" && item.interaction?.kind === "cobranca";
    return item.source === "activity" || (item.source === "interaction" && item.interaction?.kind !== "note" && item.interaction?.kind !== "cobranca");
  });

  const stageCriteria = deal && stage ? stage.criterios : [];
  const metCount = deal ? stageCriteria.filter((crit) => criterionMet(s, deal, company, crit)).length : 0;
  const stageDays = deal ? daysInStage(deal) : 0;
  const stageOverLimit = Boolean(deal && stage && stage.limiteDias > 0 && stageDays > stage.limiteDias);

  const archived = company.status === "arquivada";
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "timeline", label: "Histórico" },
    { id: "atividades", label: "Tarefas", count: pending.length },
    { id: "negocio", label: "Negócio" },
    { id: "estrategia", label: "Estratégia" },
    { id: "contatos", label: "Contatos" },
    { id: "auditoria", label: "Auditoria" },
  ];

  return (
    <div>
      <div className="mb-3 flex items-center gap-1 text-[12.5px] text-muted">
        <Link href="/carteira" className="font-semibold hover:text-ink">
          Carteira
        </Link>
        <ChevronRight size={13} />
        <span className="truncate">{company.nome}</span>
      </div>

      <Card className="relative z-20 mb-4">
        <div className="p-4 md:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <h1 className="flex flex-wrap items-center gap-2 text-[22px] leading-tight font-semibold tracking-[-0.01em] text-ink md:text-[25px]">
                {company.nome}
                <ClasseBadge company={company} showEmpty className="text-[12px] font-normal tracking-normal" />
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-muted">
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <UserAvatar userId={company.ownerId} size={20} /> {userName(s.users, company.ownerId)}
                </span>
                <span>·</span>
                <span>{company.ramo ?? "ramo não informado"}</span>
                <span>·</span>
                <span>{placeOf(company)}</span>
                <span>·</span>
                <span>{company.codigo}</span>
                {company.cpf && (
                  <>
                    <span>·</span>
                    <span>CPF {formatCPF(company.cpf)}</span>
                  </>
                )}
                {company.cnpj && (
                  <>
                    <span>·</span>
                    <span>CNPJ {formatCNPJ(company.cnpj)}</span>
                  </>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {company.status !== "ativa" && <StatusBadge c={company} />}
                {inSupport(s, company.id) && (
                  <Badge tone="amber">
                    <Headset size={11} /> Em suporte
                  </Badge>
                )}
                {company.urgencia === "Alta" && <UrgencyBadge u={company.urgencia} />}
                {company.compra === "Não sei" && !company.clienteDesde && <Badge tone="outline">já compra? não sei</Badge>}
                {company.clienteDesde && <Badge tone="green">cliente desde {fmtDate(company.clienteDesde)}</Badge>}
                {company.importadoDe && <Badge tone="outline">{company.importadoDe === "Moskit" ? "veio do Moskit" : "veio da planilha"}</Badge>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {company.status === "arquivada" && isAdmin(user) && (
                <Button variant="primary" size="sm" onClick={restaurar} title="Volta para a carteira com o status que tinha antes">
                  <RotateCcw size={14} /> Restaurar cliente
                </Button>
              )}
              {!archived && <>
              <Button variant="success" size="sm" onClick={() => startConversation()} title="Abre a conversa na lateral, sem sair da empresa">
                <MessageCircle size={14} /> WhatsApp
              </Button>
              <Button variant="outline" size="sm" onClick={() => open({ kind: "quick", companyId: company.id })}>
                <Sparkles size={14} /> Registrar
              </Button>
              <Button variant="outline" size="sm" onClick={() => open({ kind: "editCompany", companyId: company.id })}>
                <Pencil size={14} /> Editar cadastro
              </Button>
              {isManager(user) && company.status !== "perdida" && (
                <Button variant="outline" size="sm" onClick={() => open({ kind: "cobranca", companyId: company.id })} title="Enviar cobrança para o vendedor responsável">
                  <Megaphone size={14} /> Cobrar
                </Button>
              )}
              {company.status === "perdida" && (
                <Button variant="primary" size="sm" onClick={reabrir} title="Volta para Qualificação: o cliente já é conhecido">
                  <RotateCcw size={14} /> Reabrir cliente
                </Button>
              )}
              {deal && company.status === "ativa" && nextStage && (
                <Button variant="primary" size="sm" onClick={avancar} title={nextStage.terminal ? undefined : `Critérios pendentes abrem a validação da etapa`}>
                  {nextStage.terminal ? "Registrar venda" : `Avançar para ${nextStage.nome}`} <ArrowRight size={14} />
                </Button>
              )}
              <Popover
                className="w-60 py-1"
                trigger={() => (
                  <button type="button" className="grid size-8 place-items-center rounded-[5px] border border-line bg-white hover:bg-soft" aria-label="Mais ações">
                    <Ellipsis size={16} />
                  </button>
                )}
              >
                {(close) => (
                  <div>
                    <MenuItem icon={<Plus size={14} />} onClick={() => { close(); open({ kind: "newActivity", companyId: company.id }); }}>
                      Nova tarefa
                    </MenuItem>
                    <MenuItem icon={<UserPlus size={14} />} onClick={() => { close(); open({ kind: "contact", companyId: company.id }); }}>
                      Adicionar contato
                    </MenuItem>
                    <MenuItem icon={<MessageCircle size={14} />} onClick={() => { close(); startConversation(); }}>
                      Conversar no WhatsApp
                    </MenuItem>
                    {isMuriloLouis(user) && (
                      <MenuItem icon={<Trash2 size={14} />} danger onClick={() => { close(); open({ kind: "deleteCompany", companyId: company.id }); }} sub="somente Murilo Louis">
                        Excluir empresa
                      </MenuItem>
                    )}
                    {deal && (
                      <MenuItem icon={<Trophy size={14} />} onClick={() => { close(); open({ kind: "win", dealId: deal.id }); }}>
                        Registrar venda
                      </MenuItem>
                    )}
                    {company.status === "espera" ? (
                      <MenuItem icon={<Play size={14} />} onClick={() => { close(); s.resumeStandby(company.id).then(() => toast("Conta retomada", { sub: "Saiu da espera e voltou para a operação" })).catch((e) => reportError(e, "Não foi possível retomar a conta")); }}>
                        Retomar conta
                      </MenuItem>
                    ) : (
                      company.status === "ativa" && (
                        <MenuItem icon={<Pause size={14} />} onClick={() => { close(); open({ kind: "standby", companyId: company.id }); }} sub="motivo e data obrigatórios">
                          Colocar em espera
                        </MenuItem>
                      )
                    )}
                    {company.status !== "perdida" && (
                      <MenuItem icon={<Headset size={14} />} onClick={() => { close(); open({ kind: "newActivity", companyId: company.id, preset: { tipo: "Suporte", titulo: "Resolver chamado técnico", prioridade: "Alta" } }); }} sub="marca o cliente como Em suporte">
                        Abrir suporte
                      </MenuItem>
                    )}
                    {company.status === "perdida" ? (
                      <MenuItem icon={<RotateCcw size={14} />} onClick={() => { close(); reabrir(); }} sub="volta para Qualificação">
                        Reabrir
                      </MenuItem>
                    ) : (
                      deal && (
                        <MenuItem icon={<XCircle size={14} />} danger onClick={() => { close(); open({ kind: "lose", dealId: deal.id }); }}>
                          Marcar como perdida
                        </MenuItem>
                      )
                    )}
                    {isAdmin(user) && (
                      <MenuItem icon={<Archive size={14} />} onClick={() => { close(); open({ kind: "archiveCompany", companyId: company.id }); }} sub="motivo obrigatório · reversível">
                        Arquivar cliente
                      </MenuItem>
                    )}
                    {isManager(user) && (
                      <MenuItem icon={<Megaphone size={14} />} onClick={() => { close(); open({ kind: "cobranca", companyId: company.id }); }} sub="notifica o responsável">
                        Comentar e cobrar
                      </MenuItem>
                    )}
                  </div>
                )}
              </Popover>
              </>}
            </div>
          </div>
          {cad && !cad.complete && company.status !== "arquivada" && (
            <CadastroResumo
              cad={cad}
              className="mt-3"
              action={
                <Button size="xs" variant="primary" onClick={() => open({ kind: "editCompany", companyId: company.id })}>
                  Completar cadastro
                </Button>
              }
            />
          )}
        </div>
        {lastDeal && (
          <div className="border-t border-line bg-soft/40 px-4 py-3 md:px-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium text-ink">{FUNNELS[lastDeal.funnel].nome}</span>
                {lastDeal.funnel === "recorrencia" && <span>ciclo {lastDeal.ciclo}</span>}
                {deal && stage && (
                  <span className={cn(stageOverLimit && "font-semibold text-brand")}>
                    {stageDays} de {stage.limiteDias || "—"} dias na etapa{deal.valor ? ` · ${money(deal.valor)}` : ""}
                  </span>
                )}
                {!deal && lastDeal.status === "perdida" && <span className="text-brand">Perdida — {lastDeal.motivo}</span>}
              </div>
              {deal && stageCriteria.length > 0 && (
                <span className={cn("text-[11.5px] font-semibold", metCount === stageCriteria.length ? "text-ok" : "text-navy-3")}>
                  Avanço: {metCount} de {stageCriteria.length} critérios
                </span>
              )}
            </div>
            <StageStepper
              deal={lastDeal}
              onSelectStage={(stageId) =>
                open(
                  deal && company.status === "ativa" && stageId !== deal.stageId
                    ? { kind: "move", dealId: deal.id, toStageId: stageId }
                    : { kind: "viewStage", dealId: lastDeal.id },
                )
              }
            />
            {deal && stageCriteria.length > 0 && company.status === "ativa" && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-2.5">
                <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Para avançar:</span>
                {stageCriteria.map((crit) => {
                  const ok = criterionMet(s, deal, company, crit);
                  const handleClick = () => {
                    if (crit.kind === "field") {
                      open({ kind: "editCompany", companyId: company.id });
                    } else if (crit.kind === "contact") {
                      open({ kind: "contact", companyId: company.id });
                    } else {
                      const nextVal = !deal.checklist[crit.id];
                      s.setChecklist(deal.id, { [crit.id]: nextVal });
                      toast(nextVal ? `Critério marcado: ${crit.label}` : `Critério desmarcado: ${crit.label}`);
                    }
                  };
                  return (
                    <button
                      key={crit.id}
                      type="button"
                      onClick={handleClick}
                      title={ok ? "Critério cumprido" : "Clique para resolver este critério"}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] transition",
                        ok
                          ? "border-ok/30 bg-ok/10 font-medium text-ok hover:bg-ok/15"
                          : "border-line bg-white font-medium text-ink hover:border-navy/40 hover:bg-soft",
                      )}
                    >
                      {ok ? <Check size={11} className="text-ok" /> : <Circle size={10} className="text-muted" />}
                      {crit.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Card>

      <div className="mb-4 space-y-3">
        {company.status === "arquivada" && (
          <div className="flex flex-wrap items-center gap-2 rounded-[6px] border border-line bg-soft px-4 py-2.5 text-[12.5px] text-ink/80">
            <Archive size={15} className="text-muted" />
            <span>
              <b>Cliente arquivado</b>
              {company.arquivadoEm ? ` em ${fmtDate(company.arquivadoEm)}` : ""}
              {company.motivoArquivo ? ` — ${company.motivoArquivo}` : ""}. Somente consulta. Restaure a conta antes de registrar novas ações.
            </span>
          </div>
        )}
        {company.status !== "perdida" && company.status !== "arquivada" && <NextStepCard company={company} next={pending[0]} onDefine={() => open({ kind: "newActivity", companyId: company.id })} />}
        {influencer && (
          <div className="flex flex-wrap items-center gap-3 rounded-[6px] border border-ai/20 bg-ai-soft/50 px-4 py-2.5 text-[12.5px]">
            <GitMerge size={16} className="text-ai" />
            <span className="text-ink/85">
              <b>Conta dependente</b> de <CompanyLink company={influencer} className="text-[12.5px]" /> — {company.condicaoDependencia}
            </span>
            <StagePill deal={openDealOf(s, influencer.id)} className="ml-auto" />
          </div>
        )}
        {dependents.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-[6px] border border-ai/20 bg-ai-soft/50 px-4 py-2.5 text-[12.5px] text-ink/85">
            <GitMerge size={16} className="text-ai" />
            <b>Conta influenciadora:</b> {dependents.length} empresa(s) dependem do avanço desta conta —
            {dependents.map((d) => (
              <CompanyLink key={d.id} company={d} className="text-[12.5px]" />
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <Card className="min-w-0 overflow-hidden">
          <div className="no-scrollbar flex overflow-x-auto border-b border-line px-2">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "relative shrink-0 px-3 py-3 text-[13px] whitespace-nowrap transition-colors",
                  tab === t.id ? "font-medium text-ink" : "text-muted hover:text-ink",
                )}
              >
                {t.label}
                {Boolean(t.count) && <span className="ml-1.5 rounded-full bg-soft px-1.5 text-[10.5px] text-muted">{t.count}</span>}
                {tab === t.id && <span className="absolute inset-x-3 bottom-0 h-[2px] bg-navy" />}
              </button>
            ))}
          </div>

          {/* A chave troca com a aba: o conteúdo novo entra com um fade curto em vez de piscar. */}
          <div key={tab} className="animate-fade-in">
          {tab === "timeline" && (
            <div>
              <div hidden={archived} className="flex flex-wrap items-center gap-2 border-b border-line/70 px-4 py-3">
                <StickyNote size={16} className="shrink-0 text-muted" />
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addNote()}
                  placeholder={recording ? "Gravando áudio…" : transcribing ? "Transcrevendo áudio…" : "Adicionar nota interna ao histórico…"}
                  className="h-9.5 min-w-[200px] flex-1 rounded-[5px] border border-line px-3 text-[13px] outline-none focus:border-navy-3"
                />
                <Button
                  size="sm"
                  variant={recording ? "danger" : "outline"}
                  onClick={toggleNoteAudio}
                  disabled={transcribing}
                  title={recording ? "Parar gravação" : "Gravar nota por áudio"}
                >
                  {recording ? <Square size={12} /> : <Mic size={13} />}
                  {recording ? "Parar" : transcribing ? "Transcrevendo…" : "Áudio"}
                </Button>
                <Button size="sm" variant="outline" onClick={addNote} disabled={!note.trim()}>
                  Salvar
                </Button>
                <Button size="sm" variant="ai" onClick={() => open({ kind: "quick", companyId: company.id, text: note || undefined })}>
                  <Sparkles size={13} /> Com IA
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 border-b border-line/50 bg-soft/30 px-4 py-2">
                {(
                  [
                    { id: "todos", label: `Tudo (${timeline.length})` },
                    { id: "notas", label: "Notas" },
                    { id: "atividades", label: "Atividades" },
                    { id: "cobrancas", label: "Cobranças" },
                  ] as { id: TimelineFilter; label: string }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTimelineFilter(f.id)}
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold transition",
                      timelineFilter === f.id ? "bg-navy text-white" : "bg-white text-muted hover:text-ink border border-line/70",
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <Timeline items={filteredTimeline} />
            </div>
          )}

          {tab === "atividades" && (
            <div>
              <div className="flex items-center justify-between px-4 pt-3 pb-1">
                <div className="label">Abertas</div>
                <Button hidden={archived} size="xs" variant="outline" onClick={() => open({ kind: "newActivity", companyId: company.id })}>
                  <Plus size={12} /> Nova
                </Button>
              </div>
              {pending.length === 0 && <div className="px-4 py-4 text-[12.5px] text-muted">Nenhuma atividade aberta.</div>}
              {pending.map((a) => (
                archived ? <p key={a.id} className="px-4 py-2 text-sm">{a.titulo} · {fmtDate(a.dueAt)}</p> : <TaskRow key={a.id} a={a} showCompany={false} />
              ))}
              <div className="label px-4 pt-4 pb-1">Concluídas</div>
              {done.map((a) => (
                <div key={a.id} className="border-b border-line/70 px-4 py-2.5 text-[12.5px] last:border-b-0">
                  <div className="font-semibold text-ink">{a.titulo}</div>
                  <div className="text-ink/70">{a.resultado}</div>
                  <div className="text-[11px] text-muted">
                    {a.tipo} · {userName(s.users, a.ownerId)} · {a.completedAt ? fmtDateTime(a.completedAt) : ""}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === "negocio" && <DealTab company={company} />}
          {tab === "estrategia" && <StrategyTab company={company} />}

          {tab === "contatos" && (
            <div className="p-4">
              <div hidden={archived} className="mb-3 flex justify-end">
                <Button size="sm" variant="primary" onClick={() => open({ kind: "contact", companyId: company.id })}>
                  <UserPlus size={14} /> Novo contato
                </Button>
              </div>
              {!contacts.length && <p>Nenhum contato cadastrado.</p>}
              <div className="grid gap-3 md:grid-cols-2">
                {contacts.map((c) => (
                  <div key={c.id} className="rounded-[6px] border border-line p-3.5">
                    <div className="flex items-start gap-3">
                      <span className="grid size-9 place-items-center rounded-full bg-soft text-[13px] font-bold text-navy-3">{c.nome[0]}</span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-semibold text-ink">{c.nome}</div>
                        <div className="text-[12px] text-muted">{c.cargo}</div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <Badge tone={c.papel === "Decisor" ? "navy" : c.papel === "Comprador" ? "neutral" : "ai"}>{papelRotulo(c.papel)}</Badge>
                          <Badge tone="outline">influência {c.influencia === 3 ? "alta" : c.influencia === 2 ? "média" : "baixa"}</Badge>
                          <Badge tone="outline">prefere {c.canal}</Badge>
                        </div>
                        <div className="mt-2 text-[12px] text-ink/75">
                          {c.whatsapp && <div>WhatsApp {formatWhatsApp(c.whatsapp)}</div>}
                          {c.email && <div>{c.email}</div>}
                        </div>
                      </div>
                    </div>
                    {!archived && c.whatsapp && (
                      <Button
                        size="xs"
                        variant="success"
                        className="mt-2.5"
                        onClick={() => startConversation(c)}
                      >
                        <MessageCircle size={12} /> Conversar
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "auditoria" && (
            <div className="overflow-x-auto">
              <p className="mb-3 text-sm text-muted">
                Eventos da empresa entre os últimos 800 carregados.
                {isManager(user) && <Link className="ml-2 underline" href={"/configuracoes/auditoria?empresa=" + company.id}>Consultar histórico completo</Link>}
              </p>
              <table className="w-full min-w-[640px] text-[12.5px]">
                <thead>
                  <tr className="border-b border-line bg-soft/40 text-left">
                    {["Quando", "Quem", "Origem", "Campo", "Antes", "Depois"].map((h) => (
                      <th key={h} className="label px-4 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {audit.map((a) => (
                    <tr key={a.id} className="border-b border-line/70 last:border-b-0">
                      <td className="px-4 py-2 whitespace-nowrap text-muted">{fmtDateTime(a.at)}</td>
                      <td className="px-4 py-2">{userName(s.users, a.autorId)}</td>
                      <td className="px-4 py-2">
                        <Badge tone={a.origem === "ia" ? "ai" : a.origem === "automacao" ? "navy" : "outline"}>{a.origem === "automacao" ? "automação" : a.origem === "ia" ? "IA" : a.origem === "usuario" ? "usuário" : a.origem}</Badge>
                      </td>
                      <td className="px-4 py-2 font-medium">
                        {a.entidade} · {a.campo}
                      </td>
                      <td className="px-4 py-2 text-muted line-through decoration-muted/50">{a.de ?? "—"}</td>
                      <td className="px-4 py-2 font-medium text-ink">{a.para ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </div>
        </Card>

        <aside className="min-w-0 space-y-4">
          {!archived && tab !== "estrategia" && company.status !== "perdida" && (
            <div>
              <CopilotCard company={company} compact />
              {pendingSug && (
                <button type="button" onClick={() => setTab("estrategia")} className="mt-1.5 w-full text-right text-[12px] font-semibold text-ai hover:underline">
                  Ver diagnóstico completo, perguntas e rascunho →
                </button>
              )}
            </div>
          )}

          <Card>
            <CardHeader
              title="Dados técnicos"
              kicker={company.colhedoras ? `${company.colhedoras} colhedoras` : "frota não informada"}
              action={
                <Button hidden={archived} aria-label="Editar dados técnicos" size="xs" variant="ghost" onClick={() => open({ kind: "editCompany", companyId: company.id })}>
                  <Pencil size={12} />
                </Button>
              }
            />
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 px-4 py-3 text-[12.5px]">
              {[
                ["Modelos", company.modelos],
                ["Prensa", company.prensa],
                ["Marca atual", company.marcaAtual],
                ["Concorrente", company.concorrente],
                ["Potencial", company.potencial ? `${company.potencial}${company.potencialMensal ? ` · ${money(company.potencialMensal)}/mês` : ""}` : undefined],
                ["Origem", company.origem],
              ].map(([k, v]) => (
                <div key={k} className={cn(k === "Modelos" && "col-span-2")}>
                  <dt className="label">{k}</dt>
                  <dd className={cn("mt-0.5", v ? "font-medium text-ink" : "text-brand/80")}>{v ?? "não informado"}</dd>
                </div>
              ))}
            </dl>

          </Card>

          <Card>
            <CardHeader
              title="Contatos"
              kicker={`${contacts.length} ${contacts.length === 1 ? "pessoa" : "pessoas"}`}
              action={
                <div className="flex items-center gap-1">
                  {contacts.length > 4 && (
                    <button type="button" onClick={() => setTab("contatos")} className="px-1.5 text-[11.5px] font-semibold text-navy-3 hover:text-brand">
                      Ver todos
                    </button>
                  )}
                  <Button hidden={archived} aria-label="Adicionar contato" size="xs" variant="ghost" onClick={() => open({ kind: "contact", companyId: company.id })}>
                    <UserPlus size={13} />
                  </Button>
                </div>
              }
            />
            <ul className="px-4 py-2">
              {contacts.length === 0 && (
                <li className="py-2 text-[12px] text-muted">Nenhum contato cadastrado.</li>
              )}
              {contacts.slice(0, 4).map((c) => (
                <li key={c.id} className="flex items-center gap-2 py-1.5 text-[12.5px]">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-soft text-[11px] font-bold text-navy-3">{c.nome[0]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{c.nome}</span>
                    <span className="block truncate text-[11.5px] text-muted">{c.cargo}</span>
                  </span>
                  <Badge tone={c.papel === "Decisor" ? "navy" : "outline"}>{papelRotulo(c.papel)}</Badge>
                  {!archived && c.whatsapp && (
                    <button
                      type="button"
                      onClick={() => startConversation(c)}
                      aria-label={`Conversar com ${c.nome}`}
                      title={`Conversar com ${c.nome} no WhatsApp`}
                      className="grid size-7 shrink-0 place-items-center rounded-full text-ok hover:bg-ok/10"
                    >
                      <MessageCircle size={14} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-4 text-[12.5px]">
            <div className="mb-2 text-[13.5px] font-medium text-ink">Resumo da conta</div>
            <dl className="space-y-1.5">
              {deal && (
                <div className="flex justify-between">
                  <dt className="text-muted">Negócio aberto</dt>
                  <dd className="font-semibold text-ink">{deal.valor ? money(deal.valor) : "sem valor"}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted">Última interação</dt>
                <dd className="font-medium">{(() => { const l = lastInteractionAt(s, company.id); return l ? fmtAgo(l) : "—"; })()}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Atividades abertas</dt>
                <dd className="font-medium">{pending.length}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Compras realizadas</dt>
                <dd className="font-medium">{wins.length}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Receita registrada</dt>
                <dd className="font-medium text-ok">{money(wins.reduce((a, d) => a + (d.valorRealizado ?? d.valor ?? 0), 0))}</dd>
              </div>
            </dl>
          </Card>
        </aside>
      </div>
    </div>
  );
}

export default function EmpresaPage() {
  return (
    <Suspense>
      <EmpresaView />
    </Suspense>
  );
}
