// Modelo de domínio do Tawper OS (seção 5 da especificação).
// A empresa é a entidade central; todo o resto pertence a ela.

export type Role = "admin" | "gestor" | "vendedor" | "representante";

export type WidgetSize = "sm" | "md" | "lg";
export type WidgetRows = 1 | 2 | 3 | 4;

export interface WidgetGridPrefs {
  order: string[];
  sizes?: Record<string, WidgetSize>;
  rows?: Record<string, WidgetRows>;
  hidden?: string[];
}

export interface User {
  id: string;
  name: string;
  short: string;
  role: Role;
  /** Permissão plus de administrador (independente da função: gestor, vendedor ou representante). */
  isAdmin?: boolean;
  title: string;
  initials: string;
  color: string;
  avatarUrl?: string;
  email?: string;
  phone: string;
  regions: string[];
  dashboardLayout?: Record<string, WidgetGridPrefs>;
}

export type FunnelId = "aquisicao" | "recorrencia";

export type CompanyStatus = "ativa" | "espera" | "perdida" | "arquivada";
export type JaCompra = "Sim" | "Não" | "Não sei";
export type Prensa = "Própria" | "Comodato Tawper" | "Comodato concorrente" | "Não possui";
export type Urgencia = "Alta" | "Média" | "Baixa";
export type Potencial = "Alto" | "Médio" | "Baixo";

export interface Standby {
  motivo: string;
  inicio: string;
  reavaliacao: string;
  responsavelId: string;
  condicao: string;
}

export type GeoPrecisao = "manual" | "endereco" | "nome" | "cidade";

/** Rota de visita: um nome, um vendedor responsável e as empresas (ligadas pela empresa, em rotaIds). */
export interface SalesRoute {
  id: string;
  nome: string;
  ownerId?: string;
}

export interface Company {
  id: string;
  codigo: string;
  nome: string;
  razaoSocial: string;
  cnpj?: string;
  /** CPF (11 dígitos) quando compra como pessoa física. */
  cpf?: string;
  /** Rotas em que o cliente está (uma empresa pode estar em mais de uma). */
  rotaIds?: string[];
  /** Nomes dessas rotas, na mesma ordem (preenchido ao ler o banco). */
  rotas?: string[];
  /** De onde veio a coordenada: pino/GPS, CEP/endereço, nome no Google ou só o centro da cidade. */
  geoPrecisao?: GeoPrecisao;
  /** Já compra da Tawper? "Não sei" fica até a primeira venda. */
  compra?: JaCompra;
  status: CompanyStatus;
  ownerId: string;
  regiao?: string;
  cidade?: string;
  uf?: string;
  /** CEP com 8 dígitos (obrigatório no cadastro novo). */
  cep?: string;
  /** Endereço textual (ViaCEP / logradouro). */
  endereco?: string;
  /** Coordenadas WGS84 — usadas pelo Google Maps nas rotas. */
  latitude?: number;
  longitude?: number;
  ramo?: string;
  grupo?: string;
  influenciadoraId?: string;
  condicaoDependencia?: string;
  origem: string;
  potencial?: Potencial;
  potencialMensal?: number;
  /** Conta foco: acompanhamento mais próximo (alerta quando passa do prazo sem contato). */
  foco?: boolean;
  focoDesde?: string;
  colhedoras?: number;
  modelos?: string;
  prensa?: Prensa;
  marcaAtual?: string;
  concorrente?: string;
  urgencia: Urgencia;
  observacoes?: string;
  createdAt: string;
  updatedAt: string;
  standby?: Standby;
  clienteDesde?: string;
  importadoDe?: "Moskit" | "Planilha";
  motivoPerda?: string;
  /** Preenchidos só quando o cliente está arquivado. */
  motivoArquivo?: string;
  arquivadoEm?: string;
}

export type Papel = "Decisor" | "Comprador" | "Técnico" | "Mecânico" | "Financeiro" | "Almoxarifado" | "Influenciador" | "Outro";

export interface Contact {
  id: string;
  companyId: string;
  nome: string;
  cargo: string;
  papel: Papel;
  influencia: 1 | 2 | 3;
  whatsapp?: string;
  email?: string;
  canal: "WhatsApp" | "Ligação" | "E-mail" | "Presencial";
  autorizaContato: boolean;
  ativo: boolean;
}

export type DealStatus = "aberta" | "ganha" | "perdida" | "suspensa";

export interface StageEntry {
  stageId: string;
  enteredAt: string;
  leftAt?: string;
  byId: string;
}

export interface Deal {
  id: string;
  companyId: string;
  ownerId: string;
  funnel: FunnelId;
  stageId: string;
  titulo: string;
  valor?: number;
  probabilidade?: number;
  previsaoFechamento?: string;
  status: DealStatus;
  motivo?: string;
  createdAt: string;
  stageEnteredAt: string;
  closedAt?: string;
  valorRealizado?: number;
  checklist: Record<string, boolean>;
  history: StageEntry[];
  ciclo: number;
  objecao?: string;
  /** Após um retorno de etapa com motivo, o avanço automático não desfaz a volta. */
  autoAdvanceHold?: boolean;
}

export interface Strategy {
  companyId: string;
  objetivo: string;
  diagnostico: string;
  barreira: string;
  estrategia: string;
  resultadoEsperado: string;
  definidoPorId: string;
  revisadaEm: string;
  proximaRevisao: string;
  versao: number;
  origem: "manual" | "ia-aprovada";
}

export interface CopilotDetail {
  diagnostico: string;
  hipoteses: string[];
  acoes: { titulo: string; tipo: ActivityType; prazoDias: number }[];
  perguntas: string[];
  rascunho: string;
  objetivo: string;
  barreira: string;
  estrategia: string;
  resultadoEsperado: string;
}

export interface AISuggestion {
  id: string;
  companyId: string;
  tipo: "estrategia" | "proximo_passo" | "cadastro";
  titulo: string;
  texto: string;
  detalhes?: CopilotDetail;
  base: string[];
  faltantes: string[];
  status: "pendente" | "aprovada" | "descartada";
  createdAt: string;
  decididoPorId?: string;
  decididoEm?: string;
}

export type ActivityType =
  | "Ligação"
  | "WhatsApp"
  | "E-mail"
  | "Visita"
  | "Reunião"
  | "Cotação"
  | "Homologação"
  | "Cadastro"
  | "Suporte"
  | "Outro";

export type Prioridade = "Alta" | "Média" | "Baixa";

export interface Activity {
  id: string;
  companyId: string;
  dealId?: string;
  tipo: ActivityType;
  titulo: string;
  descricao?: string;
  ownerId: string;
  dueAt: string;
  prioridade: Prioridade;
  status: "pendente" | "concluida" | "cancelada";
  origem: "manual" | "regra" | "ia" | "integracao";
  createdAt: string;
  completedAt?: string;
  resultado?: string;
  nextActivityId?: string;
}

export type Canal = "WhatsApp" | "Ligação" | "E-mail" | "Visita" | "Reunião" | "Nota" | "Sistema" | "IA";

export type InteractionKind =
  | "create"
  | "stage"
  | "win"
  | "loss"
  | "standby"
  | "quote"
  | "task"
  | "note"
  | "ai"
  | "contact"
  | "merge"
  | "import"
  | "cobranca"
  | "strategy";

export interface Interaction {
  id: string;
  companyId: string;
  dealId?: string;
  canal: Canal;
  at: string;
  autorId: string; // id do usuário, "ia" ou "sistema"
  titulo: string;
  conteudo?: string;
  kind: InteractionKind;
}

export interface Message {
  id: string;
  from: "cliente" | "tawper" | "nota" | "sistema";
  text: string;
  at: string;
  autorId?: string;
  attachment?: { nome: string; tipo: "pdf" | "img"; detalhe?: string };
}

export interface ConversationSummary {
  assunto: string;
  necessidade: string;
  objecoes: string[];
  compromissosTawper: string[];
  compromissosCliente: string[];
  datas: string[];
  proximoPasso: string;
  proximoPassoTipo: ActivityType;
  proximoPassoDias: number;
  confianca: number;
  etapaSugerida?: string;
  dadosExtraidos?: Partial<Pick<Company, "colhedoras" | "modelos" | "marcaAtual" | "prensa" | "concorrente">>;
  geradoEm: string;
}

export interface Persona {
  empresa: string;
  cidade: string;
  uf: string;
  colhedoras: number;
  modelos: string;
  marca: string;
  prensa: Prensa;
  mecanico: string;
  papel: Papel;
  cargo: string;
  indicacao?: string;
}

export interface Conversation {
  id: string;
  companyId?: string;
  contactId?: string;
  contatoNome: string;
  telefone: string;
  ownerId: string;
  messages: Message[];
  unread: number;
  summary?: ConversationSummary;
  persona?: Persona;
  lastAt: string;
}

export type ProductKind = "produto" | "equipamento" | "servico" | "kit";
export type Modalidade = "venda" | "locacao" | "cortesia";

export interface KitComponent {
  productId?: string;
  sku: string;
  descricao: string;
  unidade: string;
  qtd: number;
  /** Preço unitário de venda do componente (só informativo; vem do catálogo). */
  preco?: number;
}

export interface Product {
  id: string;
  sku: string;
  descricao: string;
  unidade: string;
  /** Preço de venda. Em kit com preço "soma", é calculado a partir dos componentes. */
  preco: number;
  /** Valor mensal de locação/comodato pago, para quem aceita essa modalidade. */
  precoLocacao?: number;
  linha: string;
  tipo: ProductKind;
  modalidades: Modalidade[];
  kitPreco: "soma" | "fixo";
  componentes: KitComponent[];
  ativo: boolean;
  marca?: string;
  bitola?: string;
  norma?: string;
  pressaoBar?: number;
  compatibilidade?: string;
  ncm?: string;
  observacoes?: string;
}

export interface QuoteItem {
  id: string;
  productId?: string;
  sku: string;
  descricao: string;
  unidade: string;
  qtd: number;
  /** Venda: preço unitário. Locação: valor mensal por unidade. Cortesia: sempre 0. */
  preco: number;
  modo: Modalidade;
  /** Locação e cortesia: prazo em meses. */
  meses?: number;
  /** Cortesia: valor mensal que seria cobrado (informativo). */
  precoReferencia?: number;
  motivoCortesia?: string;
  /** Venda a prazo: condição própria da linha (senão vale a do orçamento). */
  prazoPagamento?: string;
  /** Kit: composição copiada do catálogo no momento do orçamento. */
  componentes?: KitComponent[];
}

export type QuoteStatus = "rascunho" | "enviado" | "aceito" | "recusado";

export interface Quote {
  id: string;
  numero: string;
  companyId: string;
  dealId: string;
  itens: QuoteItem[];
  desconto: number;
  condicao: string;
  validadeDias: number;
  status: QuoteStatus;
  createdAt: string;
  enviadoEm?: string;
  decisaoEsperada?: string;
  autorId: string;
  observacoes?: string;
  enviadoPara?: { contatoId?: string; via: "whatsapp" | "manual" };
  /** Orçamento feito no sistema da empresa e anexado aqui em PDF. */
  anexo?: boolean;
  /** Número do orçamento no sistema da empresa. */
  numeroExterno?: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  autorId: string;
  origem: "usuario" | "ia" | "integracao" | "automacao";
  entidade: string;
  entidadeId: string;
  companyId?: string;
  campo: string;
  de?: string;
  para?: string;
}

export interface Notification {
  id: string;
  userId: string;
  at: string;
  titulo: string;
  texto: string;
  link?: string;
  lida: boolean;
  tipo: "cobranca" | "alerta" | "ia" | "sistema";
  deId?: string;
}

export interface RouteStop {
  companyId: string;
  objetivo: string;
  motivo: string;
  /** Início da visita já calculado pela agenda da rota (dia útil, 8h às 18h). */
  horario?: string;
}

export interface RoutePlan {
  id: string;
  ownerId: string;
  regiao: string;
  data: string;
  paradas: RouteStop[];
  kmEstimado: number;
  status: "planejada" | "confirmada";
  /** Roteiro escrito para o vendedor, com a ordem das paradas. */
  descricao?: string;
}

/** Venda registrada: pelo funil (ganho do negócio) ou importada do sistema da empresa. */
export interface Venda {
  id: string;
  companyId: string;
  /** Negócio do CRM; vazio na venda importada. */
  dealId?: string;
  /** Quem vendeu. */
  sellerId?: string;
  valor: number;
  at: string;
  tipo: "primeira" | "recompra";
  origem: "funil" | "importada";
  descricao?: string;
}

export interface DemoData {
  version: number;
  seededAt: string;
  users: User[];
  companies: Company[];
  contacts: Contact[];
  deals: Deal[];
  strategies: Strategy[];
  strategyHistory: Strategy[];
  suggestions: AISuggestion[];
  activities: Activity[];
  interactions: Interaction[];
  conversations: Conversation[];
  quotes: Quote[];
  audit: AuditEntry[];
  notifications: Notification[];
  notificationsError?: boolean;
  routes: RoutePlan[];
  salesRoutes: SalesRoute[];
  vendas: Venda[];
  seq: { codigo: number; quote: number };
}
