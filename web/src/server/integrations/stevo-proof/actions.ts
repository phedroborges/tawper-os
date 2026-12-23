"use server";

import { isAdmin, isManager } from "@/lib/constants";
import type { User } from "@/lib/types";
import { requireSessionCookies, type Session } from "@/server/auth/session";
import { activeMember } from "@/server/auth/team";
import {
  getStevoQr,
  getStevoStatus,
  getStevoStatusCached,
  peekStevoStatus,
  ensureLiveWebhook,
  registerStevoWebhook,
  requestStevoPairing,
  revokeStevoMessage,
  sendStevoText,
  toStevoNumber,
  type StevoQr,
  type StevoStatus,
} from "./client";
import { agentPaused, pauseAgent, resumeAgent } from "./contacts";
import { appPublicUrl, assertProofEnabled, proofEnabled, signMessages, stevoConfigured, stevoInstance, testNumber, webhookPublicUrl } from "./config";
import { listMessages, recordSent, syncForwardedFlagsFromDebug, type ProofEventView } from "./events";
import { filterLiveForSession } from "./live-scope";
import {
  deleteLiveConversation,
  getLiveConversation,
  getLiveMessage,
  hideLiveMessage,
  listLiveConversations,
  listLiveMessagesFor,
  listLivePreviews,
  markLiveRead,
  markLiveRevoked,
  peerVariants,
  setLiveOwner,
  type LiveConversation,
} from "./live-store";

async function agentFromSession(session: Session): Promise<Agent> {
  const user = await activeMember(session.userId);
  if (!user) throw new Error("Perfil da sessão inválido.");
  // Administrador pode ter a função de vendedor (permissão à parte): aqui vale o que ele pode fazer.
  return { id: user.id, name: user.name, role: isAdmin(user) ? "admin" : user.role };
}

export type ProofSnapshot = {
  enabled: boolean;
  configured: boolean;
  status: StevoStatus;
  /** true quando a Stevo ainda não respondeu: o status chega depois, por /api/whatsapp/status. */
  statusPending?: boolean;
  qr: StevoQr;
  webhookUrl: string | null;
  publicUrl: string;
  instance: string;
  testNumber: string;
  webhook: unknown;
  events: ProofEventView[];
  conversations: LiveConversation[];
};

/**
 * Atendente que está usando a tela. Sem login (Fase 3) o perfil vem do seletor do app:
 * organiza o atendimento, não é controle de acesso (ADR-003).
 */
export type Agent = { id: string; name: string; role: User["role"] };

const emptyQr: StevoQr = { image: null, pairingCode: null, code: null };
const pendingStatus: StevoStatus = { configured: true, connected: false, loggedIn: false, proxy: false, name: "", phone: "" };

function checkAgent(agent: Agent) {
  if (!agent?.id || !agent.name) throw new Error("Escolha seu perfil de atendente no topo da tela.");
}

function peerOf(raw: string) {
  const peer = toStevoNumber(raw);
  if (!peer) throw new Error("Informe um celular brasileiro com DDD.");
  return peer;
}

/**
 * @param opts.fast abre a tela só com o banco: o status da Stevo entra se já estiver em cache;
 *   senão segue como pendente e a tela o busca depois, sem travar a abertura.
 */
export async function loadProofSnapshot(selectedPeer = "", opts: { fast?: boolean } = {}): Promise<ProofSnapshot> {
  const session = await requireSessionCookies();
  const enabled = proofEnabled();
  const configured = stevoConfigured();
  if (!enabled || !configured) {
    return {
      enabled,
      configured,
      status: await getStevoStatus(),
      qr: emptyQr,
      webhookUrl: webhookPublicUrl(),
      publicUrl: appPublicUrl(),
      instance: stevoInstance(),
      testNumber: testNumber(),
      webhook: null,
      events: [],
      conversations: [],
    };
  }
  const agent = await agentFromSession(session);
  const known = opts.fast ? peekStevoStatus() : null;
  if (opts.fast && !known) getStevoStatusCached().catch(() => undefined); // aquece o cache para a consulta da tela
  const pending = Boolean(opts.fast && !known);
  const [status, previews, history, conversations] = await Promise.all([
    opts.fast ? Promise.resolve(known ?? pendingStatus) : getStevoStatusCached(), listLivePreviews().catch(() => null),
    selectedPeer ? listLiveMessagesFor(peerVariants(selectedPeer)).catch(() => null) : Promise.resolve([]),
    listLiveConversations().catch(() => null),
  ]);
  const recent = previews ?? await listMessages();
  const merged = [...new Map([...recent, ...(history ?? [])].map((event) => [event.id, event])).values()]
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  const scoped = filterLiveForSession(merged, conversations ?? [], { userId: agent.id, role: agent.role });
  const qr = status.loggedIn || pending ? emptyQr : await getStevoQr().catch(() => emptyQr);
  // Em segundo plano: conferir o webhook na Stevo não pode atrasar a abertura da tela.
  if (status.loggedIn) ensureLiveWebhook().catch(() => false);
  syncForwardedFlagsFromDebug().catch(() => undefined);
  return {
    enabled,
    configured,
    status,
    statusPending: pending || undefined,
    qr,
    webhookUrl: webhookPublicUrl(),
    publicUrl: appPublicUrl(),
    instance: stevoInstance(),
    testNumber: testNumber(),
    webhook: null,
    ...scoped,
  };
}

export async function refreshProofQr() {
  await requireSessionCookies();
  assertProofEnabled();
  return getStevoQr();
}

export async function pairProofPhone(phone: string) {
  await requireSessionCookies();
  assertProofEnabled();
  return requestStevoPairing(phone);
}

export async function sendProofText(to: string, text: string, _agent?: Agent) {
  const session = await requireSessionCookies();
  assertProofEnabled();
  const agent = await agentFromSession(session);
  const body = text.trim();
  if (!body) throw new Error("Mensagem vazia.");
  checkAgent(agent);
  const peer = peerOf(to);
  // Banco fora do ar não pode impedir o atendente de responder.
  const conversation = await getLiveConversation(peer).catch(() => null);
  if (conversation?.ownerId && conversation.ownerId !== agent.id) {
    throw new Error(`Esta conversa está com ${conversation.ownerName || "outro atendente"}. Assuma ou peça a transferência para responder.`);
  }
  const outgoing = signMessages() ? `*${agent.name}:*\n${body}` : body;
  const sent = await sendStevoText(peer, outgoing);
  // A mensagem já saiu: falhar aqui não pode virar "não enviada". A tela mostra o estado real da IA.
  await pauseAgent(peer, agent.name).catch((error) => console.warn("[conversas] a IA não foi pausada", error instanceof Error ? error.message : error));
  await recordSent(sent.number, outgoing, { id: agent.id, name: agent.name }, sent.messageId);
  return sent;
}

/** Assumir (target = o próprio agente), transferir (target = outro) ou liberar para a fila (target = null). */
export async function assignProofConversation(peerRaw: string, target: { id: string; name: string } | null, _agent?: Agent) {
  const session = await requireSessionCookies();
  assertProofEnabled();
  const agent = await agentFromSession(session);
  checkAgent(agent);
  const peer = peerOf(peerRaw);
  const conversation = await getLiveConversation(peer);
  const owner = conversation?.ownerId ?? null;
  const manager = isManager(agent);
  const mine = owner === agent.id;
  const claimingFree = !owner && target?.id === agent.id;
  if (!manager && !mine && !claimingFree) {
    throw new Error(owner ? `Esta conversa está com ${conversation?.ownerName || "outro atendente"}. Só o responsável ou um gestor pode mudar.` : "Assuma a conversa antes de transferir.");
  }
  if (target) await pauseAgent(peer, target.name);
  else if (await agentPaused(peer)) await resumeAgent(peer);
  await setLiveOwner(peer, target);
  return { peer, owner: target };
}

export async function markProofRead(peerRaw: string, _agent?: Agent) {
  const session = await requireSessionCookies();
  assertProofEnabled();
  const agent = await agentFromSession(session);
  checkAgent(agent);
  const peer = peerOf(peerRaw);
  const conversation = await getLiveConversation(peer).catch(() => null);
  if (conversation && conversation.ownerId && conversation.ownerId !== agent.id) return;
  await markLiveRead(peer).catch(() => undefined);
}

async function checkCanEdit(peer: string, agent: Agent) {
  checkAgent(agent);
  const conversation = await getLiveConversation(peer);
  if (isManager(agent) || !conversation?.ownerId || conversation.ownerId === agent.id) return;
  throw new Error(`Esta conversa está com ${conversation.ownerName || "outro atendente"}. Só o responsável ou um gestor pode apagar.`);
}

/**
 * "me": some do Tawper (o celular continua com a mensagem, a Stevo não tem essa rota).
 * "everyone": apaga no WhatsApp do cliente; só mensagens enviadas pelo número.
 */
export async function deleteProofMessage(id: string, scope: "me" | "everyone", _agent?: Agent) {
  const session = await requireSessionCookies();
  assertProofEnabled();
  const agent = await agentFromSession(session);
  checkAgent(agent);
  const message = await getLiveMessage(id);
  if (!message) throw new Error("Mensagem não encontrada.");
  await checkCanEdit(message.peer, agent);
  if (scope === "me") {
    await hideLiveMessage({ id });
    return;
  }
  if (message.direction !== "out") throw new Error("Só dá para apagar para todos as mensagens enviadas por este número.");
  if (message.revoked) return;
  if (!message.externalId) throw new Error("Esta mensagem não tem o código do WhatsApp; só dá para apagar para você.");
  await revokeStevoMessage(message.peer, message.externalId);
  await markLiveRevoked({ id });
}

/** Apaga a conversa no Tawper. No celular ela continua: a Stevo não expõe apagar conversa. */
export async function deleteProofConversation(peerRaw: string, _agent?: Agent) {
  const session = await requireSessionCookies();
  assertProofEnabled();
  const agent = await agentFromSession(session);
  const peer = peerOf(peerRaw);
  await checkCanEdit(peer, agent);
  await deleteLiveConversation(peer);
}

export async function registerProofWebhook() {
  await requireSessionCookies();
  assertProofEnabled();
  return registerStevoWebhook();
}
