/**
 * Classe do cliente pelo potencial mensal (A, B, C) e conta foco.
 * Os limites ficam em Configurações › Carteira (só o administrador muda).
 */

export type Classe = "A" | "B" | "C";

export type CarteiraConfig = {
  /** A partir deste potencial mensal (R$) o cliente é classe A. */
  classeA: number;
  /** A partir deste (e abaixo do A) é classe B; abaixo, C. */
  classeB: number;
  /** Conta foco sem contato há mais que estes dias vira alerta. */
  focoDias: number;
};

export const DEFAULT_CARTEIRA: CarteiraConfig = { classeA: 50_000, classeB: 10_000, focoDias: 15 };

export function parseCarteira(raw: unknown): CarteiraConfig {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : fallback);
  const classeA = num(o.classeA, DEFAULT_CARTEIRA.classeA);
  const classeB = Math.min(num(o.classeB, DEFAULT_CARTEIRA.classeB), classeA);
  return { classeA, classeB, focoDias: Math.round(num(o.focoDias, DEFAULT_CARTEIRA.focoDias)) };
}

export function classeOf(potencialMensal: number | undefined | null, cfg: CarteiraConfig = DEFAULT_CARTEIRA): Classe | undefined {
  if (typeof potencialMensal !== "number" || !Number.isFinite(potencialMensal) || !(potencialMensal > 0)) return undefined;
  if (potencialMensal >= cfg.classeA) return "A";
  if (potencialMensal >= cfg.classeB) return "B";
  return "C";
}

/** O campo antigo "Potencial" (Alto/Médio/Baixo) acompanha a classe. */
export const POTENCIAL_DA_CLASSE: Record<Classe, "Alto" | "Médio" | "Baixo"> = { A: "Alto", B: "Médio", C: "Baixo" };

export const CLASSE_LABEL: Record<Classe, string> = { A: "Classe A", B: "Classe B", C: "Classe C" };

const k = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : n.toLocaleString("pt-BR"));

/** "A: a partir de R$ 50 mil · B: R$ 10 mil a 50 mil · C: abaixo de R$ 10 mil" */
export function classeRegra(cfg: CarteiraConfig = DEFAULT_CARTEIRA) {
  return `A: a partir de R$ ${k(cfg.classeA)} · B: R$ ${k(cfg.classeB)} a ${k(cfg.classeA)} · C: abaixo de R$ ${k(cfg.classeB)}`;
}

const porNome = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });

export function compareOwner(a: { id:string; ownerId:string }, b: { id:string; ownerId:string }, names: Map<string,string>, direction: number) {
  const left = names.get(a.ownerId)?.trim();
  const right = names.get(b.ownerId)?.trim();
  if (Boolean(left) !== Boolean(right)) return left ? -1 : 1;
  return direction * porNome.compare(left ?? "", right ?? "") ||
    (a.ownerId ?? "").localeCompare(b.ownerId ?? "") || a.id.localeCompare(b.id);
}
