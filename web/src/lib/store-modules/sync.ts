import { storedCNPJ, storedWhatsApp } from "../br-ids";
import { applyStageRules, type AppConfig } from "../config";
import { getStage } from "../constants";
import { regionForUf } from "../regions";
import type { Company, Contact, DemoData } from "../types";
import { useUI } from "../ui-store";
import { emptyCrm, goToLogin, reportError } from "./helpers";
import { USE_SUPABASE, type AppState } from "./types";

export interface StoreBinding {
  getState: () => AppState;
  setState: (partial: Partial<AppState>) => void;
}

let storeBinding: StoreBinding | null = null;

export function bindStore(binding: StoreBinding) {
  storeBinding = binding;
}

function getBoundStore(): StoreBinding {
  if (!storeBinding) throw new Error("Store do CRM não inicializado.");
  return storeBinding;
}

let suppressAdvance = 0;

export function runWithoutAutoAdvance(fn: () => void) {
  suppressAdvance += 1;
  try {
    fn();
  } finally {
    suppressAdvance -= 1;
  }
}

export function queueAdvance(get: () => AppState, dealId?: string) {
  if (!dealId || suppressAdvance) return;
  queueMicrotask(async () => {
    const held = get().deals.find((d) => d.id === dealId);
    if (held?.autoAdvanceHold) return;
    const hops = await get()
      .autoAdvanceDeal(dealId)
      .catch((e) => {
        reportError(e, "Confira a etapa atual");
        return 0;
      });
    if (!hops) return;
    const deal = get().deals.find((d) => d.id === dealId);
    if (!deal) return;
    const name = getStage(deal.funnel, deal.stageId).nome;
    useUI.getState().toast(`Etapa alterada para ${name}`, {
      sub: hops > 1 ? "Etapas já cumpridas foram avançadas automaticamente" : "Critérios de saída cumpridos",
    });
  });
}

const actorAlias = new Map<string, string>();

export function setActorAliases(map: Record<string, string>) {
  for (const [from, to] of Object.entries(map)) actorAlias.set(from, to);
}

export function resolveActorAlias(userId: string): string {
  return actorAlias.get(userId) ?? userId;
}

let refreshSeq = 0;
/** Gravações em andamento: enquanto houver, a tela não é trocada pelo banco (evita piscar de volta). */
let inflight = 0;
/** Versão (ETag) do último CRM recebido: a releitura periódica só baixa de novo quando algo mudou. */
let snapshotEtag: string | null = null;
let lastPulseRev: string | null = null;

export function rememberSnapshotEtag(etag: string | null) {
  if (etag) snapshotEtag = etag;
}

/** Limpa estado e revisões em memória ao sair ou trocar de conta, evitando herdar dados da sessão anterior. */
export function resetClientSessionCache() {
  snapshotEtag = null;
  lastPulseRev = null;
  refreshSeq += 1;
  actorAlias.clear();
  getBoundStore().setState(emptyCrm());
}

/**
 * Sincronização leve a cada 15 s: consulta `/api/crm/pulse` (~150 bytes) e só dispara
 * `/api/crm/snapshot` quando a revisão do banco ou das notificações realmente mudou.
 */
export async function syncCrmIfChanged(): Promise<boolean> {
  if (!USE_SUPABASE || typeof window === "undefined" || inflight > 0) return false;
  const res = await fetch("/api/crm/pulse", { cache: "no-store" });
  if (res.status === 401) {
    goToLogin();
    return false;
  }
  if (!res.ok) throw new Error(`Pulso respondeu ${res.status}`);
  const pulse = (await res.json()) as { ok?: boolean; rev?: string };
  if (!pulse.ok || !pulse.rev) return refreshCrm({ ifChanged: true });
  if (lastPulseRev === null) {
    // Primeiro pulso após o carregamento inicial: memoriza a revisão sem baixar o snapshot de novo.
    lastPulseRev = pulse.rev;
    return true;
  }
  if (pulse.rev === lastPulseRev) return true;
  const ok = await refreshCrm({ ifChanged: true });
  if (ok) lastPulseRev = pulse.rev;
  return ok;
}

/**
 * Relê o CRM do banco. Depois de uma gravação a leitura é completa (a tela volta ao que está gravado);
 * a releitura periódica passa `ifChanged` e recebe 304, sem corpo, quando nada mudou.
 */
export async function refreshCrm(opts: { ifChanged?: boolean } = {}): Promise<boolean> {
  if (!USE_SUPABASE || typeof window === "undefined" || inflight > 0) return false;
  const mine = ++refreshSeq;
  const headers: Record<string, string> = opts.ifChanged && snapshotEtag ? { "If-None-Match": snapshotEtag } : {};
  const res = await fetch("/api/crm/snapshot", { cache: "no-store", headers });
  if (res.status === 401) {
    goToLogin();
    return false;
  }
  if (res.status === 304) return true;
  rememberSnapshotEtag(res.headers.get("ETag"));
  if (!opts.ifChanged) lastPulseRev = null;
  const body = (await res.json()) as {
    health?: { ok: boolean; detail?: string; reason?: string };
    snapshot?: Partial<DemoData> | null;
    actorMap?: Record<string, string> | null;
    config?: AppConfig;
    sessionUserId?: string;
  };
  if (!body.health?.ok || !body.snapshot) throw new Error(body.health?.detail || "O banco não respondeu.");
  if (body.actorMap) setActorAliases(body.actorMap);
  if (mine === refreshSeq && inflight === 0) {
    const store = getBoundStore();
    if (body.sessionUserId && store.getState().currentUserId !== body.sessionUserId) {
      store.setState({ currentUserId: body.sessionUserId });
    }
    store.getState().hydrateCrm(body.snapshot);
    if (body.config) adoptConfig(body.config);
  }
  return true;
}

/** Envia e só devolve depois da resposta; a recusa do servidor vira erro para a tela mostrar. */
export async function postJson<T>(url: string, body: unknown, refused: string): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || refused);
  return data;
}

export const postMutate = <T,>(body: unknown) => postJson<T>("/api/crm/mutate", body, "O banco recusou a gravação.");

/**
 * Salva o cadastro da empresa (e, se vier, o contato novo) esperando o banco responder.
 * Erro sobe para a tela; com sucesso, relê o CRM e reaplica as regras de etapa.
 */
export async function saveCompanyCadastro(
  id: string,
  patch: Partial<Company>,
  contact?: Omit<Contact, "id">,
  advance = true,
): Promise<void> {
  const store = getBoundStore();
  const clean: Partial<Company> = { ...patch };
  if (clean.cnpj !== undefined) clean.cnpj = storedCNPJ(clean.cnpj);
  if (clean.uf !== undefined) clean.regiao = regionForUf(clean.uf) || undefined;
  if (Object.keys(clean).length) {
    if (!USE_SUPABASE) store.getState().updateCompany(id, clean);
    else await postMutate({ action: "updateCompany", id, patch: clean });
  }
  if (contact) {
    const row = { ...contact, whatsapp: storedWhatsApp(contact.whatsapp) };
    if (!USE_SUPABASE) store.getState().addContact(row);
    else await postMutate({ action: "addContact", contact: row });
  }
  if (!USE_SUPABASE) return;
  await refreshCrm().catch(() => undefined);
  const get = () => store.getState();
  if (advance) queueAdvance(get, get().deals.find((d) => d.companyId === id && d.status === "aberta")?.id);
}

/** Cria ou edita uma rota (nome, vendedor e empresas). Gestor e admin. */
export async function saveSalesRoute(route: {
  id?: string;
  nome: string;
  ownerId?: string | null;
  companyIds?: string[];
}): Promise<string> {
  const { id } = await postMutate<{ id: string }>({ action: "saveSalesRoute", route });
  await refreshCrm().catch(() => undefined);
  return id;
}

export async function deleteSalesRoute(id: string): Promise<void> {
  await postMutate({ action: "deleteSalesRoute", id });
  await refreshCrm().catch(() => undefined);
}

/** Troca a configuração da tela e reaplica as regras de etapa. */
export function adoptConfig(config: AppConfig) {
  applyStageRules(config.stageRules);
  getBoundStore().setState({ config });
}

export async function postConfig(body: Record<string, unknown>) {
  if (!USE_SUPABASE) return null;
  const refused = "Não foi possível salvar a configuração.";
  const data = await postJson<{ error?: string; config?: AppConfig }>("/api/config", body, refused);
  if (!data.config) throw new Error(data.error || refused);
  return data.config;
}

/** Executa uma regra de negócio no banco (transação única) e relê o que ficou gravado. */
export async function sendCommand<T = unknown>(body: Record<string, unknown>): Promise<T> {
  inflight += 1;
  let result: T;
  try {
    result = (await postJson<{ result?: T }>("/api/crm/command", body, "Não foi possível concluir a operação.")).result as T;
  } finally {
    inflight -= 1;
  }
  await refreshCrm().catch(() => undefined);
  return result;
}

/**
 * Gravações simples: espera o banco antes de liberar a tela (evita sumiço em refresh no meio).
 * A UI otimista continua; se o banco recusar, volta ao que está gravado.
 */
export async function pushMutation(body: unknown) {
  if (!USE_SUPABASE || typeof window === "undefined") return;
  inflight += 1;
  let failed: unknown = null;
  try {
    await postMutate(body);
  } catch (e) {
    failed = e ?? new Error("Falha de rede ao salvar.");
  } finally {
    inflight -= 1;
  }
  if (failed) reportError(failed, "Não foi possível salvar");
  await refreshCrm().catch(() => undefined);
}

export async function commitRoute(command: { action: string; id: string; ownerId?: string; route?: unknown }) {
  inflight++;
  try {
    const result = await postMutate<{ id: string }>(command);
    if (result.id !== command.id) throw new Error("O banco não confirmou o plano. Confira as rotas antes de repetir.");
  } finally {
    inflight--;
  }
  const synced = await refreshCrm().catch(() => false);
  if (!synced) useUI.getState().toast("Gravado. Recarregue para atualizar as rotas.", { tone: "warn" });
  return command.id;
}
