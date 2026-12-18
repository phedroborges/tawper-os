/** Regras da localização automática que não dependem do Google (testáveis). */

export const normBusca = (s?: string | null) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Mesma cidade, sem contar acento e "de/do/da" ("Cachoeiro Itapemirim" = "Cachoeiro de Itapemirim"). */
export function mesmaCidade(a?: string | null, b?: string | null) {
  const chave = (s?: string | null) => normBusca(s).replace(/\b(de|do|da|dos|das)\b/g, " ").replace(/\s+/g, " ").trim();
  return chave(a) !== "" && chave(a) === chave(b);
}

/** Cidades a procurar a partir do que está no cadastro: tira a UF do fim ("Maringá - Pr") e separa "Bauru / Pederneiras". */
export function cidadesDoCadastro(cidade?: string | null, uf?: string | null): string[] {
  const sigla = normBusca(uf);
  return String(cidade ?? "")
    .split("/")
    .map((p) => p.replace(/\s+/g, " ").trim())
    .map((p) => {
      const m = p.match(/^(.*\S)\s*[-–]\s*([A-Za-z]{2})\.?$/);
      return m && sigla && normBusca(m[2]) === sigla ? m[1]! : p;
    })
    .filter((p) => p.length >= 3);
}

const NAO_CONTA = new Set(["ltda", "eireli", "epp", "cia", "companhia", "outro", "outros", "filho", "filhos"]);

/** Sem cidade para conferir, só vale procurar nome com duas palavras de verdade ("APA" e "Marta" ficam de fora). */
export function nomeBuscavelSemCidade(nome: string) {
  return normBusca(nome).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !NAO_CONTA.has(w)).length >= 2;
}
