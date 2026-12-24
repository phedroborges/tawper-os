import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { DEFAULT_PROPOSAL_STANDARD } from "./config";
import { buildInitialProposalInput, buildProposalPdfBytes, fleetTitle, pdfSafeText, proposalPhone } from "./proposal";
import { buildTawperPresentationDeck } from "./tawper-presentation";
import type { Company, Contact, Deal, User } from "./types";

const sampleCompany: Company = {
  id: "emp-teste",
  codigo: "TWP-099",
  nome: "Usina Rio Claro Bioenergia",
  razaoSocial: "Usina Rio Claro Bioenergia S.A.",
  cnpj: "12.345.678/0001-90",
  status: "ativa",
  ownerId: "u-douglas",
  regiao: "Goiás",
  cidade: "Rio Verde",
  uf: "GO",
  colhedoras: 22,
  modelos: "Case A8800 / John Deere CH570",
  prensa: "Comodato concorrente",
  marcaAtual: "Parker",
  origem: "Prospecção ativa",
  urgencia: "Alta",
  createdAt: "2026-10-01",
  updatedAt: "2026-11-10",
};

const sampleContact: Contact = {
  id: "ctt-1",
  companyId: "emp-teste",
  nome: "Marcelo Prado",
  cargo: "Gerente de Manutenção Agrícola",
  papel: "Decisor",
  influencia: 3,
  whatsapp: "(64) 99911-2233",
  email: "marcelo@rioclaro.example",
  canal: "WhatsApp",
  autorizaContato: true,
  ativo: true,
};

const sampleSeller: User = {
  id: "u-douglas",
  name: "Douglas Ferreira",
  short: "Douglas",
  role: "vendedor",
  title: "Consultor Técnico Comercial",
  initials: "DF",
  color: "#c81421",
  phone: "5517981640028",
  regions: ["Goiás", "Triângulo"],
};

const sampleDeal: Deal = {
  id: "deal-1",
  companyId: "emp-teste",
  ownerId: "u-douglas",
  funnel: "aquisicao",
  stageId: "orcamento",
  titulo: "Implantação de Oficina + Mangueiras Safra",
  valor: 42500,
  status: "aberta",
  createdAt: "2026-11-01",
  stageEnteredAt: "2026-11-08",
  checklist: {},
  history: [],
  ciclo: 1,
};

describe("proposal official HTML presentation (9 slides) & ERP PDF merge", () => {
  it("normalizes unsupported glyphs for WinAnsi PDF embedding", () => {
    expect(pdfSafeText("Proposta — Frota • Safra 2026 ✅")).toBe("Proposta - Frota - Safra 2026");
  });

  it("initializes proposal from company fleet, consultant phone and commercial standards", () => {
    const input = buildInitialProposalInput({
      company: sampleCompany,
      contact: sampleContact,
      owner: sampleSeller,
      deal: sampleDeal,
      standard: DEFAULT_PROPOSAL_STANDARD,
    });

    expect(input.frota.numColhedoras).toBe(22);
    expect(input.frota.marcaFrota).toContain("Case A8800");
    expect(input.vendedor.nome).toBe("Douglas Ferreira");
    expect(input.vendedor.telefone).toBe("(17) 9 8164-0028");
    expect(input.cliente.destinatarioNome).toBe("Marcelo Prado");
    expect(DEFAULT_PROPOSAL_STANDARD.condicoesPagamento).toContain(input.termos.condicaoPagamento);
    expect(DEFAULT_PROPOSAL_STANDARD.validadesDias).toContain(input.termos.validadeDias);
  });

  it("não inventa frota quando o cadastro não tem quantidade nem modelo", () => {
    const company = { ...sampleCompany, colhedoras: undefined, modelos: undefined };
    const input = buildInitialProposalInput({ company, owner: sampleSeller, standard: DEFAULT_PROPOSAL_STANDARD });
    const { html } = buildTawperPresentationDeck(input);
    expect(html).toContain("Frota a levantar em conjunto");
    expect(html).toContain("a confirmar na visita técnica");
    expect(html).not.toMatch(/Frota mapeada|Case \/ John Deere/);
    expect(fleetTitle(5)).toBe("Frota mapeada: 5 máquina(s)");
  });

  it("não leva as observações internas do cadastro para a proposta", () => {
    const company = { ...sampleCompany, observacoes: "ANOTACAO INTERNA: conferir na planilha" };
    const input = buildInitialProposalInput({ company, owner: sampleSeller, standard: DEFAULT_PROPOSAL_STANDARD });
    expect(JSON.stringify(input)).not.toContain("ANOTACAO INTERNA");
    expect(buildTawperPresentationDeck(input).html).toContain("Padronização da montagem de conjuntos hidráulicos");
  });

  it("telefone sai formatado e o link do WhatsApp continua certo, inclusive no DDD 55", () => {
    expect(proposalPhone("+5517981640028")).toBe("(17) 9 8164-0028");
    expect(proposalPhone("")).toBe("");
    const owner = { ...sampleSeller, phone: "+5555981640028" };
    const { html } = buildTawperPresentationDeck(buildInitialProposalInput({ company: sampleCompany, owner, standard: DEFAULT_PROPOSAL_STANDARD }));
    expect(html).toContain("https://wa.me/5555981640028");
    expect(html).toContain("(55) 9 8164-0028");
    expect(html).not.toContain("((55)");
  });

  it("generates strictly 9 presentation slides in PDF without ERP attachment and merges all ERP pages cleanly", async () => {
    const input = buildInitialProposalInput({
      company: sampleCompany,
      contact: sampleContact,
      owner: sampleSeller,
      deal: sampleDeal,
      standard: DEFAULT_PROPOSAL_STANDARD,
    });

    const basePdfBytes = await buildProposalPdfBytes(input);
    const baseDoc = await PDFDocument.load(basePdfBytes);
    expect(baseDoc.getPageCount()).toBe(9);
    const p1Size = baseDoc.getPage(0).getSize();
    expect(Math.round(p1Size.width)).toBe(842);
    expect(Math.round(p1Size.height)).toBe(595);

    // Create a synthetic 2-page ERP quote PDF
    const syntheticErp = await PDFDocument.create();
    syntheticErp.addPage([595.28, 841.89]);
    syntheticErp.addPage([595.28, 841.89]);
    const erpPdfBytes = await syntheticErp.save();

    input.orcamento.numeroExterno = "ERP-004512";
    input.orcamento.valorTotal = 42500;
    input.orcamento.paginasAnexo = 2;

    const mergedBytes = await buildProposalPdfBytes(input, { erpPdfBytes });
    const mergedDoc = await PDFDocument.load(mergedBytes);
    expect(mergedDoc.getPageCount()).toBe(11);
    expect(mergedDoc.getPage(9).getWidth()).toBeCloseTo(595.28);
    await expect(buildProposalPdfBytes(input, { erpPdfBytes:new Uint8Array([1,2,3]) })).rejects.toThrow(/PDF/);
    await expect(buildProposalPdfBytes(input)).rejects.toThrow(/anexo/);
    expect(buildTawperPresentationDeck(input, { mode:"complete" }).slides).toHaveLength(34);
  });

  it("uses the original Tawper HTML & CSS presentation condensed to 9 slides (< 10) with zero sorteio", () => {
    const input = buildInitialProposalInput({
      company: sampleCompany,
      contact: sampleContact,
      owner: sampleSeller,
      deal: sampleDeal,
      standard: DEFAULT_PROPOSAL_STANDARD,
    });
    input.orcamento.numeroExterno = "ERP-009911";
    input.orcamento.valorTotal = 42500;
    input.orcamento.paginasAnexo = 2;

    const deck = buildTawperPresentationDeck(input, { baseUrl: "/apresentacao-tawper" });

    expect(deck.slides).toHaveLength(9);
    expect(deck.slides.length).toBeLessThan(10);
    expect(deck.html).toContain("/apresentacao-tawper/apresentacao.css");
    expect(deck.html).toContain("/apresentacao-tawper/refinamentos.css");
    expect(deck.html).toContain("proposal-stage-body");
    expect(deck.html).toContain("Mangueiras de tecnologia europeia");
    expect(deck.html).toContain("Terminais crimpados, adaptadores e conexões");
    expect(deck.html).toContain("Sistema de cores Tawper");
    expect(deck.html).toContain("Máquina de corte Tawper");
    expect(deck.html).toContain("Prensagem padronizada sem micrômetro");
    expect(deck.html).toContain("Pistola de descontaminação interna");
    expect(deck.html).toContain("Lacre retrátil para proteção da extremidade");
    expect(deck.html).toContain("Gravação a laser customizada no terminal");
    expect(deck.html).toContain("Lacre numerado");
    expect(deck.html).toContain("Painel de indicadores, recorrências e custos");
    expect(deck.html).toContain("Tawper Academy");
    expect(deck.html).toContain("Suporte técnico presencial");
    expect(deck.html).toContain("O DNA de<br/>cada mangueira.");
    expect(deck.html).toContain("ERP-009911");
    expect(deck.html).toContain("5517981640028");
    expect(deck.html.toLowerCase()).not.toContain("sorteio");
  });
});
