import { FUNNELS } from "@/lib/constants";
import { stageKeyToUi } from "@/lib/crm-map";
import type { AuditEntry } from "@/lib/types";

type Row = Record<string, unknown>;
export const ENTITY_LABEL: Record<string, string> = {
  sales_routes: "Rotas comerciais", seller_budgets: "Orçamentos dos representantes", sales_route_companies: "Empresas da rota", route_stops: "Paradas da rota",
  companies: "Empresa", contacts: "Contato", opportunities: "Oportunidade", activities: "Atividade", standby_periods: "Espera", quotes: "Orçamento", strategy_versions: "Estratégia",
  opportunity_requirement_values: "Critério", sales: "Venda", company_relationships: "Vínculo", ai_suggestions: "Sugestão", route_plans: "Rota", stages: "Etapa", funnels: "Funil", stage_requirements: "Critério de etapa",
  company_photos: "Foto", memberships: "Equipe", profiles: "Perfil",
};
export const FIELD_LABEL: Record<string, string> = {
  month: "Competência", amount: "Valor", spent: "Gasto realizado", profile_id: "Pessoa", route_id: "Rota", company_id: "Empresa", name: "Nome",
  created: "criado(a)", deleted: "excluído(a)", status: "Status", stage_id: "Etapa", owner_id: "Responsável", due_at: "Prazo", is_met: "Cumprido", trade_name: "Nome fantasia", legal_name: "Razão social",
  estimated_value: "Valor estimado", realized_value: "Valor realizado", close_reason: "Motivo de encerramento", outcome: "Resultado", title: "Título", priority: "Prioridade", city: "Cidade", state: "UF",
  discount_pct: "Desconto %", sent_to_contact_id: "Enviado para", sent_at: "Enviado em", sent_by: "Enviado por", sent_via: "Enviado por meio de", decided_at: "Decidido em",
  completed_at: "Concluída em", closed_at: "Encerrada em", stage_entered_at: "Entrou na etapa em", probability: "Probabilidade", number: "Número",
  customer_since: "Cliente desde", loss_reason: "Motivo da perda", review_activity_id: "Tarefa de reavaliação", payment_terms: "Pagamento", validity_days: "Validade (dias)", review_at: "Reavaliação", ended_at: "Fim da espera", end_outcome: "Desfecho da espera",
  archived_at: "Arquivado em", archived_from_status: "Status antes do arquivo", archived_reason: "Motivo do arquivamento", expected_close_date: "Previsão de fechamento", monthly_potential: "Potencial mensal", next_activity_id: "Próximo passo", potential: "Potencial", purchase_status: "Situação de compra", description: "Descrição", geo_checked_at: "Local conferido em", geo_precision: "Precisão do local", latitude: "Latitude", longitude: "Longitude", notes: "Observações", region_id: "Região", role: "Cargo", whatsapp_ia_learned_rules: "Regras aprendidas da IA", is_active: "Ativo", is_admin: "Administrador",
};

export function formatAudit(rows: Row[], input: { stagesRows: Row[]; users: { id: string; name: string }[] }) {
  const stageName = new Map(input.stagesRows.map((s) => [s.id as string, (s.key as string)]));
  const userName = new Map(input.users.map((u) => [u.id, u.name]));
  const uuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const stageLabel = new Map<string, string>();
  for (const f of Object.values(FUNNELS)) for (const st of f.stages) stageLabel.set(st.id, st.nome);
  const isoLike = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
  const dateFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const MONEY = new Set(["estimated_value", "realized_value", "list_price", "rental_price", "amount", "spent", "unit_price", "monthly_potential", "net_total", "gross_total"]);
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
  const auditOut: AuditEntry[] = rows.map((a) => ({
    id: `db-${a.id}`,
    at: a.occurred_at as string,
    autorId: (a.actor_id as string) ?? (a.actor_type === "ai" ? "ia" : "sistema"),
    origem: a.actor_type === "ai" ? "ia" : a.actor_type === "integration" ? "integracao" : a.actor_type === "user" ? "usuario" : "automacao",
    entidade: ENTITY_LABEL[a.entity_type as string] ?? "Outro registro",
    entidadeId: a.entity_id as string,
    companyId: (a.company_id as string) ?? undefined,
    campo: FIELD_LABEL[a.field as string] ?? String(a.field).replaceAll("_", " "),
    de: pretty(a.field as string, a.old_value),
    para: pretty(a.field as string, a.new_value),
  }));

  return auditOut;
}
