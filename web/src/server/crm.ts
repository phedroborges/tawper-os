import { loadRoutes } from "@/server/routes";
import { applyStageRules, type AppConfig } from "@/lib/config";
import { loadConfigSafe } from "@/server/config";
import "server-only";

import { regionForUf } from "@/lib/regions";
import { checklistFromRequirements, hasRetornoNote, stageKeyToUi } from "@/lib/crm-map";
import { getSupabaseAdmin, TAWPER_ORG_ID } from "@/lib/supabase/admin";
import type { Activity, AuditEntry, Canal, Company, Contact, Deal, DemoData, GeoPrecisao, Interaction, InteractionKind, SalesRoute, Strategy, User, Venda, WidgetGridPrefs } from "@/lib/types";
import { FUNNELS, USERS } from "@/lib/constants";
import { buildAgentPhoneLookup } from "@/server/auth/whatsapp-phone-fallback";
import { ensureOperators } from "@/server/persist";
import { listQuotes } from "@/server/quotes";

/** Tudo que a tela precisa do banco; vem sempre inteiro, nunca guardado no navegador. */
export type CrmSlice = Pick<DemoData, "companies" | "contacts" | "deals" | "activities" | "users" | "quotes" | "interactions" | "audit" | "strategies" | "strategyHistory" | "routes" | "salesRoutes" | "vendas">;

const CHANNEL_FROM_DB: Record<string, Canal> = { whatsapp: "WhatsApp", phone: "Ligação", email: "E-mail", visit: "Visita", meeting: "Reunião", note: "Nota", system: "Sistema", ai: "IA" };
const KIND_FROM_DB: Record<string, InteractionKind> = { nudge: "cobranca", message: "note" };
const ENTITY_LABEL: Record<string, string> = {
  companies: "Empresa", contacts: "Contato", opportunities: "Oportunidade", activities: "Atividade", standby_periods: "Espera", quotes: "Orçamento", strategy_versions: "Estratégia",
  opportunity_requirement_values: "Critério", sales: "Venda", company_relationships: "Vínculo", ai_suggestions: "Sugestão", route_plans: "Rota", stages: "Etapa", funnels: "Funil", stage_requirements: "Critério de etapa",
};
const FIELD_LABEL: Record<string, string> = {
  created: "criado(a)", deleted: "excluído(a)", status: "Status", stage_id: "Etapa", owner_id: "Responsável", due_at: "Prazo", is_met: "Cumprido", trade_name: "Nome fantasia", legal_name: "Razão social",
  estimated_value: "Valor estimado", realized_value: "Valor realizado", close_reason: "Motivo de encerramento", outcome: "Resultado", title: "Título", priority: "Prioridade", city: "Cidade", state: "UF",
  discount_pct: "Desconto %", sent_to_contact_id: "Enviado para", sent_at: "Enviado em", sent_by: "Enviado por", sent_via: "Enviado por meio de", decided_at: "Decidido em",
  completed_at: "Concluída em", closed_at: "Encerrada em", stage_entered_at: "Entrou na etapa em", probability: "Probabilidade", number: "Número",
  customer_since: "Cliente desde", loss_reason: "Motivo da perda", review_activity_id: "Tarefa de reavaliação", payment_terms: "Pagamento", validity_days: "Validade (dias)", review_at: "Reavaliação", ended_at: "Fim da espera", end_outcome: "Desfecho da espera",
};

export type DbHealth =
  | { ok: true; organization: string; funnels: number; stages: number; companies: number }
  | { ok: false; reason: "missing_env" | "missing_schema" | "error"; detail: string };

const PRESS: Record<string, Company["prensa"]> = {
  own: "Própria",
  tawper_loan: "Comodato Tawper",
  competitor_loan: "Comodato concorrente",
  none: "Não possui",
};

const STATUS: Record<string, Company["status"]> = {
  active: "ativa",
  standby: "espera",
  lost: "perdida",
  archived: "arquivada",
  merged: "arquivada",
};

function asCoord(value: unknown) {
  if (value == null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

const DEAL_STATUS: Record<string, Deal["status"]> = {
  open: "aberta",
  won: "ganha",
  lost: "perdida",
  suspended: "suspensa",
};

const ROLE: Record<string, User["role"]> = {
  admin: "admin",
  gestor: "gestor",
  vendedor: "vendedor",
  representante: "representante",
};

export async function getDbHealth(): Promise<DbHealth> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { ok: false, reason: "missing_env", detail: "Variáveis do Supabase ausentes." };
  }
  try {
    const sb = getSupabaseAdmin();
    const [org, funnels, stages, companies] = await Promise.all([
      sb.from("organizations").select("name").eq("id", TAWPER_ORG_ID).maybeSingle(),
      sb.from("funnels").select("id", { count: "exact", head: true }).eq("organization_id", TAWPER_ORG_ID),
      sb.from("stages").select("id", { count: "exact", head: true }).eq("organization_id", TAWPER_ORG_ID),
      sb.from("companies").select("id", { count: "exact", head: true }).eq("organization_id", TAWPER_ORG_ID).neq("status", "merged"),
    ]);
    if (org.error) {
      if (org.error.code === "PGRST205" || /schema cache|does not exist/i.test(org.error.message)) {
        return { ok: false, reason: "missing_schema", detail: org.error.message };
      }
      return { ok: false, reason: "error", detail: org.error.message };
    }
    if (!org.data) return { ok: false, reason: "missing_schema", detail: "Organização semente não encontrada." };
    return {
      ok: true,
      organization: org.data.name,
      funnels: funnels.count ?? 0,
      stages: stages.count ?? 0,
      companies: companies.count ?? 0,
    };
  } catch (e) {
    return { ok: false, reason: "error", detail: e instanceof Error ? e.message : String(e) };
  }
}

export async function loadCrmSnapshot(): Promise<CrmSlice> {
  const sb = getSupabaseAdmin();
  const [companiesRes, contactsRes, oppsRes, stagesRes, activitiesRes, membershipsRes, profilesRes, funnelsRes, stageReqsRes, reqValsRes, historyRes, quotes, routes, detailRows, salesRoutesRes, routeMemberships, salesRes] = await Promise.all([
    pagedRes("companies", "*", { order: "created_at", notStatus: "merged" }),
    pagedRes("contacts", "*", { order: "created_at" }),
    pagedRes("opportunities", "*", { order: "created_at" }),
    sb.from("stages").select("id, key, funnel_id").eq("organization_id", TAWPER_ORG_ID),
    pagedRes("activities", "*", { order: "due_at", desc: true, max: 6000 }),
    sb.from("memberships").select("profile_id, role, is_admin").eq("organization_id", TAWPER_ORG_ID).eq("is_active", true),
    sb.from("profiles").select("id, email, full_name, short_name, title, phone_e164, avatar_color, avatar_url, dashboard_layout"),
    sb.from("funnels").select("id, key").eq("organization_id", TAWPER_ORG_ID),
    sb.from("stage_requirements").select("id, key").eq("organization_id", TAWPER_ORG_ID),
    pagedRes("opportunity_requirement_values", "opportunity_id, requirement_id, is_met", { order: "updated_at" }),
    sb.from("opportunity_stage_history").select("opportunity_id, note").is("left_at", null),
    listQuotes(),
    loadRoutes(),
    loadDealDetailRows(),
    sb.from("sales_routes").select("id, name, owner_id").eq("organization_id", TAWPER_ORG_ID),
    loadRouteMemberships(),
    pagedRes("sales", "*", { order: "sold_at" }),
  ]);
  // Sem a migration 0030 a tabela de rotas não existe: segue sem rota.
  const salesRoutes: SalesRoute[] = (salesRoutesRes.error ? [] : salesRoutesRes.data ?? [])
    .map((r) => ({ id: r.id as string, nome: r.name as string, ownerId: (r.owner_id as string | null) ?? undefined }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const routeNames = new Map(salesRoutes.map((r) => [r.id, r.nome]));
  // Sem a migration 0031 vale a rota única da 0030 (companies.route_id).
  const routesByCompany = routeMemberships ?? new Map<string, string[]>();
  const rotaIdsOf = (row: Row) => {
    const ids = routeMemberships ? routesByCompany.get(row.id as string) ?? [] : row.route_id ? [row.route_id as string] : [];
    return ids.filter((id) => routeNames.has(id)).sort((a, b) => routeNames.get(a)!.localeCompare(routeNames.get(b)!, "pt-BR"));
  };

  for (const r of [companiesRes, contactsRes, oppsRes, stagesRes, activitiesRes]) {
    if (r.error) throw new Error(r.error.message);
  }

  const holdByDeal = new Set<string>();
  for (const row of historyRes.data ?? []) {
    if (hasRetornoNote(row.note as string | null)) holdByDeal.add(row.opportunity_id as string);
  }

  const stageKey = new Map((stagesRes.data ?? []).map((s) => [s.id as string, s.key as string]));
  const requirementKey = new Map((stageReqsRes.data ?? []).map((r) => [r.id as string, r.key as string]));
  const requirementsByDeal = new Map<string, { key: string; isMet: boolean }[]>();
  for (const row of reqValsRes.data ?? []) {
    const key = requirementKey.get(row.requirement_id as string);
    if (!key) continue;
    const dealId = row.opportunity_id as string;
    const list = requirementsByDeal.get(dealId) ?? [];
    list.push({ key, isMet: Boolean(row.is_met) });
    requirementsByDeal.set(dealId, list);
  }
  const profileById = new Map((profilesRes.data ?? []).map((p) => [p.id as string, p]));
  const memberships = membershipsRes.data ?? [];
  const lookupAgentPhone = buildAgentPhoneLookup();

  const users: User[] = memberships.length
    ? memberships.map((m) => {
        const p = profileById.get(m.profile_id as string);
        const name = p?.full_name ?? "Usuário";
        const short = p?.short_name ?? name.split(" ")[0];
        const profileId = m.profile_id as string;
        const phone = (p?.phone_e164 ?? "") || lookupAgentPhone({ id: profileId, name, short });
        return {
          id: profileId,
          name,
          short,
          role: ROLE[(m.role as string) ?? "vendedor"] ?? "vendedor",
          isAdmin: Boolean((m as { is_admin?: boolean }).is_admin) || m.role === "admin",
          title: p?.title ?? "",
          initials: short.slice(0, 2).toUpperCase(),
          color: p?.avatar_color ?? "#123a7b",
          avatarUrl: (p?.avatar_url as string) || undefined,
          email: (p?.email as string) || undefined,
          phone,
          regions: [],
          dashboardLayout:
            p?.dashboard_layout && typeof p.dashboard_layout === "object"
              ? (p.dashboard_layout as Record<string, WidgetGridPrefs>)
              : undefined,
        };
      })
    : USERS;

  const ownerToDemo = new Map<string, string>();
  if (!memberships.length) {
    for (const u of USERS) ownerToDemo.set(u.id, u.id);
  }

  const companies: Company[] = (companiesRes.data ?? []).map((row) => ({
    id: row.id as string,
    codigo: row.code as string,
    nome: row.trade_name as string,
    razaoSocial: (row.legal_name as string) ?? "",
    cnpj: (row.cnpj as string) ?? undefined,
    cpf: (row.cpf as string) ?? undefined,
    rotaIds: rotaIdsOf(row),
    rotas: rotaIdsOf(row).map((id) => routeNames.get(id)!),
    geoPrecisao: GEO_FROM_DB[(row.geo_precision as string) ?? ""] ?? undefined,
    compra: row.purchase_status === "yes" ? "Sim" : row.purchase_status === "no" ? "Não" : row.purchase_status === "unknown" ? "Não sei" : undefined,
    status: STATUS[(row.status as string) ?? "active"] ?? "ativa",
    ownerId: (row.owner_id as string) ?? users[0]?.id,
    regiao: regionForUf(row.state as string) || undefined,
    cidade: (row.city as string) ?? undefined,
    uf: (row.state as string) ?? undefined,
    cep: (row.postal_code as string) ?? undefined,
    endereco: (row.address as string) ?? undefined,
    latitude: asCoord(row.latitude),
    longitude: asCoord(row.longitude),
    ramo: (row.industry as string) ?? undefined,
    grupo: (row.economic_group as string) ?? undefined,
    origem: (row.source as string) ?? "manual",
    potencial: row.potential === "high" ? "Alto" : row.potential === "low" ? "Baixo" : row.potential ? "Médio" : undefined,
    potencialMensal: row.monthly_potential != null ? Number(row.monthly_potential) : undefined,
    foco: row.is_focus === true,
    focoDesde: (row.focus_marked_at as string) ?? undefined,
    colhedoras: row.harvesters_count != null ? Number(row.harvesters_count) : undefined,
    modelos: (row.machine_models as string) ?? undefined,
    prensa: PRESS[(row.press_type as string) ?? ""] ?? undefined,
    marcaAtual: (row.current_brand as string) ?? undefined,
    concorrente: (row.competitor as string) ?? undefined,
    urgencia: row.urgency === "high" ? "Alta" : row.urgency === "low" ? "Baixa" : "Média",
    observacoes: (row.notes as string) ?? undefined,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    clienteDesde: (row.customer_since as string) ?? undefined,
    motivoPerda: (row.loss_reason as string) ?? undefined,
    motivoArquivo: (row.archived_reason as string) ?? undefined,
    arquivadoEm: (row.archived_at as string) ?? undefined,
  }));

  const PAPEL: Record<string, Contact["papel"]> = {
    decision_maker: "Decisor",
    buyer: "Comprador",
    technical: "Técnico",
    mechanic: "Mecânico",
    financial: "Financeiro",
    warehouse: "Almoxarifado",
    influencer: "Influenciador",
    other: "Outro",
  };
  const CHANNEL: Record<string, Contact["canal"]> = {
    whatsapp: "WhatsApp",
    phone: "Ligação",
    email: "E-mail",
    in_person: "Presencial",
  };

  const contacts: Contact[] = (contactsRes.data ?? []).map((row) => ({
    id: row.id as string,
    companyId: row.company_id as string,
    nome: row.name as string,
    cargo: (row.job_title as string) ?? "",
    papel: PAPEL[(row.role as string) ?? "other"] ?? "Outro",
    influencia: (Number(row.influence) as 1 | 2 | 3) || 2,
    whatsapp: (row.whatsapp_e164 as string) ?? undefined,
    email: (row.email as string) ?? undefined,
    canal: CHANNEL[(row.preferred_channel as string) ?? "whatsapp"] ?? "WhatsApp",
    autorizaContato: Boolean(row.contact_allowed),
    ativo: Boolean(row.is_active),
  }));

  const FUNNEL_KEY: Record<string, Deal["funnel"]> = {};
  for (const f of funnelsRes.data ?? []) FUNNEL_KEY[f.id as string] = f.key as Deal["funnel"];

  const deals: Deal[] = (oppsRes.data ?? []).map((row) => ({
    id: row.id as string,
    companyId: row.company_id as string,
    ownerId: row.owner_id as string,
    funnel: FUNNEL_KEY[row.funnel_id as string] ?? "aquisicao",
    stageId: stageKeyToUi(stageKey.get(row.stage_id as string) ?? "lead"),
    titulo: row.title as string,
    valor: row.estimated_value != null ? Number(row.estimated_value) : undefined,
    probabilidade: Number(row.probability ?? 0),
    previsaoFechamento: (row.expected_close_date as string) ?? undefined,
    status: DEAL_STATUS[(row.status as string) ?? "open"] ?? "aberta",
    motivo: (row.close_reason as string) ?? undefined,
    createdAt: row.created_at as string,
    stageEnteredAt: row.stage_entered_at as string,
    closedAt: (row.closed_at as string) ?? undefined,
    valorRealizado: row.realized_value != null ? Number(row.realized_value) : undefined,
    checklist: checklistFromRequirements(requirementsByDeal.get(row.id as string) ?? []),
    history: [],
    ciclo: Number(row.cycle ?? 1),
    objecao: (row.objection as string) ?? undefined,
    autoAdvanceHold: holdByDeal.has(row.id as string),
  }));

  const ACT_TYPE: Record<string, import("@/lib/types").ActivityType> = {
    call: "Ligação",
    whatsapp: "WhatsApp",
    email: "E-mail",
    visit: "Visita",
    meeting: "Reunião",
    quote: "Cotação",
    homologation: "Homologação",
    registration: "Cadastro",
    support: "Suporte",
    other: "Outro",
  };

  const activities = (activitiesRes.data ?? []).map((row): Activity => ({
    id: row.id as string,
    companyId: row.company_id as string,
    dealId: (row.opportunity_id as string) ?? undefined,
    tipo: ACT_TYPE[(row.type as string) ?? "other"] ?? "Outro",
    titulo: row.title as string,
    descricao: (row.description as string) ?? undefined,
    ownerId: row.owner_id as string,
    dueAt: row.due_at as string,
    prioridade: row.priority === "high" ? "Alta" : row.priority === "low" ? "Baixa" : "Média",
    status: row.status === "done" ? "concluida" : row.status === "cancelled" ? "cancelada" : "pendente",
    origem: (row.origin as "manual" | "regra" | "ia" | "integracao") ?? "manual",
    createdAt: row.created_at as string,
    completedAt: (row.completed_at as string) ?? undefined,
    resultado: (row.outcome as string) ?? undefined,
  }));

  void ownerToDemo;
  const extra = mapDealDetails({ companies, deals, users, stageKey, stagesRows: stagesRes.data ?? [] }, detailRows);
  const ownerOfDeal = new Map(extra.deals.map((d) => [d.id, d.ownerId]));
  const vendas: Venda[] = (salesRes.error ? [] : salesRes.data ?? []).map((row) => ({
    id: row.id as string,
    companyId: row.company_id as string,
    dealId: (row.opportunity_id as string) ?? undefined,
    sellerId: (row.seller_id as string) ?? ownerOfDeal.get(row.opportunity_id as string) ?? undefined,
    valor: Number(row.amount) || 0,
    at: row.sold_at as string,
    tipo: row.kind === "first_sale" ? "primeira" : "recompra",
    origem: row.opportunity_id ? "funil" : "importada",
    descricao: (row.notes as string) ?? undefined,
  }));
  return { companies: extra.companies, contacts, deals: extra.deals, activities, users, quotes, routes, salesRoutes, vendas, interactions: extra.interactions, audit: extra.audit, strategies: extra.strategies, strategyHistory: extra.strategyHistory };
}

export type CrmBootstrap = {
  health: DbHealth;
  snapshot: CrmSlice | null;
  actorMap: Record<string, string> | null;
  config?: AppConfig;
};

const SNAPSHOT_TTL_MS = 5_000;
let snapshotGen = 0;
let snapshotCache: { gen: number; at: number; body: CrmBootstrap } | null = null;
let snapshotPending: { gen: number; promise: Promise<CrmBootstrap> } | null = null;

export function invalidateCrmReadCache() {
  snapshotGen += 1;
  snapshotCache = null;
}

async function buildCrmBootstrap(): Promise<CrmBootstrap> {
  try {
    const [health, actorMap, snapshot, config] = await Promise.all([
      getDbHealth(), ensureOperators(), loadCrmSnapshot(), loadConfigSafe(),
    ]);
    if (!health.ok) return { health, snapshot: null, actorMap: null };
    applyStageRules(config.stageRules);
    return { health, snapshot, actorMap, config };
  } catch (e) {
    return {
      health: { ok: false, reason: "error", detail: e instanceof Error ? e.message : String(e) },
      snapshot: null,
      actorMap: null,
    };
  }
}

/** Saúde + operadores + snapshot em paralelo, reutilizados por alguns segundos. */
export function readCrmBootstrap(): Promise<CrmBootstrap> {
  const now = Date.now();
  if (snapshotCache && snapshotCache.gen === snapshotGen && now - snapshotCache.at < SNAPSHOT_TTL_MS) {
    return Promise.resolve(snapshotCache.body);
  }
  if (snapshotPending && snapshotPending.gen === snapshotGen) return snapshotPending.promise;
  const gen = snapshotGen;
  const promise = buildCrmBootstrap()
    .then((body) => {
      if (gen === snapshotGen && body.health.ok) snapshotCache = { gen, at: Date.now(), body };
      return body;
    })
    .finally(() => {
      if (snapshotPending?.gen === gen) snapshotPending = null;
    });
  snapshotPending = { gen, promise };
  return promise;
}

type Row = Record<string, unknown>;

/** O banco devolve no máximo 1000 linhas por consulta: lê em páginas até acabar (ou até o teto `max`). */
async function selectPaged(table: string, columns: string, opts: { order: string; desc?: boolean; max?: number; notStatus?: string }): Promise<Row[]> {
  const sb = getSupabaseAdmin();
  const out: Row[] = [];
  const max = opts.max ?? 20_000;
  for (let from = 0; from < max; from += 1000) {
    let q = sb.from(table).select(columns).eq("organization_id", TAWPER_ORG_ID);
    if (opts.notStatus) q = q.neq("status", opts.notStatus);
    // O desempate por id mantém as páginas estáveis quando há muitas linhas com a mesma data.
    const res = await q.order(opts.order, { ascending: !opts.desc }).order("id").range(from, Math.min(from + 999, max - 1));
    if (res.error) throw new Error(res.error.message);
    const rows = (res.data ?? []) as unknown as Row[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

/** Mesmo formato de uma consulta direta ({ data, error }), para o restante do código não mudar. */
const GEO_FROM_DB: Record<string, GeoPrecisao> = { manual: "manual", address: "endereco", place: "nome", city: "cidade" };

/** Empresas de cada rota (0031). Sem a tabela, devolve null e vale a rota única de companies.route_id. */
async function loadRouteMemberships(): Promise<Map<string, string[]> | null> {
  try {
    const rows = await selectPaged("sales_route_companies", "id, route_id, company_id", { order: "created_at" });
    const byCompany = new Map<string, string[]>();
    for (const r of rows) {
      const list = byCompany.get(r.company_id as string) ?? [];
      list.push(r.route_id as string);
      byCompany.set(r.company_id as string, list);
    }
    return byCompany;
  } catch {
    return null;
  }
}

async function pagedRes(table: string, columns: string, opts: Parameters<typeof selectPaged>[2]) {
  return { data: await selectPaged(table, columns, opts), error: null as { message: string } | null };
}

/** Histórico de etapas, critérios cumpridos, espera, estratégia, linha do tempo e auditoria: tudo vem do banco. */
async function loadDealDetailRows() {
  const org = TAWPER_ORG_ID;
  const [history, standbys, strategies, versions, interactions, audit] = await Promise.all([
    selectPaged("opportunity_stage_history", "opportunity_id, stage_id, entered_at, left_at, entered_by, actor_type", { order: "entered_at" }),
    getSupabaseAdmin().from("standby_periods").select("*").eq("organization_id", org).is("ended_at", null),
    getSupabaseAdmin().from("strategies").select("id, company_id, current_version_id").eq("organization_id", org),
    getSupabaseAdmin().from("strategy_versions").select("*").eq("organization_id", org).order("version", { ascending: false }),
    pagedRes("interactions", "*", { order: "occurred_at", desc: true, max: 4000 }),
    getSupabaseAdmin().from("audit_events").select("*").eq("organization_id", org).order("occurred_at", { ascending: false }).limit(800),
  ]);
  for (const r of [standbys, strategies, versions, interactions, audit]) if (r.error) throw new Error(r.error.message);
  return { history, standbys, strategies, versions, interactions, audit };
}

function mapDealDetails(input: { companies: Company[]; deals: Deal[]; users: User[]; stageKey: Map<string, string>; stagesRows: Row[] }, rows: Awaited<ReturnType<typeof loadDealDetailRows>>) {
  const { stageKey } = input;
  const { history, standbys, strategies, versions, interactions, audit } = rows;

  const historyBy = new Map<string, Deal["history"]>();
  for (const h of history) {
    const list = historyBy.get(h.opportunity_id as string) ?? [];
    list.push({
      stageId: stageKeyToUi(stageKey.get(h.stage_id as string) ?? "lead"),
      enteredAt: h.entered_at as string,
      leftAt: (h.left_at as string) ?? undefined,
      byId: (h.entered_by as string) ?? (h.actor_type === "ai" ? "ia" : "sistema"),
    });
    historyBy.set(h.opportunity_id as string, list);
  }
  const deals = input.deals.map((d) => ({ ...d, history: historyBy.get(d.id) ?? [] }));

  const standbyBy = new Map((standbys.data ?? []).map((s) => [s.company_id as string, s]));
  const companies = input.companies.map((c) => {
    const s = standbyBy.get(c.id);
    return s ? { ...c, standby: { motivo: s.reason as string, inicio: s.started_at as string, reavaliacao: s.review_at as string, responsavelId: s.responsible_id as string, condicao: s.resume_condition as string } } : c;
  });

  const toStrategy = (v: Row, companyId: string): Strategy => ({
    companyId,
    objetivo: v.objective as string,
    diagnostico: (v.diagnosis as string) ?? "",
    barreira: (v.barrier as string) ?? "",
    estrategia: v.strategy as string,
    resultadoEsperado: (v.expected_result as string) ?? "",
    definidoPorId: (v.defined_by as string) ?? "sistema",
    revisadaEm: v.reviewed_at as string,
    proximaRevisao: (v.next_review_at as string) ?? "",
    versao: Number(v.version),
    origem: v.origin === "ai_approved" ? "ia-aprovada" : "manual",
  });
  const companyOfStrategy = new Map((strategies.data ?? []).map((s) => [s.id as string, s]));
  const strategiesOut: Strategy[] = [];
  const historyOut: Strategy[] = [];
  for (const v of versions.data ?? []) {
    const parent = companyOfStrategy.get(v.strategy_id as string);
    if (!parent) continue;
    (parent.current_version_id === v.id ? strategiesOut : historyOut).push(toStrategy(v, parent.company_id as string));
  }

  const interactionsOut: Interaction[] = (interactions.data ?? []).map((i) => ({
    id: i.id as string,
    companyId: i.company_id as string,
    dealId: (i.opportunity_id as string) ?? undefined,
    canal: CHANNEL_FROM_DB[i.channel as string] ?? "Sistema",
    at: i.occurred_at as string,
    autorId: (i.author_id as string) ?? (i.actor_type === "ai" ? "ia" : "sistema"),
    titulo: i.title as string,
    conteudo: (i.content as string) ?? undefined,
    kind: (KIND_FROM_DB[i.kind as string] ?? i.kind) as InteractionKind,
  }));

  const stageName = new Map(input.stagesRows.map((s) => [s.id as string, (s.key as string)]));
  const userName = new Map(input.users.map((u) => [u.id, u.name]));
  const uuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const stageLabel = new Map<string, string>();
  for (const f of Object.values(FUNNELS)) for (const st of f.stages) stageLabel.set(st.id, st.nome);
  const isoLike = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
  const dateFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const MONEY = new Set(["estimated_value", "realized_value", "list_price", "rental_price", "amount", "unit_price", "monthly_potential", "net_total", "gross_total"]);
  const VALUE_LABEL: Record<string, string> = {
    open: "aberta", won: "ganha", lost: "perdida", suspended: "suspensa", active: "ativa", standby: "em espera", archived: "arquivada", merged: "unida",
    pending: "pendente", in_progress: "em andamento", done: "concluída", cancelled: "cancelada", draft: "rascunho", sent: "enviado", accepted: "aceito",
    rejected: "recusado", expired: "vencido", resumed: "retomada", high: "alta", medium: "média", low: "baixa",
    whatsapp: "WhatsApp", manual: "fora do sistema", rule: "regra", ai: "IA", integration: "integração",
  };
  const pretty = (field: string, value: unknown) => {
    if (value == null) return undefined;
    const text = String(value);
    if (field === "stage_id") {
      const key = stageName.get(text);
      return key ? stageLabel.get(stageKeyToUi(key)) ?? stageLabel.get(key) ?? key : text;
    }
    if (uuidLike.test(text)) return userName.get(text) ?? "registro vinculado";
    if (text === "true") return "sim";
    if (text === "false") return "não";
    if (isoLike.test(text)) {
      const d = new Date(text);
      if (!Number.isNaN(d.getTime())) return dateFmt.format(d);
    }
    if (MONEY.has(field) && /^-?\d+(\.\d+)?$/.test(text)) return brl.format(Number(text));
    return VALUE_LABEL[text] ?? text;
  };
  const auditOut: AuditEntry[] = (audit.data ?? []).map((a) => ({
    id: `db-${a.id}`,
    at: a.occurred_at as string,
    autorId: (a.actor_id as string) ?? (a.actor_type === "ai" ? "ia" : "sistema"),
    origem: a.actor_type === "ai" ? "ia" : a.actor_type === "integration" ? "integracao" : a.actor_type === "user" ? "usuario" : "automacao",
    entidade: ENTITY_LABEL[a.entity_type as string] ?? (a.entity_type as string),
    entidadeId: a.entity_id as string,
    companyId: (a.company_id as string) ?? undefined,
    campo: FIELD_LABEL[a.field as string] ?? (a.field as string),
    de: pretty(a.field as string, a.old_value),
    para: pretty(a.field as string, a.new_value),
  }));

  return { companies, deals, interactions: interactionsOut, audit: auditOut, strategies: strategiesOut, strategyHistory: historyOut };
}
