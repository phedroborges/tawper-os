import type { Goals } from "./config";
import { ACTIVITY_TYPES } from "./constants";
import { allocateGoals, sellersOf } from "./goals";
import type { User } from "./types";

const validMoney = (n: number) => Number.isFinite(n) && n >= 0 && Number.isSafeInteger(Math.round(n * 100)) && Math.abs(Math.round(n * 100) / 100 - n) < 1e-8;
const validCount = (n: number) => Number.isInteger(n) && n > 0 && n <= 1000;
const validPeriod = (period: string) => ["dia", "semana", "mes"].includes(period);
const record = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v);

/** Valida o payload antes da normalização tolerante usada na leitura de dados antigos. */
export function validateGoals(value: unknown, users: User[]): string | null {
  if (!record(value)) return "Informe as metas.";
  const g = value as Goals;
  if (!Number.isInteger(g.ano) || g.ano < 2024 || g.ano > 2100 ||
    (g.inicioMes !== undefined && (!Number.isInteger(g.inicioMes) || g.inicioMes < 0 || g.inicioMes > 11))) return "Confira o ano e o mês de início.";
  if (!validMoney(g.anual) || !g.anual || !record(g.porVendedor) || !Object.values(g.porVendedor).every(validMoney)) return "Informe valores válidos e uma meta anual positiva.";
  const ids = g.participantes ?? [];
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length || ids.some(id => !users.some(u => u.id === id && (u.role === "gestor" || u.role === "admin")))) return "Confira os gestores ativos da equipe. Cada pessoa só pode participar uma vez.";
  if (!Array.isArray(g.atividades) || g.atividades.some(t => !t || !ACTIVITY_TYPES.includes(t.tipo) || !validCount(t.quantidade) || !validPeriod(t.por))) return "Confira o tipo, a quantidade e a frequência das atividades.";
  const r = g.registros;
  if (r !== undefined && (!r || !validCount(r.meta) || !validPeriod(r.por) || (r.porVendedor !== undefined && (!record(r.porVendedor) || !Object.values(r.porVendedor).every(validCount))))) return "Confira as metas de registros.";
  const p = g.premiacao;
  if (p !== undefined) {
    if (!p) return "Confira a premiação.";
    const weights = [p.pesoVendas, p.pesoAtividades, p.pesoRegistros, p.pesoQualidadeIA];
    if (weights.some(w => !Number.isInteger(w) || w < 0) || weights.reduce((a,b) => a+b, 0) !== 100) return "Os pesos devem ser inteiros, não negativos e somar 100%.";
    if ([p.metaPontualidade, p.metaQualidadeIA].some(v => !Number.isInteger(v) || v < 0 || v > 100) || !validCount(p.metaConversasWhatsApp) || p.metaConversasWhatsApp > 500) return "Confira os limites de premiação.";
  }
  const { unallocated } = allocateGoals(g, sellersOf(users, ids));
  if (unallocated) return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Math.abs(unallocated)) +
    (unallocated > 0 ? " ainda sem distribuição." : " acima da meta anual.");
  return null;
}
