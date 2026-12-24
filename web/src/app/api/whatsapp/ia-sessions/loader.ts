import {
  analyzeRunWithEvaluator,
  buildDemoExternalCallers,
  buildDemoIaSessions,
  evaluateSellerOrderQuality,
  type ExternalCallerBlock,
  type IaMessageItem,
  type IaRunAudit,
  type IaRunStepAudit,
  type IaSessionBlock,
  type LearnedRule,
} from "@/lib/ia-sessions";
import { buildSeed } from "@/lib/seed";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import { loadLearnedRules } from "@/server/ai/whatsapp/learned-rules";
import { getStevoStatusCached } from "@/server/integrations/stevo-proof/client";
import {
  buildAllowlistSummary,
  formatPayloadSummary,
  liveConvFromDb,
  liveMsgFromDb,
  messageFromDb,
  normalizeModelLabel,
  phoneKey,
  runFromDb,
  sessionFromDb,
  stepFromDb,
  stringList,
  summarizeAttendance,
  synthesizeMessagesFromRuns,
  type CompanyRow,
  type DbLiveConvRow,
  type DbLiveMsgRow,
  type DbMessageRow,
  type DbRunRow,
  type DbSessionRow,
  type DbStepRow,
  type LiveMsgRow,
  type ProfileRow,
} from "./mappers";

export async function loadDemoIaSessionsPayload() {
  const seed = buildSeed();
  const learnedRules: LearnedRule[] = await loadLearnedRules().catch(() => []);
  const sessions = buildDemoIaSessions(seed);
  const allowlist = await buildAllowlistSummary(new Map(), sessions);
  const externalCallers = buildDemoExternalCallers(seed.companies);
  return {
    live: false,
    sessions,
    allowlist,
    externalCallers,
    learnedRules,
  };
}

export async function loadLiveIaSessionsPayload() {
  const admin = getSupabaseAdmin();

  const [
    learnedRules,
    sessionsRes,
    messagesRes,
    runsRes,
    profilesRes,
    companiesRes,
    liveConvsRes,
    liveMsgsRes,
  ] = await Promise.all([
    loadLearnedRules().catch(() => [] as LearnedRule[]),
    admin
      .from("ai_agent_sessions")
      .select("id, external_channel_user_id, profile_id, status, updated_at")
      .eq("organization_id", TAWPER_ORG_ID)
      .eq("channel", "whatsapp")
      .order("updated_at", { ascending: false })
      .limit(40),
    admin
      .from("ai_channel_messages")
      .select("id, session_id, direction, body, metadata, created_at")
      .eq("organization_id", TAWPER_ORG_ID)
      .order("created_at", { ascending: false })
      .limit(160),
    admin
      .from("ai_agent_runs")
      .select(
        "id, agent_key, session_id, actor_profile_id, company_id, input_summary, output_summary, model, status, latency_ms, input_tokens, output_tokens, error_message, created_at, finished_at",
      )
      .eq("organization_id", TAWPER_ORG_ID)
      .order("created_at", { ascending: false })
      .limit(80),
    admin
      .from("profiles")
      .select("id, full_name, short_name, phone_e164")
      .eq("is_active", true),
    admin
      .from("companies")
      .select("id, trade_name, legal_name")
      .eq("organization_id", TAWPER_ORG_ID)
      .limit(2000),
    admin
      .from("whatsapp_live_conversations")
      .select("peer, last_message_at, unread")
      .order("last_message_at", { ascending: false })
      .limit(30),
    admin
      .from("whatsapp_live_messages")
      .select("id, peer, direction, body, contact_name, sent_at")
      .is("hidden_at", null)
      .order("sent_at", { ascending: false })
      .limit(80),
  ]);

  const loadError = [sessionsRes, messagesRes, runsRes, profilesRes, companiesRes, liveConvsRes, liveMsgsRes]
    .map((res) => res.error)
    .find(Boolean);
  if (loadError) throw new Error(`consulta do Atendimento IA falhou: ${loadError.message}`);

  const rawRuns = ((runsRes.data ?? []) as DbRunRow[]).map(runFromDb).filter(
    (r) => r.channel === "whatsapp" || r.channel === "web_assistant",
  );
  const runIds = rawRuns.map((r) => r.id);

  const stepsByRun = new Map<string, IaRunStepAudit[]>();
  const writesByRun = new Map<string, string[]>();
  const marksByRun = new Map<string, string[]>();

  if (runIds.length > 0) {
    const stepsRes = await admin
      .from("ai_agent_steps")
      .select(
        "id, run_id, step_number, kind, tool_name, status, request_summary, response_summary, duration_ms, error_message",
      )
      .in("run_id", runIds)
      .order("step_number", { ascending: true });
    if (stepsRes.error) throw new Error(`consulta dos passos do agente falhou: ${stepsRes.error.message}`);

    for (const row of ((stepsRes.data ?? []) as DbStepRow[]).map(stepFromDb)) {
      if (row.tool_name === "anotacao_interna") {
        const req = row.request_summary ?? {};
        const gravou = stringList(req.gravou);
        const marcas = stringList(req.marcas);
        if (gravou.length > 0) writesByRun.set(row.run_id, gravou);
        if (marcas.length > 0) marksByRun.set(row.run_id, marcas);
        continue;
      }
      const list = stepsByRun.get(row.run_id) ?? [];
      list.push({
        stepNumber: row.step_index,
        kind: row.tool_kind,
        toolName: row.tool_name,
        status: row.status === "ok" ? "completed" : row.status,
        durationMs: row.latency_ms ?? 0,
        requestSummary: formatPayloadSummary(row.request_summary),
        responseSummary: formatPayloadSummary(row.response_summary),
      });
      stepsByRun.set(row.run_id, list);

      if (row.tool_kind === "write" && row.status === "ok") {
        const prev = writesByRun.get(row.run_id) ?? [];
        if (!prev.includes(row.tool_name)) {
          prev.push(row.tool_name);
          writesByRun.set(row.run_id, prev);
        }
      }
    }
  }

  const profilesById = new Map<string, ProfileRow>();
  for (const p of (profilesRes.data ?? []) as ProfileRow[]) {
    profilesById.set(p.id, p);
  }

  const companyNameById = new Map<string, string>();
  for (const c of (companiesRes.data ?? []) as CompanyRow[]) {
    const name = (c.trade_name || c.legal_name || "").trim();
    if (name) companyNameById.set(c.id, name);
  }

  const messagesBySession = new Map<string, IaMessageItem[]>();
  for (const m of ((messagesRes.data ?? []) as DbMessageRow[]).map(messageFromDb)) {
    const list = messagesBySession.get(m.session_id) ?? [];
    const payload = m.raw_payload ?? {};
    const gravou = Array.isArray(payload.gravou) ? stringList(payload.gravou) : undefined;
    list.push({
      id: m.id,
      at: m.created_at,
      direction: m.direction === "inbound" ? "in" : "out",
      body: m.body_text ?? "",
      audio: m.media_kind === "audio",
      actionPending: Boolean(payload.propostaPendente),
      contexto: typeof payload.contexto === "string" ? payload.contexto : undefined,
      gravou,
      fromEvaluator: Boolean(payload.fromEvaluator),
    });
    messagesBySession.set(m.session_id, list);
  }

  const runsBySession = new Map<string, IaRunAudit[]>();
  const runsByProfile = new Map<string, IaRunAudit[]>();

  for (const r of rawRuns) {
    const steps = stepsByRun.get(r.id) ?? [];
    const gravou = [...new Set([...(writesByRun.get(r.id) ?? []), ...r.gravouDb])];
    const marcas = [...new Set([...(marksByRun.get(r.id) ?? []), ...r.marcasDb])];
    if (r.used_fallback && !marcas.includes("fluxo_antigo")) {
      marcas.push("fluxo_antigo");
    }
    if (r.error_message && !marcas.includes(r.error_message)) {
      marcas.push(r.error_message);
    }

    const companyName = r.company_id ? companyNameById.get(r.company_id) : undefined;
    const runAudit: IaRunAudit = {
      id: r.id,
      at: r.created_at,
      status: r.status,
      model: normalizeModelLabel(r.model),
      caminho: r.used_fallback ? "fluxo_antigo" : "ferramentas",
      latencyMs: r.latency_ms ?? 0,
      tokens: r.total_tokens ?? 0,
      pergunta: r.question,
      resposta: r.response_text ?? "",
      audio: r.audioDb || marcas.includes("audio"),
      companyId: r.company_id ?? undefined,
      companyName,
      gravou,
      marcas,
      errorMessage: r.error_message ?? undefined,
      steps,
    };
    runAudit.orderQuality = evaluateSellerOrderQuality({
      question: runAudit.pergunta,
      hasCompanyId: Boolean(runAudit.companyId),
      gravou: runAudit.gravou,
      marcas: runAudit.marcas,
      resposta: runAudit.resposta,
    });
    runAudit.evaluator = analyzeRunWithEvaluator(runAudit);

    if (r.session_id) {
      const list = runsBySession.get(r.session_id) ?? [];
      list.push(runAudit);
      runsBySession.set(r.session_id, list);
    } else if (r.actor_profile_id) {
      const list = runsByProfile.get(r.actor_profile_id) ?? [];
      list.push(runAudit);
      runsByProfile.set(r.actor_profile_id, list);
    }
  }

  const sessionRows = ((sessionsRes.data ?? []) as DbSessionRow[]).map(sessionFromDb);
  const blocks: IaSessionBlock[] = [];
  const coveredProfiles = new Set<string>();

  for (const s of sessionRows) {
    const profile = s.profile_id ? profilesById.get(s.profile_id) : undefined;
    if (s.profile_id) coveredProfiles.add(s.profile_id);

    const sessionRuns = [
      ...(runsBySession.get(s.id) ?? []),
      ...(s.profile_id ? (runsByProfile.get(s.profile_id) ?? []) : []),
    ]
      .filter((v, idx, arr) => arr.findIndex((item) => item.id === v.id) === idx)
      .sort((a, b) => b.at.localeCompare(a.at));

    const rawMsgs = (messagesBySession.get(s.id) ?? [])
      .slice()
      .sort((a, b) => a.at.localeCompare(b.at));
    const sessionMessages =
      rawMsgs.length > 0 ? rawMsgs : synthesizeMessagesFromRuns(sessionRuns);

    const summary = summarizeAttendance(sessionRuns, sessionMessages, companyNameById);

    blocks.push({
      id: s.id,
      sellerId: profile?.id ?? s.profile_id ?? s.sender_key,
      sellerName: profile?.full_name ?? s.sender_phone ?? "Vendedor WhatsApp",
      sellerShort: profile?.short_name ?? (s.sender_phone ? s.sender_phone.slice(-4) : "WA"),
      phone: s.sender_phone ?? profile?.phone_e164 ?? s.sender_key,
      status: s.status === "closed" ? "closed" : s.status === "expired" ? "expired" : "active",
      attendant:
        summary.intervention === "intervencao"
          ? "IA WhatsApp · Requer Revisão"
          : summary.autoHealedCount > 0
            ? "IA WhatsApp + IA Avaliadora (Auto-Corrigido)"
            : "IA WhatsApp (Autônoma)",
      lastActivityAt: s.last_message_at,
      ...summary,
    });
  }

  for (const [profileId, profileRuns] of runsByProfile.entries()) {
    if (coveredProfiles.has(profileId) || profileRuns.length === 0) continue;
    const profile = profilesById.get(profileId);
    if (!profile) continue;

    const sortedRuns = [...profileRuns].sort((a, b) => b.at.localeCompare(a.at));
    const synthesizedMessages = synthesizeMessagesFromRuns(sortedRuns);

    blocks.push({
      id: `profile-${profileId}`,
      sellerId: profile.id,
      sellerName: profile.full_name,
      sellerShort: profile.short_name,
      phone: profile.phone_e164 ?? "App / WhatsApp",
      status: "active",
      attendant: "IA WhatsApp (Autônoma)",
      lastActivityAt: sortedRuns[0].at,
      ...summarizeAttendance(sortedRuns, synthesizedMessages, companyNameById),
    });
  }

  const allowlist = await buildAllowlistSummary(profilesById, blocks);
  const allowlistKeys = new Set(
    allowlist.map((a) => phoneKey(a.phone)).filter((k) => k.length > 0),
  );

  const externalCallers: ExternalCallerBlock[] = [];
  const liveMsgsByConv = new Map<string, LiveMsgRow[]>();
  const liveMsgRows = ((liveMsgsRes.data ?? []) as DbLiveMsgRow[]).map(liveMsgFromDb);
  for (const lm of liveMsgRows) {
    const list = liveMsgsByConv.get(lm.conversation_id) ?? [];
    list.push(lm);
    liveMsgsByConv.set(lm.conversation_id, list);
  }

  for (const lc of ((liveConvsRes.data ?? []) as DbLiveConvRow[]).map((row) => liveConvFromDb(row, liveMsgRows))) {
    const key = phoneKey(lc.phone);
    if (key && allowlistKeys.has(key)) continue;
    const msgs = (liveMsgsByConv.get(lc.id) ?? [])
      .slice()
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    const lastMsg = msgs.at(-1);
    const matchedCompanyName = lc.company_id ? companyNameById.get(lc.company_id) : undefined;

    externalCallers.push({
      peer: lc.phone,
      contactName: lc.contact_name || `Contato ${lc.phone.slice(-4)}`,
      lastMessageAt: lc.last_message_at ?? lastMsg?.created_at ?? new Date().toISOString(),
      lastMessageBody: lastMsg?.body ?? "Mensagem recebida fora da Lista de Acesso da equipe.",
      messagesCount: msgs.length,
      unreadCount: lc.unread_count ?? 1,
      matchedCompanyId: lc.company_id ?? undefined,
      matchedCompanyName,
      messages: msgs.slice(-15).map((m) => ({
        id: m.id,
        at: m.created_at,
        direction: m.direction,
        body: m.body,
      })),
    });
  }

  // null = não deu para consultar a Stevo; a tela não afirma nada nesse caso.
  const whatsappConnected = await getStevoStatusCached()
    .then((status) => (status.configured ? status.loggedIn : null))
    .catch(() => null);

  return {
    live: true,
    whatsappConnected,
    sessions: blocks,
    allowlist,
    externalCallers,
    learnedRules,
  };
}
