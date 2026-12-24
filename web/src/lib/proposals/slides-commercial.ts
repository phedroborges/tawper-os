import type { PDFDocument } from "pdf-lib";
import { money } from "../utils";
import { pdfSafeText, type ProposalDocumentInput } from "./model";
import { C, H, W, drawKicker, drawLines, drawTopbarAndFooter, rectTop, type TextCtx } from "./pdf-primitives";

export interface CommercialSlidesContext {
  doc: PDFDocument;
  fonts: TextCtx;
  input: ProposalDocumentInput;
  nomeCliente: string;
  emissaoFmt: string;
  validadeFmt: string;
  erpPageCount: number;
  totalSlides: number;
}

/** SLIDE 08 — INVESTIMENTO (ORÇAMENTO ERP) & CONDIÇÕES COMERCIAIS */
export function drawCommercialSlide(ctx: CommercialSlidesContext) {
  const { doc, fonts, input, nomeCliente, emissaoFmt, validadeFmt, erpPageCount, totalSlides } = ctx;
  const { regular, bold } = fonts;

  const s8 = doc.addPage([W, H]);
  rectTop(s8, 0, 0, W, H, C.white);
  drawTopbarAndFooter(s8, fonts, {
    topic: `INVESTIMENTO E CONDIÇÕES · ${input.termos.codigo}`,
    footerLeft: `TAWPER · CONDIÇÕES COMERCIAIS · ${input.termos.codigo}`,
    slideNum: 8,
    totalSlides,
  });

  drawKicker(s8, fonts, 42, 82, "FORNECIMENTO DIRETO DE IMPORTADORA · SEM INTERMEDIAÇÃO", C.ink);
  drawLines(s8, "Condições comerciais e orçamento oficial Tawper.", {
    x: 42,
    yTop: 104,
    font: bold,
    size: 30,
    maxWidth: 740,
    lineHeight: 34,
    color: C.ink,
  });

  const hasValor = Boolean(input.termos.mostrarValores && input.orcamento.valorTotal && input.orcamento.valorTotal > 0);
  const erpBadge = input.orcamento.numeroExterno
    ? `ORÇAMENTO ERP Nº ${input.orcamento.numeroExterno}`
    : "ESCOPO & CONDIÇÕES COMERCIAIS";

  s8.drawText(pdfSafeText(erpBadge), { x: 42, y: H - 206, font: bold, size: 9.5, color: C.red });
  const mainVal =
    hasValor && input.orcamento.valorTotal
      ? money(input.orcamento.valorTotal, true)
      : input.orcamento.numeroExterno
        ? `Orçamento #${input.orcamento.numeroExterno}`
        : "Fornecimento & Comodato";

  drawLines(s8, mainVal, {
    x: 42,
    yTop: 216,
    font: bold,
    size: hasValor ? 36 : 26,
    maxWidth: 300,
    lineHeight: hasValor ? 40 : 30,
    color: C.blue,
    maxLines: 2,
  });

  drawLines(s8, input.orcamento.resumoEscopo, {
    x: 42,
    yTop: 274,
    font: regular,
    size: 10.5,
    maxWidth: 300,
    lineHeight: 15,
    color: C.ink,
    maxLines: 5,
  });

  rectTop(s8, 42, 368, 300, 96, C.paper);
  rectTop(s8, 42, 368, 4, 96, C.red);
  const callTitle =
    erpPageCount > 0
      ? `Orçamento ERP original anexo (${erpPageCount} pág.)`
      : `Importação direta Tawper -> ${nomeCliente}`;
  s8.drawText(pdfSafeText(callTitle), { x: 56, y: H - 388, font: bold, size: 10.5, color: C.ink });
  drawLines(
    s8,
    (input.orcamento.destaques ?? []).slice(0, 3).join(" · ") ||
      "Detalhamento de itens, códigos e quantidades conforme orçamento emitido no ERP da Tawper.",
    {
      x: 56,
      yTop: 398,
      font: regular,
      size: 9.2,
      maxWidth: 274,
      lineHeight: 13.5,
      color: C.muted,
      maxLines: 4,
    },
  );

  const terms = [
    { idx: "01 · CONDIÇÃO DE PAGAMENTO", val: input.termos.condicaoPagamento, sub: "Faturamento direto pela Tawper conforme cronograma acordado." },
    { idx: "02 · PRAZO DE ENTREGA", val: input.termos.prazoEntrega, sub: "Inclui entrega técnica, bancada e capacitação na unidade." },
    { idx: "03 · FRETE E LOGÍSTICA", val: input.termos.frete, sub: "Atendimento pelas unidades de Monte Aprazível/SP e Maceió/AL." },
    { idx: "04 · VALIDADE DA PROPOSTA", val: `${input.termos.validadeDias} dias corridos`, sub: `Emitida em ${emissaoFmt} · Válida até ${validadeFmt}.` },
  ];
  for (let i = 0; i < 4; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const tx = 374 + col * 218;
    const ty = 200 + row * 134;
    rectTop(s8, tx, ty, 204, 2, C.blue);
    s8.drawText(pdfSafeText(terms[i].idx), { x: tx, y: H - (ty + 18), font: bold, size: 7.5, color: C.red });
    drawLines(s8, terms[i].val, { x: tx, yTop: ty + 28, font: bold, size: 14, maxWidth: 204, lineHeight: 17, color: C.ink, maxLines: 2 });
    drawLines(s8, terms[i].sub, { x: tx, yTop: ty + 68, font: regular, size: 9.5, maxWidth: 204, lineHeight: 13.5, color: C.muted, maxLines: 3 });
  }

  rectTop(s8, 42, 502, W - 84, 0.75, C.line);
  s8.drawText(
    pdfSafeText(
      `Proposta Comercial Nº ${input.termos.codigo} · Destinada a ${nomeCliente} (CNPJ ${input.cliente.cnpj}) · Responsável: ${input.vendedor.nome}`,
    ),
    { x: 42, y: H - 522, font: regular, size: 9, color: C.muted },
  );
}

/** SLIDE 09 — FALE COM A TAWPER, CONSULTOR RESPONSÁVEL & ACEITE FORMAL */
export function drawContactSlide(ctx: CommercialSlidesContext) {
  const { doc, fonts, input, nomeCliente, totalSlides } = ctx;
  const { regular, bold } = fonts;

  const s9 = doc.addPage([W, H]);
  rectTop(s9, 0, 0, W, H, C.white);
  drawTopbarAndFooter(s9, fonts, {
    topic: `CONTATO E FORMALIZAÇÃO · ${input.termos.codigo}`,
    footerLeft: "TAWPER · MANGUEIRAS E CONEXÕES",
    slideNum: 9,
    totalSlides,
  });

  drawKicker(s9, fonts, 42, 82, `PRÓXIMO PASSO COM A ${nomeCliente}`, C.ink);
  drawLines(s9, "Fale com a Tawper", {
    x: 42,
    yTop: 104,
    font: bold,
    size: 36,
    maxWidth: 600,
    lineHeight: 40,
    color: C.ink,
  });

  const cols = [
    {
      pill: "CONSULTOR RESPONSÁVEL",
      featured: true,
      name: input.vendedor.nome || "Consultor Tawper",
      region: `${input.vendedor.cargo} · ${input.vendedor.regiao || "Atendimento Dedicado"}`,
      phone: input.vendedor.telefone || "(17) 9 9125-2896",
      email: input.vendedor.email || "tawper@tawper.com.br",
    },
    {
      pill: "COORDENAÇÃO SÃO PAULO",
      featured: false,
      name: "Murilo & Nilton",
      region: "Monte Aprazível · São Paulo",
      phone: "(17) 9 9125-2896",
      email: "Nilton: (17) 9 8230-2700",
    },
    {
      pill: "UNIDADE NORDESTE",
      featured: false,
      name: "Douglas",
      region: "Maceió · Alagoas",
      phone: "(17) 9 8164-0028",
      email: "Ponto de apoio Nordeste",
    },
  ];

  const colW = (W - 84 - 48) / 3;
  for (let i = 0; i < cols.length; i++) {
    const cx = 42 + i * (colW + 24);
    const cy = 196;
    if (cols[i].featured) {
      rectTop(s9, cx, cy, colW, 195, C.paper);
      rectTop(s9, cx, cy, colW, 3.5, C.red);
    } else {
      rectTop(s9, cx, cy, colW, 2, C.line);
    }
    const px = cols[i].featured ? cx + 14 : cx;
    rectTop(s9, px, cy + 14, 136, 16, cols[i].featured ? C.red : C.line);
    s9.drawText(pdfSafeText(cols[i].pill), {
      x: px + 6,
      y: H - (cy + 25),
      font: bold,
      size: 7,
      color: cols[i].featured ? C.white : C.blue,
    });

    drawLines(s9, cols[i].name, {
      x: px,
      yTop: cy + 40,
      font: bold,
      size: 18,
      maxWidth: colW - 24,
      lineHeight: 22,
      color: C.ink,
      maxLines: 2,
    });
    drawLines(s9, cols[i].region, {
      x: px,
      yTop: cy + 84,
      font: regular,
      size: 10,
      maxWidth: colW - 24,
      lineHeight: 13.5,
      color: C.muted,
      maxLines: 2,
    });
    s9.drawText(pdfSafeText(cols[i].phone), {
      x: px,
      y: H - (cy + 138),
      font: bold,
      size: 14,
      color: C.blue,
    });
    s9.drawText(pdfSafeText(cols[i].email), {
      x: px,
      y: H - (cy + 162),
      font: regular,
      size: 9.5,
      color: C.muted,
    });
  }

  rectTop(s9, 42, 428, W - 84, 1, C.line);
  s9.drawText("tawper@tawper.com.br", { x: 42, y: H - 458, font: bold, size: 14, color: C.blue });
  s9.drawText("Av. Santos Dumont, 1845 · Jardim Melo · Monte Aprazível, São Paulo", {
    x: 42,
    y: H - 478,
    font: regular,
    size: 10.5,
    color: C.muted,
  });

  rectTop(s9, 430, 442, 370, 74, C.paper);
  rectTop(s9, 430, 442, 3.5, 74, C.blue);
  s9.drawText(pdfSafeText(`DE ACORDO / ACEITE DA PROPOSTA ${input.termos.codigo}`), {
    x: 444,
    y: H - 458,
    font: bold,
    size: 7.5,
    color: C.blue,
  });
  drawLines(s9, `${nomeCliente} · A/C ${input.cliente.destinatarioNome}`, {
    x: 444,
    yTop: 465,
    font: bold,
    size: 10,
    maxWidth: 344,
    lineHeight: 13,
    color: C.ink,
    maxLines: 1,
  });
  s9.drawText("Assinatura / Carimbo: _______________________   Data: ____/____/2026", {
    x: 444,
    y: H - 502,
    font: regular,
    size: 8.5,
    color: C.muted,
  });
}
