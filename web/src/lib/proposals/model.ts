import { DEFAULT_PROPOSAL_STANDARD, type ProposalStandardConfig } from "../config";
import { formatWhatsApp } from "../br-ids";
import { papelRotulo } from "../constants";
import type { Company, Contact, Deal, User } from "../types";

export interface ProposalClientData {
  companyId: string;
  nomeFantasia: string;
  razaoSocial: string;
  cnpj: string;
  cidadeUf: string;
  endereco: string;
  cep: string;
  destinatarioNome: string;
  destinatarioCargo: string;
  destinatarioPapel: string;
  destinatarioFone: string;
  destinatarioEmail: string;
}

export interface ProposalSellerData {
  userId: string;
  nome: string;
  cargo: string;
  telefone: string;
  email: string;
  regiao: string;
}

export interface ProposalEquipmentFleet {
  numColhedoras: number;
  marcaFrota: string;
  prensa: string;
  conector: string;
  espiral: string;
  fornecedorAtual: string;
  modalidadeAtendimento: string;
  gargaloPrincipal: string;
}

export interface ProposalBudgetMeta {
  numeroExterno: string;
  nomeArquivo?: string;
  valorTotal?: number | null;
  resumoEscopo: string;
  destaques: string[];
  condicaoDetectada?: string;
  paginasAnexo: number;
}

export interface ProposalTerms {
  codigo: string;
  dataEmissao: string;
  validadeDias: number;
  condicaoPagamento: string;
  frete: string;
  prazoEntrega: string;
  garantia: string;
  observacoes: string;
  mostrarValores: boolean;
}

export interface ProposalDocumentInput {
  cliente: ProposalClientData;
  vendedor: ProposalSellerData;
  frota: ProposalEquipmentFleet;
  orcamento: ProposalBudgetMeta;
  termos: ProposalTerms;
  dealId?: string;
  dealTitulo?: string;
}

export interface ProposalPdfAssets {
  logoPngBytes?: Uint8Array | null;
  workshopPhotoBytes?: Uint8Array | null;
  capaHeroBytes?: Uint8Array | null;
  reliabilityBytes?: Uint8Array | null;
  terminaisBytes?: Uint8Array | null;
  coresBytes?: Uint8Array | null;
  prensaBytes?: Uint8Array | null;
  academyBytes?: Uint8Array | null;
  hydrasenseBytes?: Uint8Array | null;
  erpPdfBytes?: Uint8Array | null;
}

export function defaultSellerEmail(user?: Pick<User, "name" | "short"> | null): string {
  const base = (user?.short || user?.name || "comercial")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
  return `${base || "comercial"}@tawper.com.br`;
}

/** Telefone como o resto da proposta escreve: (17) 9 9125-2896. */
export function proposalPhone(raw?: string | null): string {
  return formatWhatsApp(raw).replace(/\) 9(\d{4}-\d{4})$/, ") 9 $1");
}

/** Sem a quantidade no cadastro (0), a proposta não inventa número. */
export function fleetTitle(numColhedoras: number): string {
  return numColhedoras > 0 ? `Frota mapeada: ${numColhedoras} máquina(s)` : "Frota a levantar em conjunto";
}

export function pdfSafeText(v: string | number | null | undefined): string {
  return String(v ?? "")
    .normalize("NFC")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function addDaysIso(isoDate: string, days: number): string {
  const base = isoDate ? new Date(`${isoDate}T12:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return isoDate;
  base.setDate(base.getDate() + Math.max(0, days));
  const dd = String(base.getDate()).padStart(2, "0");
  const mm = String(base.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${base.getFullYear()}`;
}

export function fmtIsoDate(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return isoDate;
}

export function buildInitialProposalInput(args: {
  company: Company;
  contact?: Contact | null;
  contacts?: Contact[];
  deal?: Deal | null;
  owner?: User | null;
  seller?: User | null;
  standard?: ProposalStandardConfig | null;
  sequenceNumber?: number;
}): ProposalDocumentInput {
  const { company, deal, sequenceNumber = 1 } = args;
  const seller = args.seller ?? args.owner ?? null;
  const standard = args.standard ?? DEFAULT_PROPOSAL_STANDARD;
  const todayIso = new Date().toISOString().slice(0, 10);
  const year = todayIso.slice(0, 4);

  const contactsList = args.contacts ?? (args.contact ? [args.contact] : []);
  const primaryContact =
    args.contact ??
    contactsList.find((c) => c.papel === "Decisor" || c.influencia === 3) ??
    contactsList.find((c) => c.whatsapp || c.email) ??
    contactsList[0];

  const condicaoDefault =
    standard.condicaoPagamento || standard.condicoesPagamento[0] || DEFAULT_PROPOSAL_STANDARD.condicaoPagamento;
  const freteDefault = standard.frete || standard.opcoesFrete[0] || DEFAULT_PROPOSAL_STANDARD.frete;
  const entregaDefault =
    standard.prazoEntrega || standard.opcoesEntrega[0] || DEFAULT_PROPOSAL_STANDARD.prazoEntrega;
  const cidadeUf = [company.cidade, company.uf].filter(Boolean).join(" / ") || "Brasil";

  return {
    cliente: {
      companyId: company.id,
      nomeFantasia: company.nome,
      razaoSocial: company.razaoSocial || company.nome,
      cnpj: company.cnpj || "A confirmar",
      cidadeUf,
      endereco: company.endereco || "",
      cep: company.cep || "",
      destinatarioNome: primaryContact?.nome || "Equipe Técnica & Compras",
      destinatarioCargo: primaryContact?.cargo || "Manutenção / Suprimentos",
      destinatarioPapel: primaryContact ? papelRotulo(primaryContact.papel) : "Decisor / Compras",
      destinatarioFone: primaryContact?.whatsapp || "",
      destinatarioEmail: primaryContact?.email || "",
    },
    vendedor: {
      userId: seller?.id || "",
      nome: seller?.name || "Consultor Tawper",
      cargo: seller?.title || (seller ? papelRotulo(seller.role) : "Consultor Comercial"),
      telefone: proposalPhone(seller?.phone),
      email: defaultSellerEmail(seller),
      regiao: seller?.regions?.join(" · ") || company.regiao || "",
    },
    frota: {
      numColhedoras: company.colhedoras ?? 0,
      marcaFrota: company.modelos?.trim() || "a confirmar na visita técnica",
      prensa: company.prensa || "A avaliar em oficina",
      conector: "JIC / ORFS / SAE",
      espiral: "Proteção antichama / alta abrasão",
      fornecedorAtual: company.marcaAtual || company.concorrente || "Em diagnóstico",
      modalidadeAtendimento:
        company.prensa === "Comodato Tawper"
          ? "Recorrência & Comodato Ativo Tawper"
          : "Venda Direta & Comodato de Estrutura",
      // As observações do cadastro são anotação interna: nunca entram na proposta.
      gargaloPrincipal:
        "Padronização da montagem de conjuntos hidráulicos na unidade, redução do tempo de máquina parada por rompimento e rastreabilidade individual HydraSense.",
    },
    orcamento: {
      numeroExterno: "",
      nomeArquivo: "",
      valorTotal: deal?.valor && deal.valor > 0 ? deal.valor : null,
      resumoEscopo:
        "Fornecimento programado de mangueiras hidráulicas, terminais padronizados, estruturação técnica de oficina e rastreabilidade operacional conforme orçamento oficial emitido no ERP Tawper.",
      destaques: [
        "Padronização de mangueiras e conexões críticas para a frota ativa",
        "Identificação visual por Sistema de Cores Tawper e lacre de proteção",
        "Capacitação da equipe via Tawper Academy e inspeção contínua HydraSense",
      ],
      condicaoDetectada: "",
      paginasAnexo: 0,
    },
    termos: {
      codigo: `PROP-${year}-${String(sequenceNumber).padStart(4, "0")}`,
      dataEmissao: todayIso,
      validadeDias: standard.validadeDias || DEFAULT_PROPOSAL_STANDARD.validadeDias,
      condicaoPagamento: condicaoDefault,
      frete: freteDefault,
      prazoEntrega: entregaDefault,
      garantia: "Garantia Tawper contra defeitos de fabricação e prensagem conforme especificação técnica.",
      observacoes: standard.observacoesPadrao || DEFAULT_PROPOSAL_STANDARD.observacoesPadrao,
      mostrarValores: standard.mostrarValores ?? true,
    },
    dealId: deal?.id,
    dealTitulo: deal?.titulo,
  };
}
