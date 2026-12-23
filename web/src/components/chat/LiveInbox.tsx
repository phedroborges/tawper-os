"use client";

import { ArrowLeft, Bot, Ellipsis, MessageCircle, Search, Trash2, UserRound, UserRoundCog } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { ClientPanel } from "@/components/chat/ClientPanel";
import { ContactNotes } from "@/components/chat/ContactNotes";
import { SellerPanel } from "@/components/chat/SellerPanel";
import { MenuItem, Popover } from "@/components/ui/overlay";
import { Button, Empty } from "@/components/ui/primitives";
import { canonicalWhatsApp, formatWhatsApp, normalizeWhatsApp } from "@/lib/br-ids";
import { phoneKey } from "@/lib/contact-match";
import { fmtTime } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";
import { cleanTags, filterPanel, isAiPaused, type PanelFilter, type PanelRow, type PanelView } from "@/lib/whatsapp-panel";
import type { LiveContact } from "@/server/integrations/stevo-proof/contacts";
import { labelOf, sameChat, useLiveChat, type Thread } from "./live-engine";
import { ChatAvatar, Composer, MessageList, ThreadRow } from "./live-parts";

const CONTACTS_EVERY_MS = 10_000;
const VIEWS: { id: PanelView; label: string }[] = [
  { id: "todas", label: "Todas" },
  { id: "equipe", label: "Equipe" },
  { id: "clientes", label: "Clientes" },
  { id: "naolidas", label: "Não lidas" },
];
const SELECT = "h-8 min-w-0 rounded-[6px] border border-line bg-white px-2 text-[12px] text-ink outline-none focus:border-navy-3";

async function contactsRequest<T>(init?: RequestInit): Promise<T> {
  const res = await fetch("/api/whatsapp/contacts", { cache: "no-store", ...init });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || "Não foi possível acessar as tags e observações.");
  return body;
}

/** Tags, observações e pausa da IA de cada número, atualizadas enquanto o painel está aberto. */
function useLiveContacts() {
  const [contacts, setContacts] = useState<LiveContact[]>([]);
  const [error, setError] = useState("");
  const load = useCallback(
    () =>
      contactsRequest<{ contacts: LiveContact[] }>().then(
        (body) => {
          setContacts(body.contacts);
          setError("");
        },
        (cause: unknown) => setError(cause instanceof Error ? cause.message : "Não foi possível ler as tags e observações."),
      ),
    [],
  );
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void load();
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, CONTACTS_EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);
  const save = async (peer: string, patch: { tags?: string[]; notes?: string; resumeAgent?: true }) => {
    const { contact } = await contactsRequest<{ contact: LiveContact }>({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ peer, ...patch }) });
    setContacts((current) => [contact, ...current.filter((c) => c.peer !== contact.peer)]);
  };
  return { contacts, error, load, save };
}

type Row = Thread & PanelRow;

/*
 * Layout pelo espaço real do componente (container queries), não pela largura da janela:
 * recolher o menu lateral já dá espaço às colunas.
 *   < 720px   uma coluna (lista ou conversa)
 *   ≥ 720px   lista + conversa
 *   ≥ 1140px  lista + conversa + ficha
 * As colunas laterais crescem com a tela até um teto (lista 360px, ficha 440px); depois disso
 * só a conversa cresce. Nenhuma coluna fica abaixo do mínimo útil.
 */

/** Painel Conversas (só gestão): contatos, conversa bruta e ficha de quem está do outro lado. */
export function LiveInbox({ selected: selectedPeer, onSelect }: { selected: string; onSelect: (peer: string) => void }) {
  const selected = canonicalWhatsApp(selectedPeer);
  const chat = useLiveChat({ selected });
  const { agent, snap } = chat;
  const notes = useLiveContacts();
  const now = useNow();
  const users = useStore((s) => s.users);
  const contacts = useStore((s) => s.contacts);
  const companies = useStore((s) => s.companies);
  const [filter, setFilter] = useState<PanelFilter>({ view: "todas", owner: "", tag: "", query: "" });
  const [error, setError] = useState("");
  const toast = useUI((state) => state.toast);
  const [pending, start] = useTransition();
  const [profileOpen, setProfileOpen] = useState(false);

  const team = useMemo(() => new Map(users.filter((u) => u.phone).map((u) => [phoneKey(u.phone), u])), [users]);
  const clients = useMemo(() => {
    const byId = new Map(companies.map((c) => [c.id, c]));
    return new Map(contacts.filter((c) => c.whatsapp && byId.has(c.companyId)).map((c) => [phoneKey(c.whatsapp), { name: c.nome, company: byId.get(c.companyId)!.nome }]));
  }, [contacts, companies]);
  const noteOf = (peer: string) => notes.contacts.find((c) => sameChat(c.peer, peer));
  const toRow = (thread: Thread): Row => {
    const member = team.get(phoneKey(thread.peer));
    const client = clients.get(phoneKey(thread.peer));
    return {
      ...thread,
      kind: member ? "equipe" : "cliente",
      name: member?.name || client?.name || thread.name,
      subtitle: member ? "Equipe Tawper" : (client?.company ?? ""),
      tags: noteOf(thread.peer)?.tags ?? [],
    };
  };

  const rows = chat.threads.map(toRow);
  const { counts, visible } = filterPanel(rows, filter, agent.id);
  const tagsInUse = cleanTags(notes.contacts.flatMap((c) => c.tags)).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const thread = chat.threadOf(selected);
  const active = selected ? toRow(thread ?? { peer: selected, name: "", ownerId: null, ownerName: "", unread: 0, messages: [] }) : null;
  const member = active ? team.get(phoneKey(selected)) : undefined;
  const note = noteOf(selected);
  const paused = Boolean(member) && isAiPaused(note, now.getTime());
  // Número novo digitado na busca ou vindo de outra tela ainda não tem conversa: aparece no topo da lista.
  const listed = active && !thread ? [active, ...visible] : visible;
  const typedNumber = normalizeWhatsApp(filter.query);
  const title = active ? labelOf(active.name, active.peer) : "";
  const ownerLabel = active?.ownerId ? (active.ownerId === agent.id ? "você" : active.ownerName || "outro atendente") : "sem responsável";

  const { markRead } = chat;
  useEffect(() => {
    markRead(thread);
  }, [thread, markRead]);

  const select = (peer: string) => {
    setProfileOpen(false);
    setError("");
    onSelect(peer);
  };

  const run = (task: () => Promise<void>, done?: string) => {
    setError("");
    start(async () => {
      try {
        await task();
        if (done) toast(done);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Não foi possível concluir.");
      }
    });
  };

  const assign = (target: { id: string; name: string } | null, done: string) =>
    run(async () => {
      await chat.assign(selected, target);
      await notes.load();
    }, done);

  const openTyped = () => {
    if (typedNumber.length < 12) {
      setError("Informe o celular com DDD.");
      return;
    }
    setFilter((f) => ({ ...f, query: "" }));
    setError("");
    select(typedNumber);
  };

  const removeConversation = (peer: string, label: string) => {
    if (!window.confirm(`Apagar a conversa com ${label}? Todas as mensagens somem do Tawper para todos os atendentes.`)) return;
    run(async () => {
      await chat.removeConversation(peer);
      if (sameChat(peer, selected)) select("");
    }, "Conversa apagada.");
  };

  const removeMessage = (id: string, scope: "me" | "everyone") => {
    const question =
      scope === "everyone" ? "Apagar para todos? A mensagem some também no WhatsApp do cliente." : "Apagar para mim? Ela some do Tawper para todos os atendentes, mas continua no celular e no WhatsApp do cliente.";
    if (!window.confirm(question)) return;
    run(() => chat.removeMessage(id, scope));
  };

  const side = active && (
    <>
      <ContactNotes key={selected} contact={note} knownTags={tagsInUse} onSave={(patch) => notes.save(selected, patch)} />
      {member ? <SellerPanel key={member.id} user={member} peer={selected} /> : <ClientPanel peer={selected} name={active.name} />}
    </>
  );
  const statusOf = (row: Row) => (row.kind !== "equipe" || (row.ownerId && row.ownerId !== agent.id) ? undefined : isAiPaused(noteOf(row.peer), now.getTime()) ? "IA pausada" : row.ownerId ? undefined : "IA");

  if (!snap) return <p role={chat.loadError ? "alert" : "status"} className="px-1 py-10 text-center text-[13px] text-muted">{chat.loadError || "Carregando conversas…"}</p>;
  if (!snap.enabled || !snap.configured) return <Empty icon={<MessageCircle size={20} />} title="WhatsApp não configurado" text="O número da Tawper ainda não está ligado a este servidor." />;

  return (
    <div className="@container">
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[12px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className={cn("size-2 rounded-full", snap.statusPending ? "bg-muted" : snap.status.loggedIn ? "bg-ok" : "bg-amber-500")} />
          {snap.status.name || "Tawper"} · {formatWhatsApp(snap.status.phone) || "número não identificado"} · {chat.statusLabel}
        </span>
        <span className="ml-auto">
          atendendo como <span className="font-semibold text-ink">{agent.name || "—"}</span>
        </span>
      </div>
      {notes.error && <div role="alert" className="mb-2 rounded-[8px] border border-brand/25 bg-brand-soft px-4 py-2 text-[13px] text-brand">{notes.error}</div>}
      {error && (
        <div role="alert" className="mb-2 rounded-[8px] border border-brand/25 bg-brand-soft px-4 py-2 text-[13px] text-brand">{error}</div>
      )}
      {!snap.statusPending && !snap.status.loggedIn && (
        <div className="mb-2 flex flex-wrap items-center gap-3 rounded-[8px] border border-amber-200 bg-amber-50 px-4 py-2 text-[12.5px] text-amber-950">
          <span className="font-medium">WhatsApp desconectado.</span>
          <span>Leia o QR no celular do número da Tawper para voltar a receber e enviar.</span>
          {/* eslint-disable-next-line @next/next/no-img-element -- QR gerado na hora, em data URL */}
          {snap.qr.image && <img src={snap.qr.image} alt="QR Code" className="h-28 w-28 rounded-[6px] border border-line bg-white p-1" />}
          <Button size="xs" disabled={pending} onClick={() => run(() => chat.refreshQr(), "QR atualizado.")}>
            Atualizar QR
          </Button>
        </div>
      )}

      <div
        className={cn(
          "grid h-[calc(100dvh-236px)] min-h-[460px] md:h-[calc(100dvh-182px)] md:min-h-[520px] grid-cols-1 overflow-hidden rounded-[10px] border border-line bg-white shadow-sm",
          "@min-[720px]:grid-cols-[minmax(260px,300px)_minmax(0,1fr)]",
          "@min-[1140px]:grid-cols-[clamp(300px,22cqw,360px)_minmax(440px,1fr)_clamp(340px,27cqw,440px)]",
        )}
      >
        {/* Lista */}
        <aside className={cn("min-h-0 min-w-0 flex-col border-r border-line", selected ? "hidden @min-[720px]:flex" : "flex")}>
          <div className="space-y-2 border-b border-line p-3">
            <div className="flex flex-wrap gap-1">
              {VIEWS.map((view) => (
                <button
                  key={view.id}
                  type="button"
                  aria-pressed={filter.view === view.id}
                  onClick={() => setFilter((f) => ({ ...f, view: view.id }))}
                  className={cn("inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11.5px] font-medium transition-colors", filter.view === view.id ? "bg-navy text-white" : "bg-soft text-muted hover:text-ink")}
                >
                  {view.label} <span className="tabular-nums opacity-70">{counts[view.id]}</span>
                </button>
              ))}
            </div>
            <form
              className="relative"
              onSubmit={(e) => {
                e.preventDefault();
                if (typedNumber.length >= 12) openTyped();
              }}
            >
              <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
              <input
                value={filter.query}
                onChange={(e) => setFilter((f) => ({ ...f, query: e.target.value }))}
                placeholder="Buscar conversa ou digitar um número"
                aria-label="Buscar conversa ou digitar um número"
                className="h-9 w-full rounded-[7px] border border-line bg-soft pr-3 pl-8 text-[12.5px] text-ink outline-none focus:border-navy-3"
              />
            </form>
            <div className="grid grid-cols-2 gap-1.5">
              <select aria-label="Filtrar por responsável" value={filter.owner} onChange={(e) => setFilter((f) => ({ ...f, owner: e.target.value as PanelFilter["owner"] }))} className={SELECT}>
                <option value="">Responsável</option>
                <option value="minhas">Comigo</option>
                <option value="fila">Sem responsável</option>
              </select>
              <select aria-label="Filtrar por tag" value={filter.tag} onChange={(e) => setFilter((f) => ({ ...f, tag: e.target.value }))} className={SELECT}>
                <option value="">Tag</option>
                {tagsInUse.map((tag) => (
                  <option key={tag}>{tag}</option>
                ))}
              </select>
            </div>
          </div>
          <ul className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
            {typedNumber.length >= 12 && !visible.some((t) => sameChat(t.peer, typedNumber)) && (
              <li className="border-b border-line/70">
                <button type="button" onClick={openTyped} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left hover:bg-soft/40">
                  <span className="grid size-10 place-items-center rounded-full bg-navy text-white">
                    <MessageCircle size={17} />
                  </span>
                  <span className="text-[13px] font-semibold text-navy-3">Conversar com {formatWhatsApp(typedNumber)}</span>
                </button>
              </li>
            )}
            {listed.map((thread) => (
              <ThreadRow
                key={thread.peer}
                thread={thread}
                agentId={agent.id}
                subtitle={thread.subtitle}
                status={statusOf(thread)}
                tags={thread.tags}
                active={selected === thread.peer}
                busy={pending}
                onOpen={() => select(thread.peer)}
                onDelete={() => removeConversation(thread.peer, labelOf(thread.name, thread.peer))}
              />
            ))}
            {listed.length === 0 && typedNumber.length < 12 && (
              <li className="px-4 py-10 text-center text-[12.5px] text-muted">{rows.length === 0 ? "Nenhuma conversa ainda. As mensagens novas do WhatsApp aparecem aqui." : "Nenhuma conversa neste filtro."}</li>
            )}
          </ul>
        </aside>

        {/* Conversa */}
        <section className={cn("relative min-h-0 min-w-0 flex-col", selected ? "flex" : "hidden @min-[720px]:flex")}>
          {selected && profileOpen && (
            <div className={"absolute inset-0 z-30 flex flex-col bg-paper @min-[1140px]:hidden"}>
              <div className="flex items-center gap-2 border-b border-line bg-white px-3 py-2">
                <span className="flex-1 text-[13px] font-semibold text-ink">{member ? "Ficha do vendedor" : "Ficha do cliente"}</span>
                <Button size="xs" variant="outline" onClick={() => setProfileOpen(false)}>
                  Voltar à conversa
                </Button>
              </div>
              <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-3">
                <div className="space-y-2">{side}</div>
              </div>
            </div>
          )}
          {selected ? (
            <>
              <div className="flex items-center gap-2.5 border-b border-line bg-white px-3 py-2.5">
                <button type="button" onClick={() => select("")} className={"grid size-8 place-items-center rounded-full text-muted hover:bg-soft @min-[720px]:hidden"} aria-label="Voltar para a lista">
                  <ArrowLeft size={16} />
                </button>
                <ChatAvatar name={active?.name ?? ""} peer={selected} size={38} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold text-ink">{title || formatWhatsApp(selected)}</div>
                  <div className="truncate text-[11.5px] text-muted">
                    {formatWhatsApp(selected)}
                    {active?.subtitle && ` · ${active.subtitle}`} · responsável: <span className="font-medium text-ink">{ownerLabel}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  title="Tags, observações e ficha"
                  aria-label="Tags, observações e ficha"
                  className="grid size-8 shrink-0 place-items-center rounded-[6px] border border-line bg-white text-muted hover:bg-soft hover:text-ink @min-[1140px]:hidden"
                >
                  <UserRound size={15} />
                </button>
                {paused ? (
                  <Button size="sm" variant="dark" disabled={pending} onClick={() => run(async () => { await notes.save(selected, { resumeAgent: true }); await chat.refresh(); }, "Conversa devolvida. A IA volta a responder.")}>
                    <Bot size={14} /> Devolver<span className="hidden @min-[720px]:inline"> para a IA</span>
                  </Button>
                ) : (
                  (member || active?.ownerId !== agent.id) && (
                    <Button size="sm" variant="dark" disabled={pending} onClick={() => assign({ id: agent.id, name: agent.name }, member ? "Conversa assumida. A IA parou de responder por 2 horas." : "Conversa assumida. Agora você responde por ela.")}>
                      Assumir{member && <span className="hidden @min-[720px]:inline"> e pausar a IA</span>}
                    </Button>
                  )
                )}
                {thread && (
                  <Popover
                    className="w-60 py-1"
                    trigger={() => (
                      <span className="grid size-8 place-items-center rounded-[6px] border border-line bg-white text-muted hover:bg-soft hover:text-ink" aria-label="Mais ações">
                        <Ellipsis size={16} />
                      </span>
                    )}
                  >
                    {(close) => (
                      <div>
                        {active?.ownerId && (
                          <MenuItem
                            icon={<UserRoundCog size={14} />}
                            sub={member ? "a IA volta a responder" : "volta para a fila"}
                            onClick={() => {
                              close();
                              assign(null, member ? "Conversa liberada. A IA volta a responder." : "Conversa devolvida para a fila.");
                            }}
                          >
                            Liberar conversa
                          </MenuItem>
                        )}
                        <>
                            <div className="label px-3 pt-1.5 pb-1">Transferir para</div>
                            {users
                              .filter((u) => u.id !== active?.ownerId)
                              .map((u) => (
                                <MenuItem
                                  key={u.id}
                                  icon={<UserRoundCog size={14} />}
                                  onClick={() => {
                                    close();
                                    assign({ id: u.id, name: u.short || u.name }, `Conversa transferida para ${u.short || u.name}.`);
                                  }}
                                >
                                  {u.short || u.name}
                                </MenuItem>
                              ))}
                          <div className="my-1 h-px bg-line" />
                            <MenuItem
                              icon={<Trash2 size={14} />}
                              danger
                              onClick={() => {
                                close();
                                removeConversation(selected, title);
                              }}
                            >
                              Apagar conversa
                            </MenuItem>
                        </>
                      </div>
                    )}
                  </Popover>
                )}
              </div>
              {paused && (
                <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-[12px] text-amber-950">
                  IA pausada até {fmtTime(note!.aiPausedUntil!)}
                  {note!.aiPausedBy && ` por ${note!.aiPausedBy}`}. O que {title} mandar agora não vira registro no sistema.
                </div>
              )}
              <MessageList thread={thread} canErase onRemove={removeMessage} />
              <Composer chat={chat} peer={selected} onError={setError} onSent={(number) => {
                  void notes.load();
                  if (number !== selected) select(number);
                }} />
            </>
          ) : (
            <div className="grid flex-1 place-items-center bg-soft/40">
              <Empty icon={<MessageCircle size={20} />} title="Selecione uma conversa" text="Abra uma conversa da lista ou digite um número na busca." />
            </div>
          )}
        </section>

        {/* Tags, observações e ficha */}
        <aside className={"hidden min-h-0 min-w-0 flex-col overflow-y-auto border-l border-line bg-soft/30 p-3 @min-[1140px]:flex"}>
          {side ? <div className="space-y-2">{side}</div> : <p className="px-1 py-6 text-center text-[12.5px] text-muted">Selecione uma conversa para ver a ficha.</p>}
        </aside>
      </div>
    </div>
  );
}
