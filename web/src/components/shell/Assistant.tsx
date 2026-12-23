"use client";

import { ArrowUpRight, Check, LoaderCircle, Send, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Drawer } from "@/components/ui/overlay";
import { ASSISTANT_SUGGESTIONS, assistantAnswer, type AssistantAnswer } from "@/lib/ai";
import { systemContext } from "@/lib/ai-context";
import { isManager } from "@/lib/constants";
import { fetchOrcamento } from "@/lib/orcamento-client";
import { refreshCrm, useCurrentUser, useStore } from "@/lib/store";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";
import { aiAssistant, confirmAssistantAction } from "@/server/ai/actions";
import { AssistantBlocks } from "./AssistantBlocks";

interface Msg {
  id: number;
  from: "user" | "ia";
  text: string;
  answer?: AssistantAnswer;
}

/** "Pergunte à Tawper IA": modelo configurado com a base visível; regras locais se o modelo falhar. */
export function AssistantPanel() {
  const { assistantOpen, setAssistant } = useUI();
  const user = useCurrentUser();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, busy]);

  if (!assistantOpen) return null;

  const ask = (q: string) => {
    if (!q.trim() || busy) return;
    seq.current += 1;
    const userMsgId = seq.current;
    setMsgs((m) => [...m, { id: userMsgId, from: "user", text: q }]);
    setText("");
    setBusy(true);
    const history = msgs
      .slice(-6)
      .map((m) => ({ role: (m.from === "user" ? "user" : "assistant") as "user" | "assistant", content: m.text }));
    void (async () => {
      const gestor = isManager(user);
      // Sem o orçamento a IA responde o resto e avisa que não conseguiu ler os custos.
      const orcamento = gestor ? await fetchOrcamento().catch(() => undefined) : undefined;
      const state = { ...useStore.getState(), orcamento };
      const fallback = assistantAnswer(state, user, q);
      const allowedCompanyIds = state.companies.filter((c) => gestor || c.ownerId === user.id).map((c) => c.id);
      const permitidas = new Set(allowedCompanyIds);
      let answer = fallback;
      try {
        answer = await aiAssistant({
          question: q,
          history,
          actorId: user.id,
          sistema: systemContext(state, user, undefined, q),
          fallback,
          allowedCompanyIds,
          escopo: {
            gestor,
            telefones: state.contacts.filter((c) => permitidas.has(c.companyId) && c.whatsapp).map((c) => c.whatsapp!),
          },
        });
      } catch {
        answer = fallback;
      }
      if (userMsgId !== seq.current) return;
      seq.current += 1;
      setMsgs((m) => [...m, { id: seq.current, from: "ia", text: answer.texto, answer }]);
      setBusy(false);
    })();
  };

  const confirmAction = (messageId: number, answer: AssistantAnswer) => {
    if (!answer.acao || actionBusy) return;
    const action = answer.acao;
    setActionBusy(action.id);
    void (async () => {
      try {
        const result = await confirmAssistantAction({ actorId: user.id, action });
        setMsgs((current) => {
          const updated = current.map((message) => message.id === messageId && message.answer
            ? { ...message, answer: { ...message.answer, acao: result.action } }
            : message);
          seq.current += 1;
          return [...updated, { id: seq.current, from: "ia" as const, text: result.message }];
        });
        if (result.ok) await refreshCrm().catch(() => false);
      } catch {
        seq.current += 1;
        setMsgs((current) => [...current, { id: seq.current, from: "ia", text: "Não consegui confirmar a ação agora. Nada foi alterado; tente novamente." }]);
      } finally {
        setActionBusy(null);
      }
    })();
  };

  return (
    <Drawer onClose={() => setAssistant(false)} title="Pergunte à Tawper IA" kicker="Assistente · dados reais do sistema" width={440}>
      <div className="flex h-full flex-col">
        <div className="flex-1 space-y-3 px-5 py-4">
          {msgs.length === 0 && (
            <div className="rounded-[8px] border border-line bg-soft/40 p-4">
              <div className="flex items-center gap-2 text-[13.5px] font-medium text-ink">
                <Sparkles size={15} className="text-ai" /> Olá, {user.short}.
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                Leio a base inteira do Tawper OS: cadastro, funil, tarefas, orçamentos, histórico, linha de produtos (só nomes) e WhatsApp. Se o dado não estiver registrado, eu digo. {user.role === "vendedor" ? "Você vê apenas a sua carteira." : "Você vê a operação inteira."}
              </p>
            </div>
          )}
          {msgs.map((m) => (
            <div key={m.id} className={cn("flex", m.from === "user" ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[88%] rounded-[8px] px-3 py-2 text-[13px] leading-relaxed", m.from === "user" ? "bg-navy text-white" : "border border-line bg-white text-ink")}>
                {m.from === "ia" && (
                  <div className="mb-1 flex items-center gap-1 text-[11px] text-ai">
                    <Sparkles size={11} /> Tawper IA
                  </div>
                )}
                <p className="whitespace-pre-line">{m.text}</p>
                {m.answer?.blocos && m.answer.blocos.length > 0 && <AssistantBlocks blocks={m.answer.blocos} onNavigate={() => setAssistant(false)} />}
                {m.answer?.itens && m.answer.itens.length > 0 && (
                  <ul className="mt-2 divide-y divide-line/70 overflow-hidden rounded-[6px] border border-line bg-white">
                    {m.answer.itens.slice(0, 12).map((it) => (
                      <li key={it.label + it.meta}>
                        <Link href={it.href} onClick={() => setAssistant(false)} className="flex items-start gap-2 px-2.5 py-2 hover:bg-soft">
                          <span className="min-w-0 flex-1">
                            <span className="block text-[12.5px] font-semibold text-ink">{it.label}</span>
                            {it.meta && <span className="block text-[11.5px] text-muted">{it.meta}</span>}
                          </span>
                          <ArrowUpRight size={13} className="mt-0.5 text-muted" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
                {m.answer?.acao?.status === "awaiting_confirmation" && (
                  <div className="mt-3 rounded-[7px] border border-ai/25 bg-ai/5 p-3">
                    <p className="text-[12.5px] font-semibold text-navy">{m.answer.acao.title}</p>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-muted">Revise a descrição acima. O banco só será alterado depois da sua confirmação.</p>
                    <button
                      type="button"
                      disabled={Boolean(actionBusy)}
                      onClick={() => confirmAction(m.id, m.answer!)}
                      className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-[5px] bg-ai px-3 text-[11.5px] font-semibold text-white disabled:opacity-60"
                    >
                      {actionBusy === m.answer.acao.id ? <LoaderCircle size={13} className="animate-spin" /> : <Check size={13} />}
                      {m.answer.acao.confirmationText ?? "Confirmar ação"}
                    </button>
                  </div>
                )}
                {m.answer?.acao?.status === "executed" && <p className="mt-2 text-[11.5px] font-semibold text-emerald-700">Ação confirmada e gravada no CRM.</p>}
                {m.answer?.acao?.status === "failed" && <p className="mt-2 text-[11.5px] font-semibold text-brand">A ação não foi gravada.</p>}
              </div>
            </div>
          ))}
          {busy && (
            <div className="flex items-center gap-2 text-[12.5px] text-ai">
              <Sparkles size={13} className="animate-pulse" /> lendo a base da Tawper
              <span className="flex gap-1">
                {[0, 1, 2].map((d) => (
                  <span key={d} className="size-1.5 rounded-full bg-ai animate-pulse-dot" style={{ animationDelay: `${d * 0.18}s` }} />
                ))}
              </span>
            </div>
          )}
          <div ref={endRef} />
        </div>
        <div className="sticky bottom-0 border-t border-line bg-white px-4 py-3">
          <div className="no-scrollbar mb-2 flex gap-1.5 overflow-x-auto">
            {ASSISTANT_SUGGESTIONS.map((s) => (
              <button key={s} type="button" onClick={() => ask(s)} className="shrink-0 rounded-full border border-line px-2.5 py-1 text-[11.5px] text-navy-3 hover:border-ai hover:text-ai">
                {s}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(text);
            }}
            className="flex gap-2"
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Pergunte qualquer coisa sobre a Tawper…"
              className="h-10 flex-1 rounded-[5px] border border-line px-3 text-[13px] outline-none focus:border-ai"
            />
            <button type="submit" className="grid size-10 place-items-center rounded-[5px] bg-ai text-white hover:bg-[#23488f]" aria-label="Enviar">
              <Send size={16} />
            </button>
          </form>
        </div>
      </div>
    </Drawer>
  );
}
