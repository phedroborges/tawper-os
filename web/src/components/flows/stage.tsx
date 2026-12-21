"use client";

import { AlertTriangle, ArrowRight, Check, CircleCheck, Eye, FileText, Pause, PartyPopper, Trophy, XCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AIBadge } from "@/components/ai/ai";
import { Modal } from "@/components/ui/overlay";
import { Badge, Button, Checkbox, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { FUNNELS, getStage, saleLabel, MARCAS, MOTIVOS_ESPERA, MOTIVOS_PERDA, PAPEIS, PAPEL_GUIA, influenciaDoPapel, PRENSAS, RAMOS, stageIndex, type Criterion } from "@/lib/constants";
import { addDays, fmtDateShort, fmtDue, fromInputDate, rel, relUtil, toInputDate } from "@/lib/dates";
import { criterionMet, daysInStage, pendingOf } from "@/lib/selectors";
import { runWithoutAutoAdvance, saveCompanyCadastro, useStore, warnNoBack, type ActivityDraft } from "@/lib/store";
import type { Company, Contact, Papel, Potencial, Prensa } from "@/lib/types";
import { formatWhatsApp, isValidWhatsApp, storedWhatsApp } from "@/lib/br-ids";
import { useUI } from "@/lib/ui-store";
import { useAction } from "@/lib/use-action";
import { cn, money, quoteTotals } from "@/lib/utils";

/** Mudança de etapa validada (RN-03), com tarefas da nova etapa e próximo passo obrigatório (RN-01). */
export function MoveStageModal({ dealId, toStageId, preChecks, nota: initialNota }: { dealId: string; toStageId?: string; preChecks?: Record<string, boolean>; nota?: string }) {
  const s = useStore();
  const { close, open, toast } = useUI();
  const deal = s.deals.find((d) => d.id === dealId);
  const company = s.companies.find((c) => c.id === deal?.companyId);
  const stages = deal ? FUNNELS[deal.funnel].stages : [];
  const move = useAction();
  const curIdx = deal ? stageIndex(deal.funnel, deal.stageId) : 0;
  const [target, setTarget] = useState(() => {
    if (toStageId && deal && stageIndex(deal.funnel, toStageId) === curIdx + 1) return toStageId;
    return stages[curIdx + 1]?.id ?? "";
  });
  const [checks, setChecks] = useState<Record<string, boolean>>({ ...(preChecks ?? {}) });
  const [fields, setFields] = useState<Partial<Company>>({});
  const [newContact, setNewContact] = useState<{ nome: string; cargo: string; papel: Papel; whatsapp: string }>({ nome: "", cargo: "", papel: "Técnico", whatsapp: "" });
  const [nota, setNota] = useState(initialNota ?? "");
  const [tasksSel, setTasksSel] = useState<Record<number, boolean>>({ 0: true });

  useEffect(() => {
    if (!toStageId) return;
    const current = useStore.getState().deals.find((d) => d.id === dealId);
    if (!current) return;
    if (stageIndex(current.funnel, toStageId) < stageIndex(current.funnel, current.stageId)) {
      warnNoBack(current.id);
      close();
    }
  }, [dealId, toStageId, close]);

  const targetStage = deal && target ? getStage(deal.funnel, target) : undefined;
  const targetIdx = deal && target ? stageIndex(deal.funnel, target) : 0;
  const curStage = deal ? getStage(deal.funnel, deal.stageId) : undefined;

  const effectiveDeal = deal ? { ...deal, checklist: { ...deal.checklist, ...checks } } : undefined;
  const effectiveCompany = company ? ({ ...company, ...fields } as Company) : undefined;
  const contactsEff =
    company && newContact.nome.trim()
      ? [...s.contacts, { id: "tmp", companyId: company.id, nome: newContact.nome, cargo: newContact.cargo, papel: newContact.papel, influencia: influenciaDoPapel(newContact.papel), canal: "WhatsApp", autorizaContato: true, ativo: true } as Contact]
      : s.contacts;

  if (!deal || !company || !curStage || !effectiveDeal || !effectiveCompany) return null;

  const dataEff = { ...s, contacts: contactsEff };
  const criteria = curStage.criterios;
  const status = criteria.map((c) => ({ c, ok: criterionMet(dataEff, effectiveDeal, effectiveCompany, c) }));
  const missing = status.filter((x) => !x.ok);
  const hasPending = pendingOf(s, company.id).length > 0;
  const tasks = targetStage?.tarefas ?? [];
  const selectedTasks = tasks.filter((_, i) => tasksSel[i]);
  const needsNext = !hasPending && selectedTasks.length === 0 && !targetStage?.terminal;
  const canConfirm = Boolean(targetStage && !targetStage.terminal && targetIdx === curIdx + 1 && missing.length === 0 && !needsNext);

  const confirm = async () => {
    if (!targetStage || !canConfirm) return;
    if (newContact.nome.trim() && newContact.whatsapp.trim() && !isValidWhatsApp(newContact.whatsapp)) {
      toast("WhatsApp inválido", { sub: "Use um celular brasileiro com DDD, no formato (64) 99999-9999.", tone: "warn" });
      return;
    }
    const patch = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined && v !== ""));
    const tarefas: ActivityDraft[] = selectedTasks.map((t, i) => ({ companyId: company.id, dealId: deal.id, titulo: t.titulo, tipo: t.tipo, dueAt: relUtil(t.prazoDias, 9 + i), ownerId: deal.ownerId, origem: "regra" }));
    const contact = newContact.nome.trim() ? { companyId: company.id, nome: newContact.nome, cargo: newContact.cargo, papel: newContact.papel, influencia: influenciaDoPapel(newContact.papel), whatsapp: storedWhatsApp(newContact.whatsapp), canal: "WhatsApp" as const, autorizaContato: true, ativo: true } : undefined;
    if (contact || Object.keys(patch).length) {
      if (process.env.NEXT_PUBLIC_TAWPER_USE_SUPABASE === "true") {
        await saveCompanyCadastro(company.id, patch, contact, false);
      } else {
        runWithoutAutoAdvance(() => {
          if (Object.keys(patch).length) s.updateCompany(company.id, patch);
          if (contact) s.addContact(contact);
        });
      }
      setFields({});
      setNewContact({ nome:"", cargo:"", papel:"Técnico", whatsapp:"" });
    }
    await s.moveDeal(deal.id, targetStage.id, { checks, tarefas, nota: nota.trim() || undefined });
    const extra = await s.autoAdvanceDeal(deal.id, { ignoreHold: true }).catch(() => {
      toast("Primeira etapa salva", { tone: "warn", sub: "Verifique os critérios antes de avançar novamente." });
      return 0;
    });
    const fresh = useStore.getState().deals.find((d) => d.id === deal.id);
    const landed = fresh ? getStage(fresh.funnel, fresh.stageId) : targetStage;
    toast(`Etapa alterada para ${landed.nome}`, {
      sub:
        extra > 0
          ? "Etapas já cumpridas foram avançadas automaticamente"
          : tarefas.length
            ? `${tarefas.length} tarefa(s) criada(s) pela regra da etapa`
            : `Tempo em ${curStage.nome} registrado`,
    });
    close();
  };

  const setField = <K extends keyof Company>(k: K, v: Company[K]) => setFields((f) => ({ ...f, [k]: v }));

  const renderFix = (c: Criterion) => {
    if (c.kind === "check")
      return <Checkbox checked={Boolean(checks[c.id])} onChange={(v) => setChecks((x) => ({ ...x, [c.id]: v }))} label="Marcar como cumprido" />;
    if (c.kind === "contact")
      return (
        <div className="grid gap-2 sm:grid-cols-4">
          <Input placeholder="Nome" value={newContact.nome} onChange={(e) => setNewContact({ ...newContact, nome: e.target.value })} />
          <Input placeholder="Cargo" value={newContact.cargo} onChange={(e) => setNewContact({ ...newContact, cargo: e.target.value })} />
          <Select value={newContact.papel} onChange={(e) => setNewContact({ ...newContact, papel: e.target.value as Papel })}>
            {PAPEIS.map((p) => (
              <option key={p} value={p}>{PAPEL_GUIA[p].rotulo}</option>
            ))}
          </Select>
          <Input placeholder="(64) 99999-9999" inputMode="tel" autoComplete="off" maxLength={15} value={newContact.whatsapp} onChange={(e) => setNewContact({ ...newContact, whatsapp: formatWhatsApp(e.target.value) })} />
        </div>
      );
    if (c.kind === "quote")
      return (
        <Button size="xs" variant="dark" onClick={() => { close(); window.location.href = `/propostas?empresa=${deal.companyId}`; }}>
          <FileText size={13} /> Gerar proposta comercial
        </Button>
      );
    switch (c.field) {
      case "cidade":
        return (
          <div className="grid grid-cols-[1fr_90px] gap-2">
            <Input placeholder="Cidade" value={fields.cidade ?? company.cidade ?? ""} onChange={(e) => setField("cidade", e.target.value)} />
            <Input
              placeholder="UF"
              maxLength={2}
              value={fields.uf ?? company.uf ?? ""}
              onChange={(e) => setField("uf", e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2))}
            />
          </div>
        );
      case "regiao":
        return <div className="text-[12.5px] text-muted">A região sai da UF. Preencha cidade e UF acima.</div>;
      case "ramo":
        return (
          <Select value={fields.ramo ?? ""} onChange={(e) => setField("ramo", e.target.value)}>
            <option value="">Selecione…</option>
            {RAMOS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
        );
      case "colhedoras":
        return <Input type="number" min={1} placeholder="Ex.: 14" value={fields.colhedoras ?? ""} onChange={(e) => setField("colhedoras", e.target.value ? Number(e.target.value) : undefined)} />;
      case "prensa":
        return (
          <Select value={fields.prensa ?? ""} onChange={(e) => setField("prensa", (e.target.value || undefined) as Prensa)}>
            <option value="">Selecione…</option>
            {PRENSAS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
        );
      case "marcaAtual":
        return (
          <Select value={fields.marcaAtual ?? ""} onChange={(e) => setField("marcaAtual", e.target.value)}>
            <option value="">Selecione…</option>
            {MARCAS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
        );
      case "potencial":
        return (
          <Select value={fields.potencial ?? ""} onChange={(e) => setField("potencial", (e.target.value || undefined) as Potencial)}>
            <option value="">Selecione…</option>
            <option>Alto</option>
            <option>Médio</option>
            <option>Baixo</option>
          </Select>
        );
      default:
        return null;
    }
  };

  return (
    <Modal
      onClose={close}
      size="lg"
      kicker={`${company.nome} · ${FUNNELS[deal.funnel].nome}`}
      title={
        <span className="inline-flex flex-wrap items-center gap-2">
          Mover de <Badge tone="neutral">{curStage.nome}</Badge> <ArrowRight size={16} /> para
        </span>
      }
      icon={<ArrowRight size={18} />}
      footer={
        targetStage?.terminal ? (
          <>
            <Button variant="ghost" onClick={close}>
              Cancelar
            </Button>
            <Button variant="success" onClick={() => { close(); setTimeout(() => open({ kind: "win", dealId: deal.id }), 100); }}>
              <Trophy size={15} /> Registrar venda
            </Button>
          </>
        ) : (
          <>
            <span className="mr-auto text-[12px] text-muted">
              {missing.length
                ? `${missing.length} critério(s) pendente(s)`
                : needsNext
                  ? "Defina o próximo passo"
                  : "Tudo certo para avançar"}
            </span>
            <Button variant="ghost" onClick={close}>
              Cancelar
            </Button>
            {move.error && <span role="alert" className="text-sm text-brand">{move.error}</span>}
            <Button variant="primary" onClick={() => void move.run(confirm)} disabled={!canConfirm || move.busy}>
              <Check size={15} /> Confirmar mudança
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
          {stages.map((st, i) => (
            <button
              key={st.id}
              type="button"
              disabled={i === curIdx || i > curIdx + 1 || move.busy}
              onClick={() => {
                if (i < curIdx) {
                  warnNoBack(deal.id);
                  return;
                }
                setTarget(st.id);
              }}
              className={cn(
                "rounded-[6px] border px-2.5 py-1.5 text-[12.5px] whitespace-nowrap transition",
                i < curIdx && "border-line bg-soft text-muted/60 hover:border-warn/50",
                i === curIdx && "cursor-default border-dashed border-line text-muted",
                st.id === target && "border-navy bg-navy text-white",
                st.id !== target && i > curIdx && "border-line bg-white text-muted hover:text-ink",
              )}
              title={i < curIdx ? "Não é possível voltar etapa" : i > curIdx + 1 ? "Valide os critérios das etapas anteriores" : undefined}
            >
              {i + 1}. {st.nome}
            </button>
          ))}
        </div>

        {targetStage?.terminal ? (
          <div className="rounded-[6px] border border-ok/30 bg-ok-soft/60 p-4 text-[13px] text-ink">
            <div className="flex items-center gap-2 font-semibold text-ok">
              <Trophy size={16} /> {targetStage.nome} encerra a oportunidade como ganha.
            </div>
            <p className="mt-1 text-ink/75">Use “Registrar venda” para informar o valor. O sistema cria o pós-venda e o ciclo de recorrência automaticamente.</p>
          </div>
        ) : (
          <>
            <div className="rounded-[6px] border border-line">
              <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
                <div className="text-[13px] font-medium text-ink">Para sair de {curStage.nome}</div>
                <span className={cn("text-[12px]", missing.length ? "text-warn" : "text-ok")}>{missing.length ? `faltam ${missing.length}` : "tudo certo"}</span>
              </div>
              {status.length === 0 && <div className="px-3.5 py-3 text-[12.5px] text-muted">Esta etapa não possui critérios mínimos de saída.</div>}
              <ul>
                {status.map(({ c, ok }) => (
                  <li key={c.id} className="border-b border-line/70 px-3.5 py-2.5 last:border-b-0">
                    <div className="flex items-center gap-2 text-[13px]">
                      {ok ? <CircleCheck size={16} className="text-ok" /> : <AlertTriangle size={16} className="text-warn" />}
                      <span className={cn("font-medium", ok ? "text-ink" : "text-ink")}>{c.label}</span>
                      {c.hint && <span className="text-[11.5px] text-muted">({c.hint})</span>}
                      {ok && preChecks?.[c.id] && <AIBadge label="reconhecido pela IA" />}
                    </div>
                    {(!ok || (c.kind === "check" && checks[c.id] && !deal.checklist[c.id])) && <div className="mt-2 pl-6">{renderFix(c)}</div>}
                  </li>
                ))}
              </ul>
            </div>

            {targetStage && (
              <div className="rounded-[6px] border border-line">
                <div className="border-b border-line px-3.5 py-2.5">
                  <div className="text-[13px] font-medium text-ink">Ao entrar em {targetStage.nome}</div>
                  <div className="text-[12.5px] text-ink/75">
                    {targetStage.objetivo} Limite de permanência: <b>{targetStage.limiteDias} dias</b>.
                  </div>
                </div>
                <div className="space-y-2 px-3.5 py-3">
                  {tasks.map((t, i) => (
                    <Checkbox
                      key={t.titulo}
                      checked={Boolean(tasksSel[i])}
                      onChange={(v) => setTasksSel((x) => ({ ...x, [i]: v }))}
                      label={t.titulo}
                      sub={`${t.tipo} · vence ${fmtDue(relUtil(t.prazoDias))} · criada pela regra da etapa`}
                    />
                  ))}
                  {needsNext && (
                    <div className="flex items-center gap-2 rounded-[4px] bg-brand-soft px-2.5 py-1.5 text-[12px] text-brand">
                      <AlertTriangle size={13} /> A conta ficaria sem próximo passo. Mantenha ao menos uma tarefa.
                    </div>
                  )}
                  {hasPending && <div className="text-[11.5px] text-muted">A conta já possui {pendingOf(s, company.id).length} atividade(s) aberta(s).</div>}
                </div>
              </div>
            )}
            <Field label="Observação" hint="opcional">
              <Input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ex.: apresentação feita com a manutenção" />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}

/** Consulta a etapa atual sem mover o card. */
export function ViewStageModal({ dealId }: { dealId: string }) {
  const s = useStore();
  const { close, open } = useUI();
  const deal = s.deals.find((d) => d.id === dealId);
  const company = s.companies.find((c) => c.id === deal?.companyId);
  if (!deal || !company) return null;
  const stage = getStage(deal.funnel, deal.stageId);
  const status = stage.criterios.map((c) => ({ c, ok: criterionMet(s, deal, company, c) }));
  const missing = status.filter((x) => !x.ok);
  const days = daysInStage(deal);
  const pending = pendingOf(s, company.id);

  return (
    <Modal
      onClose={close}
      size="md"
      kicker={`${company.nome} · ${FUNNELS[deal.funnel].nome}`}
      title={stage.nome}
      icon={<Eye size={18} />}
      footer={
        <>
          <span className="mr-auto text-[12px] text-muted">
            {missing.length ? `${missing.length} critério(s) pendente(s) para sair` : stage.criterios.length ? "Critérios de saída cumpridos" : "Esta etapa não possui critérios mínimos"}
          </span>
          <Button variant="ghost" onClick={close}>
            Fechar
          </Button>
          {deal.status === "aberta" && !stage.terminal && (
            <Button
              variant="primary"
              onClick={() => {
                close();
                setTimeout(() => open({ kind: "move", dealId: deal.id }), 100);
              }}
            >
              Mover etapa
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-[6px] border border-line px-3.5 py-3 text-[13px] text-ink/80">
          <p>{stage.objetivo}</p>
          <p className="mt-1.5 text-[12.5px] text-muted">
            Permanência: <b className="text-ink">{days} de {stage.limiteDias} dias</b>
            {days > stage.limiteDias ? " · acima do limite" : ""}.
          </p>
        </div>

        <div className="rounded-[6px] border border-line">
          <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
            <div className="text-[13px] font-medium text-ink">Para sair de {stage.nome}</div>
            <span className={cn("text-[12px]", missing.length ? "text-warn" : "text-ok")}>{missing.length ? `faltam ${missing.length}` : "tudo certo"}</span>
          </div>
          {status.length === 0 && <div className="px-3.5 py-3 text-[12.5px] text-muted">Esta etapa não possui critérios mínimos de saída.</div>}
          <ul>
            {status.map(({ c, ok }) => (
              <li key={c.id} className="flex items-center gap-2 border-b border-line/70 px-3.5 py-2.5 last:border-b-0 text-[13px]">
                {ok ? <CircleCheck size={16} className="text-ok" /> : <AlertTriangle size={16} className="text-warn" />}
                <span className="font-medium text-ink">{c.label}</span>
                {c.hint && <span className="text-[11.5px] text-muted">({c.hint})</span>}
              </li>
            ))}
          </ul>
        </div>

        {stage.tarefas.length > 0 && (
          <div className="rounded-[6px] border border-line">
            <div className="border-b border-line px-3.5 py-2.5 text-[13px] font-medium text-ink">Tarefas da etapa</div>
            <ul className="divide-y divide-line/70">
              {stage.tarefas.map((t) => (
                <li key={t.titulo} className="px-3.5 py-2.5 text-[13px] text-ink">
                  {t.titulo}
                  <div className="text-[11.5px] text-muted">
                    {t.tipo} · prazo {t.prazoDias} dia{t.prazoDias === 1 ? "" : "s"}
                  </div>
                </li>
              ))}
            </ul>
            {pending.length > 0 && <div className="border-t border-line px-3.5 py-2 text-[11.5px] text-muted">A conta já possui {pending.length} atividade(s) aberta(s).</div>}
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Venda ganha → recorrência automática (RN-07). */
export function WinDealModal({ dealId }: { dealId: string }) {
  const s = useStore();
  const { close } = useUI();
  const deal = s.deals.find((d) => d.id === dealId);
  const company = s.companies.find((c) => c.id === deal?.companyId);
  const quote = s.quotes.filter((q) => q.dealId === dealId && (q.status === "enviado" || q.status === "aceito")).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const initial = quote ? Math.round(quoteTotals(quote.itens, quote.desconto).total) : deal?.valor ?? 0;
  const [valor, setValor] = useState(String(initial || ""));
  const [obs, setObs] = useState("");
  const [done, setDone] = useState<{ posVendaDue: string } | null>(null);
  const action = useAction();
  if (!deal || !company) return null;
  const isFirst = deal.funnel === "aquisicao";
  const ciclo = isFirst ? 1 : deal.ciclo + 1;

  const confirm = () => {
    const v = Number(valor) || 0;
    void action.run(async () => {
      await s.winDeal(deal.id, { valor: v, obs: obs || (quote ? `Pedido referente ao orçamento ${quote.numero}.` : undefined) });
      setDone({ posVendaDue: rel(5, 10) });
    });
  };

  if (done)
    return (
      <Modal
        onClose={close}
        size="md"
        kicker={`${saleLabel(deal)} registrada`}
        title={`${company.nome} — ${money(Number(valor))}`}
        icon={<PartyPopper size={18} />}
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              Fechar
            </Button>
            <Link href={`/empresas/${company.id}`} onClick={close} className="inline-flex h-9.5 items-center gap-2 rounded-[5px] bg-navy px-4 text-[13px] font-semibold text-white hover:bg-navy-2">
              Ver a conta <ArrowRight size={14} />
            </Link>
          </>
        }
      >
        <div className="rounded-[8px] border border-ok/25 bg-ok-soft/50 p-4">
          <div className="text-[16px] font-medium text-ink">A jornada não termina na venda.</div>
          <p className="mt-1 text-[13px] text-muted">O sistema já preparou o ciclo de recorrência desta conta.</p>
        </div>
        <ul className="mt-4 space-y-2.5">
          {[
            `Venda registrada: ${money(Number(valor))}`,
            quote ? `Orçamento ${quote.numero} marcado como aceito` : "Oportunidade encerrada como ganha",
            isFirst ? "Cliente passou para o funil de Recorrência, em Pós-venda" : `Cliente voltou para o Pós-venda · ciclo ${ciclo}`,
            "A venda fica registrada na coluna Vendas do funil",
            `Pós-venda agendado para ${fmtDateShort(done.posVendaDue)} (confirmar entrega e aplicação)`,
            "Venda, histórico e auditoria gravados no banco",
          ].map((t) => (
            <li key={t} className="flex items-start gap-2.5 text-[13px] text-ink">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-ok text-white">
                <Check size={12} strokeWidth={3} />
              </span>
              {t}
            </li>
          ))}
        </ul>
      </Modal>
    );

  return (
    <Modal
      onClose={close}
      kicker={`Registrar venda · ${saleLabel(deal)}`}
      title={company.nome}
      icon={<Trophy size={18} />}
      footer={
        <>
          {action.error && <span className="mr-auto text-[12.5px] font-medium text-brand">{action.error}</span>}
          <Button variant="ghost" onClick={close}>
            Cancelar
          </Button>
          <Button variant="success" onClick={confirm} disabled={!Number(valor) || action.busy}>
            <Trophy size={15} /> {action.busy ? "Salvando…" : "Confirmar venda"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Valor realizado (R$)" required>
            <Input type="number" value={valor} onChange={(e) => setValor(e.target.value)} className="text-[16px] font-bold" />
          </Field>
          <Field label="Data">
            <Input value={new Date().toLocaleDateString("pt-BR")} disabled />
          </Field>
        </div>
        {quote && (
          <div className="flex items-center gap-2 rounded-[5px] bg-soft px-3 py-2 text-[12.5px] text-navy-3">
            <FileText size={14} /> Baseado no orçamento {quote.numero} · {quote.itens.length} itens · {quote.condicao}
          </div>
        )}
        <Field label="Observação" hint="opcional">
          <Textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} placeholder="Ex.: PC 45021 recebido por e-mail" />
        </Field>
        <div className="rounded-[6px] border border-ok/25 bg-ok-soft/50 p-3.5">
          <div className="label mb-1.5 text-ok">O que o sistema faz ao confirmar</div>
          <ul className="square-list space-y-1 text-[12.5px] text-ink/80">
            <li>Encerra a oportunidade como ganha e registra tempo e autor.</li>
            <li>Cria a oportunidade de Recorrência (ciclo {ciclo}) em Pós-venda.</li>
            <li>Agenda o pós-venda para {fmtDateShort(rel(5))}.</li>
            <li>Registra a previsão de recompra sugerida pela IA.</li>
          </ul>
        </div>
      </div>
    </Modal>
  );
}

/** Perda explícita com motivo padronizado (RN-06). */
export function LoseDealModal({ dealId }: { dealId: string }) {
  const s = useStore();
  const { close, toast } = useUI();
  const deal = s.deals.find((d) => d.id === dealId);
  const company = s.companies.find((c) => c.id === deal?.companyId);
  const [motivo, setMotivo] = useState("");
  const [obs, setObs] = useState("");
  const action = useAction();
  if (!deal || !company) return null;
  const confirm = () => {
    void action.run(async () => {
      await s.loseDeal(deal.id, { motivo, obs });
      toast("Oportunidade encerrada como perdida", { tone: "warn", sub: `Motivo: ${motivo}` });
      close();
    });
  };
  return (
    <Modal
      onClose={close}
      size="sm"
      kicker="Encerrar como perdida"
      title={company.nome}
      icon={<XCircle size={18} />}
      footer={
        <>
          {action.error && <span className="mr-auto text-[12.5px] font-medium text-brand">{action.error}</span>}
          <Button variant="ghost" onClick={close}>
            Cancelar
          </Button>
          <Button variant="danger" onClick={confirm} disabled={!motivo || action.busy}>
            {action.busy ? "Salvando…" : "Confirmar perda"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Motivo padronizado" required>
          <Select value={motivo} onChange={(e) => setMotivo(e.target.value)}>
            <option value="">Selecione…</option>
            {MOTIVOS_PERDA.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Select>
        </Field>
        <Field label="Observação" hint="opcional">
          <Textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} />
        </Field>
        {deal.funnel === "recorrencia" && <p className="text-[12px] text-muted">Por ser um cliente recorrente, o sistema cria um plano de recuperação em Relacionamento.</p>}
      </div>
    </Modal>
  );
}

/** Espera controlada (RN-05). */
export function StandbyModal({ companyId }: { companyId: string }) {
  const s = useStore();
  const { close, toast } = useUI();
  const company = s.companies.find((c) => c.id === companyId);
  const [motivo, setMotivo] = useState("");
  const [condicao, setCondicao] = useState("");
  const [reav, setReav] = useState(toInputDate(addDays(new Date(), 30).toISOString()));
  const [resp, setResp] = useState(company?.ownerId ?? "");
  const action = useAction();
  if (!company) return null;
  const confirm = () => {
    void action.run(async () => {
      await s.setStandby(company.id, { motivo, condicao, reavaliacao: fromInputDate(reav, 9), responsavelId: resp });
      toast("Conta colocada em espera", { tone: "warn", sub: `Reavaliação em ${fmtDateShort(fromInputDate(reav))}` });
      close();
    });
  };
  return (
    <Modal
      onClose={close}
      kicker="Espera controlada"
      title={company.nome}
      icon={<Pause size={18} />}
      footer={
        <>
          {action.error && <span className="mr-auto text-[12.5px] font-medium text-brand">{action.error}</span>}
          <Button variant="ghost" onClick={close}>
            Cancelar
          </Button>
          <Button variant="dark" onClick={confirm} disabled={!motivo || !condicao.trim() || !reav || action.busy}>
            {action.busy ? "Salvando…" : "Colocar em espera"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-[12.5px] text-muted">“Stand by” não é uma etapa solta: exige motivo, condição de retomada, responsável e data de reavaliação. O sistema cria a tarefa de reavaliação automaticamente.</p>
        <Field label="Motivo" required>
          <Select value={motivo} onChange={(e) => setMotivo(e.target.value)}>
            <option value="">Selecione…</option>
            {MOTIVOS_ESPERA.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Select>
        </Field>
        <Field label="Condição de retomada" required>
          <Input value={condicao} onChange={(e) => setCondicao(e.target.value)} placeholder="Ex.: liberação do orçamento 2027" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Reavaliar em" required>
            <Input type="date" value={reav} onChange={(e) => setReav(e.target.value)} />
          </Field>
          <Field label="Responsável">
            <Select value={resp} onChange={(e) => setResp(e.target.value)}>
              {s.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.short}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}
