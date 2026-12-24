"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  MessageSquare,
  MessagesSquare,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { RegistrosPanel } from "@/components/chat/RegistrosPanel";
import { AccessAndExternalTab } from "@/components/chat/ia-sessions/AccessAndExternalTab";
import { SessionAuditModal } from "@/components/chat/ia-sessions/SessionAuditModal";
import { SessionsGridTab } from "@/components/chat/ia-sessions/SessionsGridTab";
import { TrainingAndQualityTab } from "@/components/chat/ia-sessions/TrainingAndQualityTab";
import {
  EMPTY_RULE,
  PulseCard,
  formatLatency,
  formatPct,
  formatPhone,
  type FilterTab,
  type MainTab,
  type RuleFormState,
} from "@/components/chat/ia-sessions/shared";
import { Badge, Button, Input, PageHeader, Segmented } from "@/components/ui/primitives";
import { isManager } from "@/lib/constants";
import { canonicalWhatsApp } from "@/lib/br-ids";
import { isAdmin } from "@/lib/constants";
import { autoEvaluateNotice, sendIaSessionAction } from "@/lib/ia-session-actions";
import {
  DEFAULT_LEARNED_RULES,
  buildDemoExternalCallers,
  buildDemoIaSessions,
  summarizeIaSessions,
  type AllowlistMember,
  type ExternalCallerBlock,
  type IaSessionBlock,
  type LearnedRule,
} from "@/lib/ia-sessions";
import { useCurrentUser, useStore } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/browser";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";

export function IaSessionsConsole({ initialTab, conversas }: { initialTab: MainTab; conversas: ReactNode }) {
  const me = useCurrentUser();
  const users = useStore((s) => s.users);
  const companies = useStore((s) => s.companies);
  const interactions = useStore((s) => s.interactions);
  const activities = useStore((s) => s.activities);
  const toast = useUI((s) => s.toast);

  // Dados de demonstração só existem sem banco; com banco, a tela começa vazia.
  const [sessions, setSessions] = useState<IaSessionBlock[]>(() =>
    isSupabaseEnabled ? [] : buildDemoIaSessions({ users, companies, interactions, activities }),
  );
  const [allowlist, setAllowlist] = useState<AllowlistMember[]>(() =>
    isSupabaseEnabled ? [] : users.map((u, idx) => ({
      phone: u.phone || `55349991${idx + 1}00${idx + 1}0`,
      name: u.name,
      role: u.role === "admin" ? "admin" : u.role === "gestor" ? "gestor" : "vendedor",
      profileId: u.id,
      hasActiveSession: true,
      lastActivityAt: new Date().toISOString(),
    })),
  );
  const [externalCallers, setExternalCallers] = useState<ExternalCallerBlock[]>(() =>
    isSupabaseEnabled ? [] : buildDemoExternalCallers(companies),
  );
  const [learnedRules, setLearnedRules] = useState<LearnedRule[]>(() => DEFAULT_LEARNED_RULES);

  const [whatsappConnected, setWhatsappConnected] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(false);
  const user = useCurrentUser();
  const [mainTab, setMainTab] = useState<MainTab>(initialTab);
  const [filter, setFilter] = useState<FilterTab>("todos");
  const [search, setSearch] = useState("");
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [busySessionId, setBusySessionId] = useState<string | null>(null);

  // Rule form state
  const [editingRule, setEditingRule] = useState<LearnedRule | null>(null);
  const [showNewRuleForm, setShowNewRuleForm] = useState(false);
  const [ruleForm, setRuleForm] = useState<RuleFormState>(EMPTY_RULE);

  // Authorize caller state
  const [authorizingPeer, setAuthorizingPeer] = useState<string | null>(null);
  const [selectedProfileForCaller, setSelectedProfileForCaller] = useState<string>("");

  const fetchSessions = useCallback(async () => {
    try {
      const res = await fetch("/api/whatsapp/ia-sessions", { cache: "no-store" });
      if (!res.ok) {
        const denied = res.status === 401 || res.status === 403;
        const json = denied ? ((await res.json().catch(() => null)) as { error?: string } | null) : null;
        setLoadError(json?.error ?? "Não foi possível carregar os atendimentos. Toque em Atualizar para tentar de novo.");
        return;
      }
      setLoadError("");
      const json = (await res.json()) as {
        whatsappConnected?: boolean | null;
        sessions?: IaSessionBlock[];
        allowlist?: AllowlistMember[];
        externalCallers?: ExternalCallerBlock[];
        learnedRules?: LearnedRule[];
      };
      setWhatsappConnected(json.whatsappConnected ?? null);
      if (Array.isArray(json.sessions)) {
        setSessions(json.sessions);
      }
      if (Array.isArray(json.allowlist)) {
        setAllowlist(json.allowlist);
      }
      if (Array.isArray(json.externalCallers)) {
        setExternalCallers(json.externalCallers);
      }
      if (Array.isArray(json.learnedRules)) {
        setLearnedRules(json.learnedRules);
      }
    } catch {
      setLoadError("Sem conexão para carregar os atendimentos. Toque em Atualizar para tentar de novo.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialTimer = setTimeout(() => {
      void fetchSessions();
    }, 0);
    const timer = setInterval(() => {
      void fetchSessions();
    }, 20_000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(timer);
    };
  }, [fetchSessions]);

  const summary = useMemo(() => summarizeIaSessions(sessions), [sessions]);
  const activeRulesCount = useMemo(
    () => learnedRules.filter((r) => r.active).length,
    [learnedRules],
  );

  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      if (filter === "alerta_ia" && s.pendingOwner !== "ia" && s.intervention !== "intervencao") {
        return false;
      }
      if (filter === "aguardando_vendedor" && s.pendingOwner !== "equipe") return false;
      if (filter === "auto_corrigido" && (s.autoHealedCount ?? 0) === 0) return false;
      if (filter === "alinhado" && s.intervention !== "normal" && s.intervention !== "revisado") {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchUser =
          s.sellerName.toLowerCase().includes(q) ||
          s.sellerShort.toLowerCase().includes(q) ||
          s.phone.toLowerCase().includes(q) ||
          (s.topicsSummary ?? "").toLowerCase().includes(q);
        const matchCompany = (s.companiesMentioned ?? []).some((c) =>
          c.nome.toLowerCase().includes(q),
        );
        const matchMsg = s.messages.some((m) => m.body.toLowerCase().includes(q));
        if (!matchUser && !matchCompany && !matchMsg) return false;
      }
      return true;
    });
  }, [sessions, filter, search]);

  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? null,
    [sessions, selectedSessionId],
  );

  /** Envia a ação e mostra o erro se o servidor não confirmar. Devolve a resposta só quando houve gravação. */
  const post = async (body: Record<string, unknown>, failed: string) => {
    const reply = await sendIaSessionAction(body);
    if (!reply.ok) {
      toast(failed, { tone: "warn", sub: reply.error });
      return null;
    }
    if (reply.data.mode === "demo") {
      toast("Modo demonstração: nada foi gravado.", { tone: "info" });
      return null;
    }
    if (Array.isArray(reply.data.learnedRules)) setLearnedRules(reply.data.learnedRules);
    return reply.data;
  };

  const handleAutoEvaluate = async (session: IaSessionBlock) => {
    setBusySessionId(session.id);
    try {
      const data = await post(
        { sessionId: session.id, action: "auto_evaluate", note: session.interventionReasons.join("; ") },
        `Não foi possível corrigir o atendimento de ${session.sellerShort}.`,
      );
      if (!data) return;
      const notice = autoEvaluateNotice(session.sellerShort, data.result);
      toast(notice.text, { tone: notice.tone, sub: notice.sub });
      await fetchSessions();
    } finally {
      setBusySessionId(null);
    }
  };

  const handleResolveIntervention = async (session: IaSessionBlock) => {
    setBusySessionId(session.id);
    try {
      const data = await post(
        { sessionId: session.id, action: "resolve" },
        `O atendimento de ${session.sellerShort} não foi marcado como revisado.`,
      );
      if (!data) return;
      toast(`Atendimento de ${session.sellerShort} marcado como revisado.`);
      await fetchSessions();
    } finally {
      setBusySessionId(null);
    }
  };

  const handleToggleRule = async (ruleId: string) => {
    if (await post({ action: "toggle_rule", ruleId }, "A regra não foi alterada.")) {
      toast("Regra atualizada no prompt do agente.");
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (await post({ action: "delete_rule", ruleId }, "A regra não foi removida.")) {
      toast("Regra removida do prompt.");
    }
  };

  const handleSaveRule = async () => {
    if (!ruleForm.rule.trim()) {
      toast("Escreva a instrução que deve entrar no prompt.", { tone: "warn" });
      return;
    }
    const payload: Partial<LearnedRule> = editingRule
      ? { id: editingRule.id, ...ruleForm, active: editingRule.active }
      : {
          rule: ruleForm.rule,
          beforeQuestion: ruleForm.beforeQuestion || "Diretriz cadastrada pelo gestor",
          beforeError: ruleForm.beforeError || "Prevenção de falha operacional",
          afterResolution: ruleForm.afterResolution || "Regra injetada no System Prompt da IA",
          active: true,
        };

    if (!(await post({ action: "save_rule", rule: payload }, "A regra não foi salva."))) return;
    setEditingRule(null);
    setShowNewRuleForm(false);
    setRuleForm(EMPTY_RULE);
    toast(payload.active ? "Regra salva e ativa no prompt do WhatsApp." : "Regra salva. Ela continua inativa.");
  };

  const handleAuthorizeCaller = async (caller: ExternalCallerBlock) => {
    if (!selectedProfileForCaller) {
      toast("Selecione o membro da equipe para vincular.", { tone: "warn" });
      return;
    }
    const data = await post(
      { action: "authorize_caller", callerPhone: caller.peer, profileId: selectedProfileForCaller },
      "O número não foi vinculado.",
    );
    if (!data) return;
    setExternalCallers((prev) => prev.filter((c) => c.peer !== caller.peer));
    setAuthorizingPeer(null);
    setSelectedProfileForCaller("");
    toast(`Número ${formatPhone(caller.peer)} vinculado à Lista de Acesso.`);
    await fetchSessions();
  };

  /** Cartão que filtra os atendimentos; tocar de novo volta para todos. */
  const filterCard = (id: FilterTab) => ({
    active: filter === id && mainTab === "equipe",
    onClick: () => {
      setMainTab("equipe");
      setFilter((f) => (f === id ? "todos" : id));
    },
  });

  /** Da auditoria para a conversa bruta da mesma pessoa. */
  const openRaw = (phone: string) => {
    window.history.replaceState(null, "", `/conversas?c=${canonicalWhatsApp(phone)}`);
    setSelectedSessionId(null);
    setMainTab("conversas");
  };
  const raw = mainTab === "conversas";

  // Quem não é gestor vê só o aviso de acesso restrito, venha de qual aba vier.
  if (!isManager(user)) return <>{conversas}</>;

  return (
    <div>
      {!raw && <PageHeader
        kicker="Gestão e auditoria do agente no WhatsApp · gpt-5.6-luna"
        title="Atendimento IA"
        subtitle="Acompanhe o que cada vendedor está tratando com a IA, clique no atendimento para ler a conversa completa e gerencie a lista de acesso e as regras do prompt."
        actions={
          <div className="flex items-center gap-2">
            {whatsappConnected !== null && (
              <Badge tone={whatsappConnected ? "green" : "amber"}>
                {whatsappConnected ? "WhatsApp conectado" : "WhatsApp desconectado"}
              </Badge>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setLoading(true);
                void fetchSessions();
              }}
              disabled={loading}
            >
              <RefreshCw size={14} className={cn(loading && "animate-spin")} />
              Atualizar
            </Button>
          </div>
        }
      />}

      {/* Pulso de Inteligência (mesmo padrão visual de Registros e Gestão) */}
      {!raw && <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <PulseCard
          {...filterCard("alinhado")}
          label="Fechamento vs. Aberto"
          info="ia_fechamento"
          icon={<CheckCircle2 size={14} className="text-ok" />}
          value={summary.closedWithRecordCount}
          aside={<>fechadas · <b className="text-warn">{summary.openConversationsCount} em aberto</b></>}
        >
          {summary.totalWrites} ações gravadas no CRM ({summary.totalMessages} mensagens)
        </PulseCard>
        <PulseCard
          {...filterCard("aguardando_vendedor")}
          label="Pendências: IA vs. Equipe"
          info="ia_pendencias"
          icon={<AlertTriangle size={14} className={summary.iaPendingCount > 0 ? "text-brand" : summary.teamPendingCount > 0 ? "text-warn" : "text-muted"} />}
          value={`${summary.iaPendingCount} IA`}
          valueClass={summary.iaPendingCount > 0 ? "text-brand" : undefined}
          aside={<>· <b className="text-warn">{summary.teamPendingCount} vendedor</b></>}
        >
          {summary.teamPendingCount > 0 ? "Vendedor ainda não respondeu pergunta da IA" : "Nenhuma pergunta aguardando retorno"}
        </PulseCard>
        <PulseCard
          {...filterCard("auto_corrigido")}
          label="IA Avaliadora (2ª Camada)"
          info="ia_fluidez"
          icon={<Sparkles size={14} className="text-ai" />}
          value={summary.autoHealedCount}
          aside={<>auto-corrigidos · <b className={summary.iaErrorsCount > 0 ? "text-brand" : "text-ok"}>{summary.iaErrorsCount} erro(s) IA</b></>}
        >
          Tempo médio {formatLatency(summary.avgLatencyMs)} · Fluidez {formatPct(summary.fluencyScorePct)}
        </PulseCard>
        <PulseCard
          active={mainTab === "treinamento"}
          onClick={() => setMainTab("treinamento")}
          label="Qualidade & Prompt"
          info="ia_clareza"
          icon={<Zap size={14} className="text-ok" />}
          value={formatPct(summary.teamOrderQualityPct)}
          aside="clareza dos pedidos"
        >
          {activeRulesCount} regras aprendidas ativas · {allowlist.length} na lista de acesso
        </PulseCard>
      </div>}

      {/* Barra de Navegação (Segmented padrão do sistema) + Busca */}
      <div className={cn("flex flex-wrap items-center justify-between gap-3", raw ? "-mt-3 mb-2" : "mb-4")}>
        <Segmented<MainTab>
          value={mainTab}
          onChange={setMainTab}
          options={[
            {
              value: "conversas",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <MessagesSquare size={14} />
                  Conversas
                </span>
              ),
            },
            {
              value: "equipe",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <MessageSquare size={14} />
                  Atendimentos da Equipe ({sessions.length})
                </span>
              ),
            },
            {
              value: "registros",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <ClipboardCheck size={14} />
                  Registros da Equipe
                </span>
              ),
            },
            {
              value: "acesso",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Users size={14} />
                  Lista de Acesso ({allowlist.length}) & Externos ({externalCallers.length})
                </span>
              ),
            },
            {
              value: "treinamento",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles size={14} />
                  Treinamento da IA & Qualidade ({activeRulesCount})
                </span>
              ),
            },
          ]}
        />

        {mainTab === "equipe" && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: "todos", label: `Todos ${sessions.length}` },
                  { id: "alerta_ia", label: `Alerta IA ${summary.iaPendingCount}` },
                  {
                    id: "aguardando_vendedor",
                    label: `Aguardando vendedor ${summary.teamPendingCount}`,
                  },
                  {
                    id: "auto_corrigido",
                    label: `Auto-corrigidos ${
                      sessions.filter((s) => (s.autoHealedCount ?? 0) > 0).length
                    }`,
                  },
                ] as { id: FilterTab; label: string }[]
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFilter(pill.id)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[12px] font-semibold transition",
                    filter === pill.id
                      ? pill.id === "alerta_ia"
                        ? "bg-brand text-white"
                        : "bg-navy text-white"
                      : "border border-line bg-white text-navy-3 hover:bg-soft",
                  )}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[240px]">
              <Search
                size={14}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar vendedor, cliente ou assunto..."
                className="pl-8"
              />
            </div>
          </div>
        )}
      </div>

      {raw && conversas}

      {loadError && !raw && (
        <p role="alert" className="text-[13px] text-red-500">
          {loadError}
        </p>
      )}

      {mainTab === "equipe" && (
        <SessionsGridTab
          totalSessions={sessions.length}
          filteredSessions={filteredSessions}
          users={users}
          busySessionId={busySessionId}
          onAutoEvaluate={(session) => void handleAutoEvaluate(session)}
          onSelectSession={setSelectedSessionId}
        />
      )}

      {mainTab === "registros" && <RegistrosPanel />}

      {mainTab === "acesso" && (
        <AccessAndExternalTab
          allowlist={allowlist}
          externalCallers={externalCallers}
          users={users}
          canAuthorize={isAdmin(me)}
          authorizingPeer={authorizingPeer}
          selectedProfileForCaller={selectedProfileForCaller}
          onStartAuthorize={(peer) => {
            setAuthorizingPeer(peer);
            setSelectedProfileForCaller("");
          }}
          onCancelAuthorize={() => setAuthorizingPeer(null)}
          onSelectProfile={setSelectedProfileForCaller}
          onConfirmAuthorize={(caller) => void handleAuthorizeCaller(caller)}
        />
      )}

      {mainTab === "treinamento" && (
        <TrainingAndQualityTab
          learnedRules={learnedRules}
          activeRulesCount={activeRulesCount}
          sessions={sessions}
          users={users}
          editingRule={editingRule}
          showNewRuleForm={showNewRuleForm}
          ruleForm={ruleForm}
          onChangeRuleForm={setRuleForm}
          onOpenNewRule={() => {
            setEditingRule(null);
            setRuleForm(EMPTY_RULE);
            setShowNewRuleForm(true);
          }}
          onEditRule={(rule) => {
            setEditingRule(rule);
            setRuleForm({
              rule: rule.rule,
              beforeQuestion: rule.beforeQuestion ?? "",
              beforeError: rule.beforeError ?? "",
              afterResolution: rule.afterResolution ?? "",
            });
            setShowNewRuleForm(false);
          }}
          onCancelRuleForm={() => {
            setShowNewRuleForm(false);
            setEditingRule(null);
          }}
          onSaveRule={() => void handleSaveRule()}
          onToggleRule={(ruleId) => void handleToggleRule(ruleId)}
          onDeleteRule={(ruleId) => void handleDeleteRule(ruleId)}
        />
      )}

      {selectedSession && (
        <SessionAuditModal
          session={selectedSession}
          busy={busySessionId === selectedSession.id}
          onClose={() => setSelectedSessionId(null)}
          onOpenRaw={openRaw}
          onAutoEvaluate={(session) => void handleAutoEvaluate(session)}
          onResolveIntervention={(session) => void handleResolveIntervention(session)}
        />
      )}
    </div>
  );
}
