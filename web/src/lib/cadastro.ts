import { isCountryCentroid, isValidLatLng } from "./geo";

/**
 * Cadastro mínimo do cliente: os 8 itens sem os quais a carteira não funciona
 * (rota, mapa, potencial, contato). É a mesma regra na tela, no servidor e no lembrete.
 */

/** Critério de leitura legado. A edição continua validando o formato dos novos telefones. */
export function hasRegistrationPhone(value?: string | null) {
  return String(value ?? "").replace(/\D/g, "").length >= 10;
}

export type CadastroKey = "documento" | "cidade" | "local" | "ramo" | "compra" | "potencial" | "contato" | "rota";

export const CADASTRO_ITENS: { key: CadastroKey; label: string; dica: string }[] = [
  { key: "documento", label: "CNPJ ou CPF", dica: "CNPJ da empresa ou CPF de quem compra" },
  { key: "cidade", label: "Cidade e UF", dica: "a cidade de verdade, não o nome da rota" },
  { key: "local", label: "Local no mapa", dica: "CEP, GPS ou pino no mapa (centro da cidade não vale)" },
  { key: "ramo", label: "Ramo", dica: "usina, fornecedor de cana, revenda…" },
  { key: "compra", label: "Já compra (sim ou não)", dica: "“Não sei” não vale" },
  { key: "potencial", label: "Potencial mensal (R$)", dica: "quanto ele pode comprar por mês" },
  { key: "contato", label: "Contato com telefone", dica: "pelo menos uma pessoa com WhatsApp" },
  { key: "rota", label: "Rota", dica: "em pelo menos uma rota" },
];

export type CadastroInput = {
  cnpj?: string | null;
  cpf?: string | null;
  cidade?: string | null;
  uf?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  geoPrecisao?: string | null;
  ramo?: string | null;
  compra?: string | null;
  potencialMensal?: number | null;
  rotaIds?: string[] | null;
};

const norm = (s?: string | null) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * @param hasPhoneContact se algum contato ativo tem WhatsApp
 * @param routeNames nomes das rotas existentes: cidade igual ao nome de uma rota ("Nordeste") não conta como cidade
 */
export function cadastroOf(c: CadastroInput, hasPhoneContact: boolean, routeNames?: Iterable<string>) {
  const routeKeys = new Set([...(routeNames ?? [])].map(norm));
  const digits = (v?: string | null) => String(v ?? "").replace(/\D/g, "");
  const cityOk = Boolean(norm(c.cidade).length >= 3 && c.uf && !routeKeys.has(norm(c.cidade)));
  // Sem a precisão gravada (banco antigo) a coordenada vale; "cidade" é o centro do município.
  const pos = { lat: c.latitude ?? undefined, lng: c.longitude ?? undefined };
  const localOk = isValidLatLng(pos) && !isCountryCentroid(pos.lat, pos.lng)
    && c.geoPrecisao !== "cidade" && c.geoPrecisao !== "city";
  const checks: Record<CadastroKey, boolean> = {
    documento: digits(c.cnpj).length === 14 || digits(c.cpf).length === 11,
    cidade: cityOk,
    local: localOk,
    ramo: Boolean(String(c.ramo ?? "").trim()),
    compra: c.compra === "Sim" || c.compra === "Não" || c.compra === "yes" || c.compra === "no",
    potencial: typeof c.potencialMensal === "number" && Number.isFinite(c.potencialMensal) && c.potencialMensal > 0,
    contato: hasPhoneContact,
    rota: Boolean(c.rotaIds?.length),
  };
  const missing = CADASTRO_ITENS.filter((i) => !checks[i.key]);
  return { done: CADASTRO_ITENS.length - missing.length, total: CADASTRO_ITENS.length, complete: missing.length === 0, missing, checks };
}

export const CADASTRO_TASK_TITLE = "Completar o cadastro do cliente";
