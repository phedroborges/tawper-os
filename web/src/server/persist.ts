import { isValidLatLng } from "@/lib/geo";
import { validAmount } from "@/lib/money-input";
import { activityTypes as ACTIVITY_TO_DB, activityOrigins } from "./activity-map";
import "server-only";

import { regionForUf, UFS_POR_REGIAO } from "@/lib/regions";
import postgres from "postgres";
import { verifyStep, createStepTasks } from "./stage-policy";
import { stageKeyToDb } from "@/lib/crm-map";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import { isValidEmail, storedCNPJ, storedWhatsApp } from "@/lib/br-ids";
import { operatorAccounts } from "@/server/auth/operators";
import { setCompanyRoutes } from "@/server/sales-routes";
import type { Activity, ActivityType, Company, Contact, Deal, Papel, Prensa, Prioridade, Urgencia } from "@/lib/types";

const PRESS_TO_DB: Record<string, string> = {
  Própria: "own",
  "Comodato Tawper": "tawper_loan",
  "Comodato concorrente": "competitor_loan",
  "Não possui": "none",
};

const LEVEL_TO_DB: Record<string, string> = { Alta: "high", Média: "medium", Baixa: "low", Alto: "high", Médio: "medium", Baixo: "low" };

const ROLE_TO_DB: Record<string, string> = {
  Decisor: "decision_maker",
  Comprador: "buyer",
  Técnico: "technical",
  Mecânico: "mechanic",
  Financeiro: "financial",
  Almoxarifado: "warehouse",
  Influenciador: "influencer",
  Outro: "other",
};

const CHANNEL_TO_DB: Record<string, string> = {
  WhatsApp: "whatsapp",
  Ligação: "phone",
  "E-mail": "email",
  Presencial: "in_person",
};

let operatorCache: Record<string, string> | null = null;
let operatorInflight: Promise<Record<string, string>> | null = null;

/**
 * Traduz os ids da demo (u-murilo) para o id do perfil no banco, pelo e-mail, e mapeia cada perfil para ele mesmo.
 * Só lê: quem existe, nome, papel e senha são do painel Equipe; nada aqui cria usuário ou reativa alguém.
 */
async function loadOperators(): Promise<Record<string, string>> {
  const sb = getSupabaseAdmin();
  const profiles = await sb.from("profiles").select("id, email");
  if (profiles.error) throw new Error(profiles.error.message);
  const byEmail = new Map((profiles.data ?? []).map((row) => [String(row.email ?? "").toLowerCase(), row.id as string]));
  const map: Record<string, string> = {};
  for (const row of profiles.data ?? []) map[row.id as string] = row.id as string;
  for (const { user, email, legacyEmail } of operatorAccounts()) {
    const id = byEmail.get(email) ?? byEmail.get(legacyEmail);
    if (id) map[user.id] = id;
  }
  operatorCache = map;
  return map;
}

/** Depois de criar alguém no painel Equipe, para o próximo ensureOperators ler de novo. */
export function invalidateOperators() {
  operatorCache = null;
}

export async function ensureOperators(): Promise<Record<string, string>> {
  if (operatorCache) return operatorCache;
  if (!operatorInflight) {
    operatorInflight = loadOperators().finally(() => {
      operatorInflight = null;
    });
  }
  return operatorInflight;
}

export async function resolveOwner(ownerId: string | undefined, actors: Record<string, string>): Promise<string> {
  if (ownerId && actors[ownerId]) return actors[ownerId];
  if (ownerId && /^[0-9a-f-]{36}$/i.test(ownerId)) return ownerId;
  return actors["u-murilo"];
}

function cnpj(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  const stored = storedCNPJ(raw);
  if (!stored) throw new Error("CNPJ inválido. Informe 14 dígitos com dígitos verificadores corretos.");
  return stored;
}

function whatsapp(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  const stored = storedWhatsApp(raw);
  if (!stored) throw new Error("WhatsApp inválido. Use um celular brasileiro com DDD, no formato (64) 99999-9999.");
  return stored;
}

/** Região do Brasil pela UF. A linha em `regions` é criada na primeira vez que a região aparece. */
export async function regionIdForUf(uf?: string | null): Promise<string | null> {
  const name = regionForUf(uf);
  if (!name) return null;
  const sb = getSupabaseAdmin();
  const row = await sb.from("regions").select("id").eq("organization_id", TAWPER_ORG_ID).eq("name", name).maybeSingle();
  if (row.data?.id) return row.data.id as string;
  const created = await sb.from("regions").insert({ organization_id: TAWPER_ORG_ID, name, states: UFS_POR_REGIAO[name] }).select("id").maybeSingle();
  return (created.data?.id as string) ?? null;
}

export async function registerCompany(input: {
  actorId?: string;
  company: Partial<Company> & { nome: string };
  contacts: Omit<Contact, "id" | "companyId">[];
  firstActivity: { tipo: ActivityType; titulo: string; dueAt: string; prioridade?: Prioridade; descricao?: string; ownerId?: string };
}): Promise<{ company: Company; contacts: Contact[]; deal: Deal; activity: Activity }> {
  if ((input.company.latitude != null || input.company.longitude != null) &&
      !isValidLatLng({ lat: input.company.latitude, lng: input.company.longitude })) throw new Error("Confira latitude e longitude.");
  if (input.company.potencialMensal != null && !validAmount(input.company.potencialMensal)) throw new Error("Confira o potencial mensal em reais.");
  const sb = getSupabaseAdmin();
  const actors = await ensureOperators();
  const ownerId = await resolveOwner(input.company.ownerId ?? input.actorId, actors);
  const funnel = await sb.from("funnels").select("id").eq("organization_id", TAWPER_ORG_ID).eq("key", "aquisicao").single();
  if (funnel.error || !funnel.data) throw new Error(funnel.error?.message ?? "Funil de aquisição não encontrado.");
  const stage = await sb.from("stages").select("id, probability").eq("funnel_id", funnel.data.id).eq("key", "lead").single();
  if (stage.error || !stage.data) throw new Error(stage.error?.message ?? "Etapa Lead não encontrada.");

  const inserted = await sb
    .from("companies")
    .insert({
      organization_id: TAWPER_ORG_ID,
      trade_name: input.company.nome,
      legal_name: input.company.razaoSocial || input.company.nome,
      cnpj: cnpj(input.company.cnpj),
      status: "active",
      owner_id: ownerId,
      region_id: await regionIdForUf(input.company.uf),
      city: input.company.cidade || null,
      state: input.company.uf || null,
      postal_code: input.company.cep ? input.company.cep.replace(/\D/g, "").slice(0, 8) || null : null,
      address: input.company.endereco || null,
      latitude: input.company.latitude ?? null,
      longitude: input.company.longitude ?? null,
      geo_precision: input.company.latitude != null && input.company.geoPrecisao ? GEO_TO_DB[input.company.geoPrecisao] : null,
      industry: input.company.ramo || null,
      economic_group: input.company.grupo || null,
      source: input.company.origem || "manual",
      potential: input.company.potencial ? LEVEL_TO_DB[input.company.potencial] : null,
      monthly_potential: input.company.potencialMensal ?? null,
      harvesters_count: input.company.colhedoras ?? null,
      machine_models: input.company.modelos || null,
      press_type: input.company.prensa ? PRESS_TO_DB[input.company.prensa] : null,
      current_brand: input.company.marcaAtual || null,
      competitor: input.company.concorrente || null,
      urgency: LEVEL_TO_DB[input.company.urgencia ?? "Média"] ?? "medium",
      notes: input.company.observacoes || null,
    })
    .select("*")
    .single();
  if (inserted.error || !inserted.data) throw new Error(inserted.error?.message ?? "Falha ao gravar a empresa.");

  const companyId = inserted.data.id as string;
  const contacts: Contact[] = [];
  for (const c of input.contacts) {
    const row = await sb
      .from("contacts")
      .insert({
        organization_id: TAWPER_ORG_ID,
        company_id: companyId,
        name: c.nome,
        job_title: c.cargo || null,
        role: ROLE_TO_DB[c.papel] ?? "other",
        influence: c.influencia ?? 2,
        whatsapp_e164: whatsapp(c.whatsapp),
        email: contactEmail(c.email),
        preferred_channel: CHANNEL_TO_DB[c.canal] ?? "whatsapp",
        contact_allowed: c.autorizaContato,
        is_active: c.ativo,
      })
      .select("id")
      .single();
    if (row.error || !row.data) throw new Error(row.error?.message ?? "Falha ao gravar o contato.");
    contacts.push({ ...c, id: row.data.id as string, companyId, whatsapp: whatsapp(c.whatsapp) ?? undefined });
  }

  const dealRow = await sb
    .from("opportunities")
    .insert({
      organization_id: TAWPER_ORG_ID,
      company_id: companyId,
      owner_id: ownerId,
      funnel_id: funnel.data.id,
      stage_id: stage.data.id,
      title: `Prospecção — ${input.company.nome}`,
      status: "open",
      probability: stage.data.probability,
      currency: "BRL",
    })
    .select("id, created_at, stage_entered_at")
    .single();
  if (dealRow.error || !dealRow.data) throw new Error(dealRow.error?.message ?? "Falha ao gravar a oportunidade.");

  const activityOwner = await resolveOwner(input.firstActivity.ownerId ?? input.actorId, actors);
  const actRow = await sb
    .from("activities")
    .insert({
      organization_id: TAWPER_ORG_ID,
      company_id: companyId,
      opportunity_id: dealRow.data.id,
      type: ACTIVITY_TO_DB[input.firstActivity.tipo] ?? "other",
      title: input.firstActivity.titulo,
      description: input.firstActivity.descricao || null,
      owner_id: activityOwner,
      due_at: input.firstActivity.dueAt,
      priority: LEVEL_TO_DB[input.firstActivity.prioridade ?? "Média"] ?? "medium",
      status: "pending",
      origin: "manual",
    })
    .select("id, created_at")
    .single();
  if (actRow.error || !actRow.data) throw new Error(actRow.error?.message ?? "Falha ao gravar o próximo passo.");

  const now = inserted.data.created_at as string;
  const company: Company = {
    id: companyId,
    codigo: inserted.data.code as string,
    nome: input.company.nome,
    razaoSocial: input.company.razaoSocial || input.company.nome,
    cnpj: cnpj(input.company.cnpj) ?? undefined,
    status: "ativa",
    ownerId,
    regiao: regionForUf(input.company.uf) || undefined,
    cidade: input.company.cidade,
    uf: input.company.uf,
    cep: input.company.cep,
    endereco: input.company.endereco,
    latitude: input.company.latitude,
    longitude: input.company.longitude,
    ramo: input.company.ramo,
    origem: input.company.origem || "manual",
    urgencia: (input.company.urgencia ?? "Média") as Urgencia,
    colhedoras: input.company.colhedoras,
    prensa: input.company.prensa as Prensa | undefined,
    marcaAtual: input.company.marcaAtual,
    observacoes: input.company.observacoes,
    createdAt: now,
    updatedAt: inserted.data.updated_at as string,
  };

  const deal: Deal = {
    id: dealRow.data.id as string,
    companyId,
    ownerId,
    funnel: "aquisicao",
    stageId: "lead",
    titulo: `Prospecção — ${input.company.nome}`,
    status: "aberta",
    probabilidade: Number(stage.data.probability ?? 5),
    createdAt: dealRow.data.created_at as string,
    stageEnteredAt: dealRow.data.stage_entered_at as string,
    checklist: {},
    history: [{ stageId: "lead", enteredAt: dealRow.data.stage_entered_at as string, byId: ownerId }],
    ciclo: 1,
  };

  const activity: Activity = {
    id: actRow.data.id as string,
    companyId,
    dealId: deal.id,
    tipo: input.firstActivity.tipo,
    titulo: input.firstActivity.titulo,
    descricao: input.firstActivity.descricao,
    ownerId: activityOwner,
    dueAt: input.firstActivity.dueAt,
    prioridade: input.firstActivity.prioridade ?? "Média",
    status: "pendente",
    origem: "manual",
    createdAt: actRow.data.created_at as string,
  };

  return { company, contacts, deal, activity };
}

function isUuid(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export async function updateCompanyRecord(id: string, patch: Partial<Company>, actorId?: string) {
  if (!isUuid(id)) return;
  const sb = getSupabaseAdmin();
  const actors = await ensureOperators();
  const row: Record<string, unknown> = {};
  if (patch.nome != null) row.trade_name = patch.nome;
  if (patch.razaoSocial != null) row.legal_name = patch.razaoSocial;
  if (Object.prototype.hasOwnProperty.call(patch, "cnpj")) row.cnpj = cnpj(patch.cnpj);
  if (patch.cidade !== undefined) row.city = patch.cidade || null;
  if (patch.uf !== undefined) row.state = patch.uf || null;
  if (patch.cep !== undefined) row.postal_code = patch.cep ? patch.cep.replace(/\D/g, "").slice(0, 8) || null : null;
  if (patch.endereco !== undefined) row.address = patch.endereco || null;
  if (patch.latitude !== undefined || patch.longitude !== undefined) {
    if (!(patch.latitude === null && patch.longitude === null) && !isValidLatLng({ lat: patch.latitude, lng: patch.longitude }))
      throw new Error("Informe latitude e longitude válidas juntas.");
  }
  if (patch.latitude !== undefined) row.latitude = patch.latitude ?? null;
  if (patch.longitude !== undefined) row.longitude = patch.longitude ?? null;
  if (patch.ramo !== undefined) row.industry = patch.ramo || null;
  if (patch.origem != null) row.source = patch.origem;
  if (patch.urgencia) row.urgency = LEVEL_TO_DB[patch.urgencia] ?? "medium";
  if (patch.colhedoras !== undefined) row.harvesters_count = patch.colhedoras;
  if (patch.prensa) row.press_type = PRESS_TO_DB[patch.prensa] ?? null;
  if (patch.marcaAtual !== undefined) row.current_brand = patch.marcaAtual || null;
  if (patch.concorrente !== undefined) row.competitor = patch.concorrente || null;
  if (patch.observacoes !== undefined) row.notes = patch.observacoes || null;
  if (patch.potencial) row.potential = LEVEL_TO_DB[patch.potencial] ?? null;
  if (patch.potencialMensal !== undefined) {
    const v = patch.potencialMensal;
    if (v != null && !validAmount(v)) throw new Error("Confira o potencial mensal em reais.");
    row.monthly_potential = v || null;
  }
  if (patch.modelos !== undefined) row.machine_models = patch.modelos || null;
  if (patch.foco !== undefined) {
    row.is_focus = Boolean(patch.foco);
    row.focus_marked_at = patch.foco ? new Date().toISOString() : null;
  }
  if (patch.uf !== undefined) row.region_id = await regionIdForUf(patch.uf);
  if (patch.ownerId) row.owner_id = await resolveOwner(patch.ownerId, actors);
  if (Object.prototype.hasOwnProperty.call(patch, "cpf")) {
    const digits = (patch.cpf ?? "").replace(/\D/g, "");
    if (digits && digits.length !== 11) throw new Error("CPF precisa ter 11 dígitos.");
    row.cpf = digits || null;
  }
  if (patch.compra !== undefined) row.purchase_status = patch.compra === "Sim" ? "yes" : patch.compra === "Não" ? "no" : "unknown";
  if (patch.latitude === null) row.geo_precision = null;
  else if (patch.geoPrecisao !== undefined) row.geo_precision = patch.geoPrecisao ? GEO_TO_DB[patch.geoPrecisao] : null;
  if (patch.latitude !== undefined || patch.cidade !== undefined || patch.uf !== undefined) row.geo_checked_at = null;
  if (Array.isArray(patch.rotaIds)) await setCompanyRoutes(id, patch.rotaIds);
  if (!Object.keys(row).length) return;
  let upd = await sb.from("companies").update(row).eq("id", id).eq("organization_id", TAWPER_ORG_ID);
  if (upd.error && /is_focus|focus_marked_at/.test(upd.error.message)) throw new Error("Conta foco precisa da migration 0033 no banco.");
  if (upd.error && /geo_precision|geo_checked_at/.test(upd.error.message)) {
    // Banco ainda sem a migration 0031: grava o resto do cadastro.
    delete row.geo_precision;
    delete row.geo_checked_at;
    upd = await sb.from("companies").update(row).eq("id", id).eq("organization_id", TAWPER_ORG_ID);
  }
  if (upd.error) throw new Error(upd.error.message);
  await relocateIfNeeded(id, patch);
  void actorId;
}

/**
 * Mudou a cidade (ou o nome) sem trazer coordenada nova: procura o cliente de novo no Google,
 * a não ser que o local já tenha sido marcado à mão ou pelo CEP. Falha aqui não desfaz o cadastro.
 */
async function relocateIfNeeded(id: string, patch: Partial<Company>) {
  if (patch.latitude !== undefined) return;
  if (patch.cidade === undefined && patch.uf === undefined && patch.nome === undefined) return;
  try {
    const cur = await getSupabaseAdmin()
      .from("companies")
      .select("id, trade_name, legal_name, city, state, latitude, geo_precision, updated_at")
      .eq("id", id)
      .eq("organization_id", TAWPER_ORG_ID)
      .maybeSingle();
    const c = cur.data as { updated_at: string; id: string; trade_name: string; legal_name: string | null; city: string | null; state: string | null; latitude: number | null; geo_precision: string | null } | null;
    if (!c) return;
    const exact = c.latitude != null && (c.geo_precision === "manual" || c.geo_precision === "address");
    if (exact) return;
    const { locateCompany } = await import("@/server/geo/locate-companies");
    await locateCompany(c);
  } catch (error) {
    console.warn("[cadastro] não foi possível localizar o cliente no mapa", error instanceof Error ? error.message : error);
  }
}

const GEO_TO_DB: Record<NonNullable<Company["geoPrecisao"]>, string> = { manual: "manual", endereco: "address", nome: "place", cidade: "city" };

/** E-mail do contato: vazio vira null; formato inválido é recusado antes de gravar. */
function contactEmail(raw?: string | null): string | null {
  const email = raw?.trim();
  if (!email) return null;
  if (!isValidEmail(email)) throw new Error("E-mail do contato inválido. Use o formato nome@empresa.com.br.");
  return email;
}

export async function addContactRecord(contact: Omit<Contact, "id">, actorId?: string) {
  if (!isUuid(contact.companyId)) return null;
  const sb = getSupabaseAdmin();
  const actors = await ensureOperators();
  const row = await sb
    .from("contacts")
    .insert({
      organization_id: TAWPER_ORG_ID,
      company_id: contact.companyId,
      name: contact.nome,
      job_title: contact.cargo || null,
      role: ROLE_TO_DB[contact.papel as Papel] ?? "other",
      influence: contact.influencia ?? 2,
      whatsapp_e164: whatsapp(contact.whatsapp),
      email: contactEmail(contact.email),
      preferred_channel: CHANNEL_TO_DB[contact.canal] ?? "whatsapp",
      contact_allowed: contact.autorizaContato,
      relationship_owner_id: actorId ? await resolveOwner(actorId, actors) : null,
      is_active: contact.ativo,
    })
    .select("id")
    .single();
  if (row.error || !row.data) throw new Error(row.error?.message ?? "Falha ao gravar o contato.");
  return row.data.id as string;
}

/** Janela de 12 h em volta do prazo: duas tarefas iguais com prazo no mesmo dia contam como a mesma. */
export function duplicateDueWindow(dueAt: string) {
  const at = new Date(dueAt).getTime();
  if (Number.isNaN(at)) return null;
  return { from: new Date(at - 12 * 3_600_000).toISOString(), to: new Date(at + 12 * 3_600_000).toISOString() };
}

async function findPendingDuplicateActivity(companyId: string, titulo: string, dueAt: string) {
  const window = duplicateDueWindow(dueAt);
  const title = titulo.trim();
  if (!window || !title) return null;
  const found = await getSupabaseAdmin()
    .from("activities")
    .select("id")
    .eq("organization_id", TAWPER_ORG_ID)
    .eq("company_id", companyId)
    .eq("status", "pending")
    .eq("title", title)
    .gte("due_at", window.from)
    .lte("due_at", window.to)
    .limit(1)
    .maybeSingle();
  if (found.error) throw new Error(found.error.message);
  return found.data?.id ? String(found.data.id) : null;
}

export async function addActivityRecord(activity: {
  companyId: string;
  dealId?: string;
  tipo: ActivityType;
  titulo: string;
  descricao?: string;
  ownerId?: string;
  dueAt: string;
  prioridade?: Prioridade;
  origem?: Activity["origem"];
}, options?: { actorId?: string; actorType?: "user" | "ai"; requestId?: string }) {
  if (!isUuid(activity.companyId)) return null;
  // Mesma tarefa pendente (empresa + título + dia) não nasce duas vezes: testes e reenvios acumularam 6 a 7 cópias iguais.
  const repetida = await findPendingDuplicateActivity(activity.companyId, activity.titulo, activity.dueAt).catch(() => null);
  if (repetida) return repetida;
  const actors = await ensureOperators();
  const origin = activityOrigins[activity.origem ?? "manual"] ?? "manual";
  const ownerId = await resolveOwner(activity.ownerId, actors);
  const actorId = options?.actorId ? await resolveOwner(options.actorId, actors) : null;
  if (options?.actorType === "ai") {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL ausente para criar a atividade.");
    const sql = postgres(url, { max: 1, ssl: "require" });
    try {
      const rows = await sql.begin(async (tx) => {
        await tx`select app.crm_begin(${actorId}::uuid, 'ai')`;
        if (options.requestId) {
          await tx`select pg_advisory_xact_lock(hashtextextended(${options.requestId}, 0))`;
          const previous = await tx<{ entity_id: string }[]>`
            select entity_id::text
              from public.audit_events
             where organization_id = ${TAWPER_ORG_ID}::uuid and request_id = ${options.requestId}
             order by occurred_at desc
             limit 1
          `;
          if (previous[0]) return [{ id: previous[0].entity_id }];
          await tx`select set_config('app.request_id', ${options.requestId}, true)`;
        }
        return tx<{ id: string }[]>`
          insert into public.activities (
            organization_id, company_id, opportunity_id, type, title, description,
            owner_id, due_at, priority, status, origin
          ) values (
            ${TAWPER_ORG_ID}::uuid, ${activity.companyId}::uuid,
            ${activity.dealId && isUuid(activity.dealId) ? activity.dealId : null}::uuid,
            ${ACTIVITY_TO_DB[activity.tipo] ?? "other"}, ${activity.titulo}, ${activity.descricao || null},
            ${ownerId}::uuid, ${activity.dueAt}::timestamptz,
            ${LEVEL_TO_DB[activity.prioridade ?? "Média"] ?? "medium"}, 'pending', ${origin}
          ) returning id::text
        `;
      });
      if (!rows[0]) throw new Error("Falha ao gravar a atividade.");
      return rows[0].id;
    } finally {
      await sql.end({ timeout: 5 });
    }
  }
  const sb = getSupabaseAdmin();
  const row = await sb
    .from("activities")
    .insert({
      organization_id: TAWPER_ORG_ID,
      company_id: activity.companyId,
      opportunity_id: activity.dealId && isUuid(activity.dealId) ? activity.dealId : null,
      type: ACTIVITY_TO_DB[activity.tipo] ?? "other",
      title: activity.titulo,
      description: activity.descricao || null,
      owner_id: ownerId,
      due_at: activity.dueAt,
      priority: LEVEL_TO_DB[activity.prioridade ?? "Média"] ?? "medium",
      status: "pending",
      origin,
    })
    .select("id")
    .single();
  if (row.error || !row.data) throw new Error(row.error?.message ?? "Falha ao gravar a atividade.");
  return row.data.id as string;
}

export async function deleteCompanyRecord(id: string, actorId: string, reason: string) {
  const motivo = reason.trim();
  if (!isUuid(id)) throw new Error("Esta empresa ainda não está no banco.");
  if (motivo.length < 3) throw new Error("Informe o motivo da exclusão.");

  const sb = getSupabaseAdmin();
  const actors = await ensureOperators();
  const muriloId = actors["u-murilo"];
  const profileId = actors[actorId];
  if (!muriloId || !profileId || profileId !== muriloId) {
    throw new Error("Somente Murilo Louis pode excluir uma empresa.");
  }
  const profile = await sb.from("profiles").select("full_name").eq("id", profileId).maybeSingle();
  if (profile.error) throw new Error(profile.error.message);
  if (profile.data?.full_name !== "Murilo Louis") throw new Error("Somente Murilo Louis pode excluir uma empresa.");

  const company = await sb.from("companies").select("trade_name").eq("id", id).eq("organization_id", TAWPER_ORG_ID).maybeSingle();
  if (company.error) throw new Error(company.error.message);
  if (!company.data) throw new Error("Empresa não encontrada.");
  const tradeName = company.data.trade_name;

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL ausente para exclusão administrativa.");
  const sql = postgres(url, { max: 1, ssl: "require" });
  try {
    await sql.begin(async (tx) => {
      await tx`select set_config('app.admin_correction', 'on', true)`;
      await tx`select set_config('app.actor_type', 'user', true)`;
      await tx`select set_config('app.actor_id', ${profileId}, true)`;
      const deleted = await tx`
        delete from public.companies
        where id = ${id} and organization_id = ${TAWPER_ORG_ID}
        returning id
      `;
      if (!deleted.length) throw new Error("Empresa não encontrada.");
      await tx`
        insert into public.audit_events (
          organization_id, actor_id, actor_type, entity_type, entity_id, company_id, field, old_value, new_value
        ) values (
          ${TAWPER_ORG_ID}, ${profileId}, 'user', 'companies', ${id}, ${id}, 'exclusao_administrativa', ${tradeName}, ${motivo}
        )
      `;
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export async function moveDealRecord(input: {
  dealId: string;
  toStageId: string;
  expectedAt?: string;
  actorId?: string;
  actorType?: "user" | "ai";
  requestId?: string;
  checks?: Record<string, boolean>;
  nota?: string;
  tarefas?: {
    companyId: string;
    dealId?: string;
    tipo: ActivityType;
    titulo: string;
    descricao?: string;
    ownerId?: string;
    dueAt: string;
    prioridade?: Prioridade;
    origem?: Activity["origem"];
  }[];
}) {
  if (!isUuid(input.dealId)) throw new Error("Oportunidade inválida.");
  const sb = getSupabaseAdmin();
  const opp = await sb
    .from("opportunities")
    .select("id, funnel_id, stage_id, company_id, status")
    .eq("id", input.dealId)
    .eq("organization_id", TAWPER_ORG_ID)
    .maybeSingle();
  if (opp.error) throw new Error(opp.error.message);
  const opportunity = opp.data;
  if (!opportunity) throw new Error("Oportunidade não encontrada.");
  if (opportunity.status !== "open") throw new Error("Só é possível mover oportunidade aberta.");

  const current = await sb.from("stages").select("id, key, position").eq("id", opportunity.stage_id).maybeSingle();
  if (current.error) throw new Error(current.error.message);
  if (!current.data) throw new Error("Etapa atual não encontrada.");

  const wantedKeys = Array.from(new Set([input.toStageId, stageKeyToDb(input.toStageId)]));
  const found = await sb.from("stages").select("id, key, position, probability, is_terminal").eq("funnel_id", opportunity.funnel_id).in("key", wantedKeys).order("position", { ascending: true });
  if (found.error) throw new Error(found.error.message);
  const target = found.data?.[0];
  if (!target) throw new Error(`Etapa "${input.toStageId}" não encontrada no funil.`);
  if (target.id === opportunity.stage_id) return;
  if (target.is_terminal) throw new Error("Etapa terminal exige registrar a venda.");
  if (Number(target.position) < Number(current.data.position)) {
    throw new Error("Não é permitido voltar etapa.");
  }

  const actors = await ensureOperators();
  const actor = input.actorId ? await resolveOwner(input.actorId, actors) : null;
  const advancing = Number(target.position) > Number(current.data.position);
  const nota = input.nota;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL ausente para gravar a etapa.");

  const sql = postgres(url, { max: 1, ssl: "require" });
  try {
    await sql.begin(async (tx) => {
      await tx`select set_config('app.bypass_stage_rules', 'on', true)`;
      await tx`select app.crm_begin(${actor}::uuid, ${input.actorType === "ai" ? "ai" : "user"})`;
      if (input.requestId) {
        await tx`select pg_advisory_xact_lock(hashtextextended(${input.requestId}, 0))`;
        const previous = await tx<{ found: boolean }[]>`
          select true as found
            from public.audit_events
           where organization_id = ${TAWPER_ORG_ID}::uuid and request_id = ${input.requestId}
           limit 1
        `;
        if (previous[0]) return;
        await tx`select set_config('app.request_id', ${input.requestId}, true)`;
      }
      const checked = input.actorType === "ai" ? undefined : await verifyStep(tx, input, opportunity.stage_id);
      if (advancing) {
        const confirmedKeys = checked?.keys ?? Object.entries(input.checks ?? {}).filter(([, value]) => value === true).map(([key]) => key);
        if (confirmedKeys.length) {
          await tx`
            insert into public.opportunity_requirement_values (
              organization_id, opportunity_id, requirement_id, is_met, met_at, met_by, note
            )
            select ${TAWPER_ORG_ID}::uuid, ${input.dealId}::uuid, r.id, true, now(), ${actor}::uuid, ${nota ?? null}
              from public.stage_requirements r
             where r.stage_id = ${opportunity.stage_id}::uuid
               and r.kind = 'check'
               and r.key = any(${confirmedKeys}::text[])
            on conflict (opportunity_id, requirement_id)
            do update set is_met = true, met_at = now(), met_by = excluded.met_by, note = excluded.note
          `;
        }
      }
      const updated = await tx`
        update public.opportunities
           set stage_id = ${target.id}::uuid,
               stage_entered_at = now(),
               probability = ${Number(target.probability)}
         where id = ${input.dealId}::uuid
           and organization_id = ${TAWPER_ORG_ID}::uuid
           and stage_id = ${opportunity.stage_id}::uuid
        returning id
      `;
      if (!updated.length) throw new Error("A oportunidade mudou. Atualize o quadro.");
      if (checked) await createStepTasks(tx, input, actor, checked.ownerId, checked.companyId);
      const note = [nota, checked?.labels.length ? "Critérios confirmados: " + checked.labels.join(", ") : ""].filter(Boolean).join("\n");
      if (note) {
        await tx`
          update public.opportunity_stage_history
             set note = ${note}
           where opportunity_id = ${input.dealId}::uuid and left_at is null
        `;
      }
    });
  } finally {
    await sql.end({ timeout: 5 });
  }

  if (input.actorType !== "ai") return;
  for (const tarefa of input.tarefas ?? []) {
    await addActivityRecord({
      ...tarefa,
      companyId: tarefa.companyId || (opportunity.company_id as string),
      dealId: input.dealId,
    });
  }
}

export async function completeActivityRecord(
  id: string,
  resultado: string,
  next?: { tipo: ActivityType; titulo: string; dueAt: string; prioridade?: Prioridade; ownerId?: string; companyId: string; dealId?: string },
  options?: { actorId?: string; actorType?: "user" | "ai"; requestId?: string },
) {
  if (!isUuid(id)) return null;
  if (options?.actorType === "ai") {
    const actors = await ensureOperators();
    const actorId = options.actorId ? await resolveOwner(options.actorId, actors) : null;
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL ausente para concluir a atividade.");
    const sql = postgres(url, { max: 1, ssl: "require" });
    try {
      await sql.begin(async (tx) => {
        await tx`select app.crm_begin(${actorId}::uuid, 'ai')`;
        if (options.requestId) {
          await tx`select pg_advisory_xact_lock(hashtextextended(${options.requestId}, 0))`;
          const previous = await tx<{ found: boolean }[]>`
            select true as found
              from public.audit_events
             where organization_id = ${TAWPER_ORG_ID}::uuid and request_id = ${options.requestId}
             limit 1
          `;
          if (previous[0]) return;
          await tx`select set_config('app.request_id', ${options.requestId}, true)`;
        }
        const rows = await tx<{ id: string }[]>`
          update public.activities
             set status = 'done', outcome = ${resultado}, completed_at = now()
           where id = ${id}::uuid
             and organization_id = ${TAWPER_ORG_ID}::uuid
             and status = 'pending'
          returning id::text
        `;
        if (!rows.length) throw new Error("A tarefa não está mais pendente.");
      });
    } finally {
      await sql.end({ timeout: 5 });
    }
    if (!next) return null;
    return addActivityRecord(next, { ...options, requestId: options.requestId ? `${options.requestId}:next` : undefined });
  }
  const sb = getSupabaseAdmin();
  const upd = await sb.from("activities").update({ status: "done", outcome: resultado, completed_at: new Date().toISOString() }).eq("id", id).eq("organization_id", TAWPER_ORG_ID).eq("status", "pending");
  if (upd.error) throw new Error(upd.error.message);
  if (!next) return null;
  return addActivityRecord(next);
}
