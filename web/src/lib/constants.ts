import { stageKeyToUi } from "./crm-map";
import type { ActivityType, Company, FunnelId, GeoPrecisao, Papel, Prensa, User } from "./types";

export const USERS: User[] = [
  {
    id: "u-murilo",
    name: "Murilo Louis",
    short: "Murilo",
    role: "vendedor",
    isAdmin: true,
    title: "Proprietário · Vendedor e Gestor",
    initials: "ML",
    color: "#d41624",
    phone: "(17) 99701-2201",
    regions: ["Sudeste"],
  },
  {
    id: "u-douglas",
    name: "Douglas Ferreira",
    short: "Douglas",
    role: "vendedor",
    title: "Vendedor interno · Treinador Tawper Academy",
    initials: "DF",
    color: "#123a7b",
    phone: "(17) 99701-2202",
    regions: ["Sudeste"],
  },
  {
    id: "u-paulo",
    name: "Paulo",
    short: "Paulo",
    role: "vendedor",
    title: "Vendedor interno",
    initials: "PA",
    color: "#0f7a5a",
    phone: "(17) 99701-2203",
    regions: ["Sudeste"],
  },
  {
    id: "u-nilton",
    name: "Nilton",
    short: "Nilton",
    role: "vendedor",
    title: "Vendedor interno",
    initials: "NI",
    color: "#8a5a00",
    phone: "(17) 99701-2204",
    regions: ["Centro-Oeste"],
  },
  {
    id: "u-fernando",
    name: "Fernando",
    short: "Fernando",
    role: "vendedor",
    title: "Vendedor interno",
    initials: "FE",
    color: "#5b3fa6",
    phone: "(17) 99701-2205",
    regions: ["Sudeste", "Centro-Oeste"],
  },
  {
    id: "u-phedro",
    name: "Phedro Borges",
    short: "Phedro",
    role: "gestor",
    isAdmin: true,
    title: "Desenvolvedor",
    initials: "PB",
    color: "#123a7b",
    phone: "(64) 99943-0898",
    regions: [],
  },
];

export const ROLE_LABEL: Record<User["role"], string> = {
  admin: "Administrador · Gestor",
  gestor: "Gestor comercial",
  vendedor: "Vendedor",
  representante: "Representante",
};

/** "1ª venda", "2ª venda"… A venda da aquisição é a 1ª; o ciclo N da recorrência é a venda N+1. */
export function saleLabel(deal: { funnel: FunnelId; ciclo: number }) {
  return `${deal.funnel === "aquisicao" ? 1 : deal.ciclo + 1}ª venda`;
}

export function isAdmin(u?: Pick<User, "role" | "isAdmin"> | null) {
  return Boolean(u?.isAdmin || u?.role === "admin");
}

export function isManager(u?: Pick<User, "role" | "isAdmin"> | null) {
  return isAdmin(u) || u?.role === "gestor";
}

/** Sem login real, a exclusão de empresa fica presa a esta pessoa, não ao papel genérico. */
export function isMuriloLouis(u?: { id?: string; name?: string }) {
  return u?.id === "u-murilo" || u?.name === "Murilo Louis";
}

export interface Criterion {
  id: string;
  label: string;
  kind: "field" | "check" | "contact" | "quote";
  field?: keyof Company;
  hint?: string;
}

export interface SuggestedTask {
  titulo: string;
  tipo: ActivityType;
  prazoDias: number;
}

export interface StageDef {
  id: string;
  funnel: FunnelId;
  nome: string;
  curto: string;
  objetivo: string;
  limiteDias: number;
  probabilidade: number;
  criterios: Criterion[];
  tarefas: SuggestedTask[];
  terminal?: boolean;
}

const AQUISICAO: StageDef[] = [
  {
    id: "lead",
    funnel: "aquisicao",
    nome: "Lead desconhecido",
    curto: "Lead",
    objetivo: "Identificar empresa, aderência e caminho de entrada.",
    limiteDias: 14,
    probabilidade: 5,
    criterios: [
      { id: "cidade", label: "Cidade e estado", kind: "field", field: "cidade" },
      { id: "regiao", label: "Região", kind: "field", field: "regiao", hint: "automática pela UF" },
      { id: "ramo", label: "Ramo de atividade", kind: "field", field: "ramo" },
      { id: "contato", label: "Pelo menos um contato", kind: "contact" },
    ],
    tarefas: [{ titulo: "Identificar responsável pela manutenção agrícola", tipo: "Ligação", prazoDias: 2 }],
  },
  {
    id: "qualificacao",
    funnel: "aquisicao",
    nome: "Qualificação",
    curto: "Qualif.",
    objetivo: "Conhecer operação, potencial e interlocutores.",
    limiteDias: 21,
    probabilidade: 10,
    criterios: [
      { id: "colhedoras", label: "Número de colhedoras", kind: "field", field: "colhedoras" },
      { id: "prensa", label: "Tipo de prensa", kind: "field", field: "prensa" },
      { id: "marcaAtual", label: "Marca / fornecedor atual", kind: "field", field: "marcaAtual" },
      { id: "potencial", label: "Potencial estimado", kind: "field", field: "potencial" },
    ],
    tarefas: [{ titulo: "Mapear frota, prensa e fornecedor atual", tipo: "WhatsApp", prazoDias: 3 }],
  },
  {
    id: "apresentacao",
    funnel: "aquisicao",
    nome: "Apresentação",
    curto: "Apres.",
    objetivo: "Apresentar a Tawper e avançar para o interesse técnico.",
    limiteDias: 21,
    probabilidade: 20,
    criterios: [
      { id: "apresentacao_realizada", label: "Apresentação institucional/técnica realizada", kind: "check" },
      { id: "interesse_tecnico", label: "Interlocutor confirmou interesse técnico", kind: "check" },
    ],
    tarefas: [{ titulo: "Agendar apresentação da Tawper com a manutenção", tipo: "Visita", prazoDias: 5 }],
  },
  {
    id: "cadastro",
    funnel: "aquisicao",
    nome: "Cadastro",
    curto: "Cadastro",
    objetivo: "Concluir documentação para habilitar a relação comercial.",
    limiteDias: 20,
    probabilidade: 30,
    criterios: [
      { id: "documentacao_enviada", label: "Documentação cadastral enviada", kind: "check" },
      { id: "cadastro_aprovado", label: "Cadastro aprovado pelo cliente", kind: "check" },
    ],
    tarefas: [{ titulo: "Enviar ficha cadastral e documentos da Tawper", tipo: "E-mail", prazoDias: 2 }],
  },
  {
    id: "homologacao",
    funnel: "aquisicao",
    nome: "Homologação",
    curto: "Homol.",
    objetivo: "Identificar itens, enviar material, acompanhar teste e formalizar aprovação.",
    limiteDias: 45,
    probabilidade: 45,
    criterios: [
      { id: "medidas", label: "Medidas e produtos identificados", kind: "check" },
      { id: "teste_instalado", label: "Material de teste enviado ou instalado", kind: "check" },
      { id: "aprovacao_tecnica", label: "Aprovação técnica registrada", kind: "check", hint: "de preferência com evidência" },
    ],
    tarefas: [
      { titulo: "Levantar medidas das mangueiras nas colhedoras", tipo: "Visita", prazoDias: 4 },
      { titulo: "Preparar kit de teste", tipo: "Homologação", prazoDias: 8 },
    ],
  },
  {
    id: "aprovado",
    funnel: "aquisicao",
    nome: "Produto aprovado",
    curto: "Aprovado",
    objetivo: "Converter a aprovação técnica em uma demanda concreta.",
    limiteDias: 30,
    probabilidade: 60,
    criterios: [{ id: "solicitacao_orcamento", label: "Solicitação de orçamento recebida", kind: "check" }],
    tarefas: [{ titulo: "Confirmar janela de compra e estoque atual", tipo: "Ligação", prazoDias: 3 }],
  },
  {
    id: "orcamento",
    funnel: "aquisicao",
    nome: "Orçamento",
    curto: "Orçam.",
    objetivo: "Enviar proposta e controlar validade, valor e decisão.",
    limiteDias: 10,
    probabilidade: 70,
    criterios: [{ id: "proposta_enviada", label: "Proposta comercial enviada ao cliente", kind: "check" }],
    tarefas: [{ titulo: "Gerar e enviar a proposta comercial Tawper", tipo: "Cotação", prazoDias: 1 }],
  },
  {
    id: "negociacao",
    funnel: "aquisicao",
    nome: "Negociação",
    curto: "Negoc.",
    objetivo: "Tratar objeções e obter uma decisão explícita.",
    limiteDias: 15,
    probabilidade: 80,
    criterios: [],
    tarefas: [{ titulo: "Tratar objeções e buscar decisão", tipo: "Reunião", prazoDias: 3 }],
  },
  {
    id: "ganho",
    funnel: "aquisicao",
    nome: "Primeira venda",
    curto: "Ganho",
    objetivo: "Registrar o resultado e iniciar a jornada de recorrência.",
    limiteDias: 0,
    probabilidade: 100,
    criterios: [],
    tarefas: [],
    terminal: true,
  },
];

const RECORRENCIA: StageDef[] = [
  {
    id: "posvenda",
    funnel: "recorrencia",
    nome: "Pós-venda",
    curto: "Pós-venda",
    objetivo: "Confirmar entrega, aplicação e satisfação.",
    limiteDias: 10,
    probabilidade: 20,
    criterios: [
      { id: "entrega_confirmada", label: "Entrega e aplicação confirmadas", kind: "check" },
      { id: "feedback", label: "Feedback do cliente coletado", kind: "check" },
    ],
    tarefas: [{ titulo: "Pós-venda: confirmar entrega e aplicação", tipo: "Ligação", prazoDias: 5 }],
  },
  {
    id: "relacionamento",
    funnel: "recorrencia",
    nome: "Relacionamento",
    curto: "Relac.",
    objetivo: "Manter presença e mapear estoque, safra, reforma e expansão.",
    limiteDias: 45,
    probabilidade: 30,
    criterios: [{ id: "demanda_mapeada", label: "Estoque, safra e reforma mapeados", kind: "check" }],
    tarefas: [{ titulo: "Visita de relacionamento — mapear demanda", tipo: "Visita", prazoDias: 14 }],
  },
  {
    id: "previsao",
    funnel: "recorrencia",
    nome: "Previsão de compra",
    curto: "Previsão",
    objetivo: "Registrar a janela esperada e evitar cobrança fora de hora.",
    limiteDias: 60,
    probabilidade: 45,
    criterios: [{ id: "demanda_confirmada", label: "Nova demanda confirmada pelo cliente", kind: "check" }],
    tarefas: [{ titulo: "Revisar demanda na janela prevista", tipo: "Ligação", prazoDias: 20 }],
  },
  {
    id: "orcamento_r",
    funnel: "recorrencia",
    nome: "Novo orçamento",
    curto: "Orçam.",
    objetivo: "Transformar a necessidade em proposta.",
    limiteDias: 10,
    probabilidade: 70,
    criterios: [{ id: "proposta_enviada", label: "Proposta comercial enviada ao cliente", kind: "check" }],
    tarefas: [{ titulo: "Gerar e enviar a proposta comercial Tawper", tipo: "Cotação", prazoDias: 1 }],
  },
  {
    id: "negociacao_r",
    funnel: "recorrencia",
    nome: "Negociação",
    curto: "Negoc.",
    objetivo: "Cliente pedindo orçamentos em sequência: sinal de compra próxima. Registrar concorrência, objeções e condições.",
    limiteDias: 15,
    probabilidade: 80,
    criterios: [],
    tarefas: [{ titulo: "Acompanhar decisão de recompra", tipo: "Reunião", prazoDias: 3 }],
  },
  {
    id: "recompra",
    funnel: "recorrencia",
    nome: "Vendas",
    curto: "Vendas",
    objetivo: "Cada venda fica registrada aqui; o cliente volta sozinho para o Pós-venda.",
    limiteDias: 0,
    probabilidade: 100,
    criterios: [],
    tarefas: [],
    terminal: true,
  },
];

export const FUNNELS: Record<FunnelId, { id: FunnelId; nome: string; subtitulo: string; stages: StageDef[] }> = {
  aquisicao: { id: "aquisicao", nome: "Aquisição", subtitulo: "Prospecção até a primeira venda", stages: AQUISICAO },
  recorrencia: { id: "recorrencia", nome: "Recorrência", subtitulo: "Ciclo contínuo: vendeu, o cliente volta para o Pós-venda", stages: RECORRENCIA },
};

const STAGE_INDEX = new Map<string, StageDef>();
[...AQUISICAO, ...RECORRENCIA].forEach((s) => STAGE_INDEX.set(`${s.funnel}:${s.id}`, s));

export function getStage(funnel: FunnelId, id: string): StageDef {
  const mapped = stageKeyToUi(id);
  return STAGE_INDEX.get(`${funnel}:${mapped}`) ?? STAGE_INDEX.get(`${funnel}:${id}`) ?? FUNNELS[funnel].stages[0];
}

export function stageIndex(funnel: FunnelId, id: string) {
  const mapped = stageKeyToUi(id);
  return FUNNELS[funnel].stages.findIndex((s) => s.id === mapped || s.id === id);
}

export { REGIOES, UFS } from "./regions";

export const RAMOS = [
  "Usina sucroenergética",
  "Grupo sucroenergético",
  "Fornecedor de cana",
  "Prestador de serviço (CTT)",
  "Destilaria",
  "Revenda / oficina",
  "Florestal",
  "Mineração",
  "Comércio",
  "Outro",
  "Não informado",
];

export const JA_COMPRA = ["Sim", "Não", "Não sei"] as const;

/** Como está a localização do cliente no mapa (para o vendedor saber se precisa ajustar). */
export function geoLabel(c: { latitude?: number; longitude?: number; geoPrecisao?: GeoPrecisao }) {
  if (typeof c.latitude !== "number" || typeof c.longitude !== "number") return "Sem localização no mapa";
  switch (c.geoPrecisao) {
    case "manual":
      return "Local exato (pino ou GPS)";
    case "endereco":
      return "Local pelo CEP/endereço";
    case "nome":
      return "Achado pelo nome no Google: confira";
    case "cidade":
      return "Aproximado: centro da cidade";
    default:
      return "Local no mapa";
  }
}

/** Onde o cliente fica para quem vende: a rota do RCA vem primeiro; cidade/UF só quando não há rota. */
export function placeOf(c: { rotas?: string[]; cidade?: string; uf?: string }): string {
  const city = [c.cidade, c.uf].filter(Boolean).join("/");
  const rota = c.rotas?.length ? c.rotas.join(" + ") : "";
  if (rota) return city ? `${rota} · ${city}` : rota;
  return city || "local não informado";
}

export const PRENSAS: Prensa[] = ["Própria", "Comodato Tawper", "Comodato concorrente", "Não possui"];

export const MARCAS = ["Parker", "Gates", "Manuli", "Continental", "Eaton", "Copecar", "Tawper", "Diversas / sem padrão"];

export const PAPEIS: Papel[] = ["Decisor", "Comprador", "Técnico", "Mecânico", "Financeiro", "Almoxarifado", "Influenciador", "Outro"];

/**
 * Papel = o que a pessoa faz na DECISÃO DE COMPRA. Cargo = o que ela é na empresa (crachá). São coisas diferentes:
 * "Técnico" e "Mecânico" também são cargos, então o papel aparece com nome de função (verbo) e nunca repete o cargo.
 * Os valores internos (chaves) não mudam: o banco e as regras de etapa continuam usando "Decisor", "Técnico" etc.
 * `influencia` é o peso na decisão (1 baixa, 2 média, 3 alta) deduzido do papel, sem um campo à parte para preencher.
 */
export const PAPEL_GUIA: Record<Papel, { rotulo: string; resumo: string; exemplo: string; influencia: 1 | 2 | 3 }> = {
  Decisor: { rotulo: "Decide a compra", resumo: "Aprova e assina a compra; a palavra final é dele(a).", exemplo: "dono, diretor, gerente industrial", influencia: 3 },
  Comprador: { rotulo: "Negocia e compra", resumo: "Cota, negocia preço e prazo e emite o pedido, mas não decide sozinho o que comprar.", exemplo: "comprador, analista de compras", influencia: 2 },
  Técnico: { rotulo: "Avalia tecnicamente", resumo: "Diz se o produto serve: especificação, medidas, homologação.", exemplo: "engenheiro, supervisor ou gerente de manutenção", influencia: 2 },
  Mecânico: { rotulo: "Usa no dia a dia", resumo: "Aplica e usa o produto na oficina ou no campo; a opinião de uso pesa, mas ele não decide.", exemplo: "mecânico, encarregado de oficina, operador", influencia: 1 },
  Financeiro: { rotulo: "Libera o pagamento", resumo: "Aprova o pagamento, prazo e condição; pode travar a compra se o financeiro não liberar.", exemplo: "analista financeiro, contas a pagar, tesouraria", influencia: 2 },
  Almoxarifado: { rotulo: "Recebe e controla estoque", resumo: "Recebe a mercadoria, confere e controla o estoque; não decide nem negocia.", exemplo: "almoxarife, auxiliar de almoxarifado", influencia: 1 },
  Influenciador: { rotulo: "Influencia", resumo: "Opina, indica ou barra, mas não aprova nem compra.", exemplo: "gerente agrícola que recomenda, consultor", influencia: 2 },
  Outro: { rotulo: "Só contato", resumo: "Sem papel na compra: recepção, assistente, quem só repassa o recado.", exemplo: "secretária, recepcionista", influencia: 1 },
};
/** Texto do papel para a tela e para os relatórios. Aceita valor desconhecido sem quebrar. */
export const papelRotulo = (papel?: string | null) => PAPEL_GUIA[papel as Papel]?.rotulo ?? papel ?? "";
/** Peso na decisão deduzido do papel (2 quando o papel não é conhecido). */
export const influenciaDoPapel = (papel?: string | null): 1 | 2 | 3 => PAPEL_GUIA[papel as Papel]?.influencia ?? 2;

/** Cargo = nível + área, escrito do mesmo jeito sempre ("Gerente agrícola", "Supervisor de manutenção"). Sugestões, não lista fechada. */
export const CARGOS_SUGERIDOS = [
  "Proprietário / Sócio", "Diretor", "Gerente agrícola", "Gerente industrial", "Gerente de manutenção", "Gerente de compras", "Coordenador de manutenção",
  "Supervisor de manutenção", "Supervisor agrícola", "Líder de oficina", "Encarregado de oficina", "Engenheiro", "Analista de compras", "Comprador",
  "Técnico de manutenção", "Mecânico", "Operador", "Almoxarife", "Assistente administrativo",
];

export const ORIGENS = [
  "WhatsApp",
  "Indicação de cliente",
  "Visita de prospecção",
  "Feira / evento",
  "Site tawper.com.br",
  "Importado do Moskit",
  "Planilha de acompanhamento",
];

export const ACTIVITY_TYPES: ActivityType[] = [
  "Ligação",
  "WhatsApp",
  "Visita",
  "Reunião",
  "E-mail",
  "Cotação",
  "Homologação",
  "Cadastro",
  "Suporte",
  "Outro",
];

export const MOTIVOS_PERDA = [
  "Preço",
  "Prazo de entrega",
  "Perdeu para concorrente",
  "Contrato vigente com concorrente",
  "Reprovado na homologação",
  "Sem aderência / sem demanda",
  "Cliente sem retorno",
];

export const MOTIVOS_ESPERA = [
  "Orçamento anual ainda não liberado",
  "Aguardando fim do contrato com concorrente",
  "Aguardando decisão de conta influenciadora",
  "Entressafra / operação parada",
  "Troca de responsável no cliente",
];

export const UNIDADES: { value: string; label: string }[] = [
  { value: "un", label: "Unidade (un)" },
  { value: "m", label: "Metro (m)" },
  { value: "par", label: "Par" },
  { value: "jogo", label: "Jogo" },
  { value: "kit", label: "Kit" },
  { value: "cj", label: "Conjunto (cj)" },
  { value: "pç", label: "Peça (pç)" },
  { value: "h", label: "Hora (h)" },
  { value: "dia", label: "Dia" },
  { value: "mês", label: "Mês" },
  { value: "turma", label: "Turma" },
  { value: "serv", label: "Serviço" },
];

export const TIPOS_PRODUTO: { value: import("./types").ProductKind; label: string; hint: string }[] = [
  { value: "produto", label: "Produto", hint: "Mangueira, terminal, adaptador, proteção…" },
  { value: "equipamento", label: "Equipamento", hint: "Prensa, máquina de corte, bancada…" },
  { value: "kit", label: "Kit", hint: "Conjunto montado a partir de produtos unitários" },
  { value: "servico", label: "Serviço", hint: "Treinamento, instalação, manutenção…" },
];

export const MODALIDADES: { value: import("./types").Modalidade; label: string; hint: string }[] = [
  { value: "venda", label: "Venda", hint: "Cobrado uma vez" },
  { value: "locacao", label: "Locação mensal", hint: "Comodato pago: valor por mês" },
  { value: "cortesia", label: "Cortesia", hint: "Comodato isento, sem cobrança" },
];

export const CONDICOES_PAGAMENTO = ["28 dias", "28/56 dias", "30/60/90 dias", "À vista (3% desc.)", "Boleto 21 dias"];

export const OPCOES_VALIDADE_PADRAO = [7, 15, 20, 30];

export const OPCOES_FRETE_PADRAO = [
  "CIF — Entrega e implantação pela Tawper",
  "CIF — Entrega programada na unidade",
  "FOB — Retira na Tawper",
];

export const OPCOES_ENTREGA_PADRAO = [
  "Imediato / até 5 dias úteis após aprovação",
  "Conforme cronograma de entressafra / implantação",
  "Entrega programada conforme estoque e pedido no ERP",
];

/** Nomes de produto para contexto da IA e da proposta — sem preço, sem quantidade, sem SKU operacional. */
export const PRODUCT_NAMES: string[] = [
  "Mangueiras hidráulicas de alta pressão (2 tramas SAE 100 R2AT, 4 espirais 4SH, R13)",
  "Terminais prensáveis, flanges SAE e adaptadores (JIC 37°, ORFS, BSP)",
  "Capas protetoras espirais contra abrasão",
  "Kits completos de mangueiras por modelo de colhedora (corte de base, elevador, picador)",
  "Prensa hidráulica com final de curso em comodato ou locação",
  "Sistema de identificação por cores e rastreabilidade HydraSense",
  "Treinamento técnico presencial Tawper Academy",
];

/**
 * Conhecimento oficial do portfólio e das modalidades Tawper para a IA.
 * Não contém preços, quantidades nem tabela de itens — orçamentos e preços são gerados exclusivamente no ERP externo.
 */
export const TAWPER_PORTFOLIO_KNOWLEDGE = {
  produtosETecnologias: [
    "Mangueiras hidráulicas com tecnologia europeia certificada (ISO, MSHA, CCS) para colhedoras e operações pesadas.",
    "Terminais prensáveis, flanges SAE código 62 e adaptadores (JIC 37°, ORFS, BSP) com alta resistência à vibração e pressão.",
    "Capas protetoras espirais contra abrasão e atrito.",
    "Kits prontos e padronizados por máquina/sistema (corte de base, elevador, picador) para colhedoras John Deere e Case.",
    "Prensa hidráulica padronizada com controle de final de curso para oficina do cliente.",
    "Sistema de identificação visual por cores para eliminar erro de montagem em campo e oficina.",
    "Tecnologia HydraSense de rastreabilidade individual de cada mangueira (histórico e vida útil).",
    "Treinamento técnico prático Tawper Academy para mecânicos e equipe de manutenção.",
  ],
  modalidadesComerciais: [
    "Venda direta: fornecimento sob demanda ou programado conforme orçamento emitido no ERP externo.",
    "Comodato: disponibilização de prensa hidráulica e implantação de oficina atrelada a contrato contínuo de fornecimento.",
    "Locação: cessão mensal de equipamento mediante contrato específico.",
    "Incluso / Cortesia contratual: mapeamento técnico de frota, padronização visual e capacitação Tawper Academy vinculados à operação.",
  ],
  politicaDePrecos:
    "O Tawper OS não mantém catálogo nem preços de produtos. Valores unitários, quantidades e descontos são gerados no ERP externo da Tawper e anexados em PDF às propostas e negociações.",
};

export const FIELD_LABELS: Partial<Record<keyof Company, string>> = {
  foco: "Conta foco",
  nome: "Nome fantasia",
  razaoSocial: "Razão social",
  cnpj: "CNPJ",
  status: "Status",
  ownerId: "Responsável",
  regiao: "Região",
  cidade: "Cidade",
  uf: "UF",
  cep: "CEP",
  endereco: "Endereço",
  latitude: "Latitude",
  longitude: "Longitude",
  ramo: "Ramo de atividade",
  grupo: "Grupo econômico",
  influenciadoraId: "Empresa influenciadora",
  condicaoDependencia: "Condição de dependência",
  origem: "Origem",
  potencial: "Potencial",
  potencialMensal: "Potencial mensal",
  colhedoras: "Nº de colhedoras",
  modelos: "Modelos",
  prensa: "Tipo de prensa",
  marcaAtual: "Marca atual",
  concorrente: "Concorrente",
  urgencia: "Urgência",
  observacoes: "Observações",
  rotas: "Rotas",
};
