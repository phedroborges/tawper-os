import { rgb, type PDFDocument, type PDFImage } from "pdf-lib";
import { fleetTitle, pdfSafeText, type ProposalDocumentInput } from "./model";
import { C, H, W, drawCoverImage, drawKicker, drawLines, drawTopbarAndFooter, rectTop, type TextCtx } from "./pdf-primitives";

export interface IntroSlidesContext {
  doc: PDFDocument;
  fonts: TextCtx;
  input: ProposalDocumentInput;
  nomeCliente: string;
  emissaoFmt: string;
  totalSlides: number;
  logoImg: PDFImage | null;
  capaImg: PDFImage | null;
  relImg: PDFImage | null;
}

/** SLIDE 01 — CAPA OFICIAL PERSONALIZADA */
export function drawCoverSlide(ctx: IntroSlidesContext) {
  const { doc, fonts, input, nomeCliente, emissaoFmt, totalSlides, logoImg, capaImg } = ctx;
  const { regular, bold } = fonts;

  const s1 = doc.addPage([W, H]);
  rectTop(s1, 0, 0, W, H, C.ink);
  if (capaImg) {
    drawCoverImage(s1, capaImg, 0, 0, W, H);
    s1.drawRectangle({ x: 0, y: 0, width: W, height: H, color: C.ink, opacity: 0.78 });
  }
  drawTopbarAndFooter(s1, fonts, {
    topic: `PROPOSTA COMERCIAL · ${input.termos.codigo}`,
    footerLeft: `TAWPER · PROPOSTA ${input.termos.codigo} · ${nomeCliente}`,
    slideNum: 1,
    totalSlides,
    dark: true,
    logoImg,
  });

  drawKicker(
    s1,
    fonts,
    42,
    115,
    `PREPARADO PARA ${nomeCliente}${input.cliente.cidadeUf ? ` · ${input.cliente.cidadeUf}` : ""}`,
    C.white,
  );

  const hEnd = drawLines(s1, "Soluções completas em mangueiras hidráulicas", {
    x: 42,
    yTop: 140,
    font: bold,
    size: 42,
    maxWidth: 560,
    lineHeight: 46,
    color: C.white,
    maxLines: 2,
  });

  drawLines(
    s1,
    `Tecnologia, padronização de oficina, fornecimento direto e rastreabilidade para a operação da ${nomeCliente}.`,
    {
      x: 42,
      yTop: hEnd + 18,
      font: regular,
      size: 15,
      maxWidth: 460,
      lineHeight: 21,
      color: C.lightMuted,
      maxLines: 3,
    },
  );

  rectTop(s1, 42, 488, W - 84, 42, C.ink, { color: rgb(45 / 255, 58 / 255, 92 / 255), width: 1 });
  rectTop(s1, 42, 488, 4, 42, C.red);
  drawLines(
    s1,
    `A/C ${input.cliente.destinatarioNome} (${input.cliente.destinatarioCargo})  ·  Consultor Tawper: ${input.vendedor.nome}${
      input.vendedor.telefone ? `, ${input.vendedor.telefone}` : ""
    }  ·  Emissão: ${emissaoFmt}`,
    {
      x: 58,
      yTop: 502,
      font: bold,
      size: 10.5,
      maxWidth: W - 116,
      lineHeight: 14,
      color: C.white,
      maxLines: 1,
    },
  );
}

/** SLIDE 02 — DIAGNÓSTICO OPERACIONAL DO CLIENTE */
export function drawDiagnosisSlide(ctx: IntroSlidesContext) {
  const { doc, fonts, input, nomeCliente, totalSlides } = ctx;
  const { regular, bold } = fonts;

  const s2 = doc.addPage([W, H]);
  rectTop(s2, 0, 0, W, H, C.white);
  drawTopbarAndFooter(s2, fonts, {
    topic: `DIAGNÓSTICO DO CLIENTE · ${input.termos.codigo}`,
    footerLeft: `TAWPER · DIAGNÓSTICO OPERACIONAL · ${nomeCliente}`,
    slideNum: 2,
    totalSlides,
  });

  drawKicker(s2, fonts, 42, 76, "CENÁRIO OPERACIONAL MAPEADO", C.ink);
  drawLines(s2, `A operação da ${nomeCliente} no centro da proposta.`, {
    x: 42,
    yTop: 96,
    font: bold,
    size: 24,
    maxWidth: W - 84,
    lineHeight: 28,
    color: C.ink,
    maxLines: 2,
  });

  const cells = [
    { idx: "01 · UNIDADE / EMPRESA", val: input.cliente.razaoSocial || nomeCliente, sub: `CNPJ: ${input.cliente.cnpj}` },
    { idx: "02 · LOCALIZAÇÃO", val: input.cliente.cidadeUf, sub: input.cliente.endereco || "Unidade operacional" },
    { idx: "03 · DESTINATÁRIO", val: input.cliente.destinatarioNome, sub: input.cliente.destinatarioCargo },
    { idx: "04 · CONSULTOR DEDICADO", val: input.vendedor.nome, sub: `WhatsApp: ${input.vendedor.telefone || "Atendimento direto"}` },
  ];
  for (let i = 0; i < 4; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = 42 + col * 206;
    const cy = 200 + row * 92;
    rectTop(s2, cx, cy, 192, 2, C.blue);
    s2.drawText(pdfSafeText(cells[i].idx), { x: cx, y: H - (cy + 16), font: bold, size: 7.5, color: C.red });
    drawLines(s2, cells[i].val, { x: cx, yTop: cy + 24, font: bold, size: 11.5, maxWidth: 192, lineHeight: 14, color: C.ink, maxLines: 2 });
    drawLines(s2, cells[i].sub, { x: cx, yTop: cy + 54, font: regular, size: 9, maxWidth: 192, lineHeight: 12, color: C.muted, maxLines: 2 });
  }

  rectTop(s2, 42, 398, 400, 120, C.paper);
  rectTop(s2, 42, 398, 4, 120, C.red);
  s2.drawText("OBJETIVO TÉCNICO E DIRETRIZES DA IMPLANTAÇÃO", {
    x: 56,
    y: H - 418,
    font: bold,
    size: 7.5,
    color: C.blue,
  });
  drawLines(s2, input.frota.gargaloPrincipal, {
    x: 56,
    yTop: 428,
    font: regular,
    size: 10.5,
    maxWidth: 374,
    lineHeight: 15,
    color: C.ink,
    maxLines: 5,
  });

  rectTop(s2, 468, 174, 332, 344, C.blue);
  const fleetItems = [
    {
      n: "01",
      t: fleetTitle(input.frota.numColhedoras),
      d: `Equipamentos de referência: ${input.frota.marcaFrota}.`,
    },
    {
      n: "02",
      t: "Estrutura de prensagem na oficina",
      d: `Configuração prevista: ${input.frota.prensa} com sistema visual de cores.`,
    },
    {
      n: "03",
      t: "Padrão atual e evolução Tawper",
      d: `Referência atual (${input.frota.fornecedorAtual}) -> Padronização Tawper + HydraSense.`,
    },
  ];
  for (let i = 0; i < fleetItems.length; i++) {
    const fy = 198 + i * 106;
    s2.drawText(fleetItems[i].n, { x: 492, y: H - (fy + 16), font: bold, size: 15, color: C.pinkAccent });
    drawLines(s2, fleetItems[i].t, { x: 534, yTop: fy + 2, font: bold, size: 13.5, maxWidth: 246, lineHeight: 17, color: C.white, maxLines: 2 });
    drawLines(s2, fleetItems[i].d, { x: 534, yTop: fy + 40, font: regular, size: 10.5, maxWidth: 246, lineHeight: 14, color: C.lightMuted, maxLines: 3 });
    if (i < 2) rectTop(s2, 492, fy + 92, 286, 0.75, rgb(95 / 255, 110 / 255, 170 / 255));
  }
}

/** SLIDE 03 — QUALIDADE DA LINHA TAWPER (+8 ANOS NO MERCADO) */
export function drawQualitySlide(ctx: IntroSlidesContext) {
  const { doc, fonts, totalSlides, logoImg, relImg } = ctx;
  const { regular, bold } = fonts;

  const s3 = doc.addPage([W, H]);
  rectTop(s3, 0, 0, W, H, C.blue);
  if (relImg) {
    drawCoverImage(s3, relImg, 360, 0, W - 360, H);
    rectTop(s3, 0, 0, 360, H, C.blue); // a foto passa da borda esquerda
    s3.drawRectangle({ x: 360, y: 0, width: 180, height: H, color: C.blue, opacity: 0.72 });
  }
  drawTopbarAndFooter(s3, fonts, {
    topic: "A TAWPER",
    footerLeft: "TAWPER · CONFIABILIDADE COMPROVADA",
    slideNum: 3,
    totalSlides,
    dark: true,
    logoImg,
  });

  drawKicker(s3, fonts, 42, 90, "QUALIDADE COMPROVADA EM CAMPO", C.white);
  drawLines(s3, "Qualidade da linha Tawper.", {
    x: 42,
    yTop: 112,
    font: bold,
    size: 32,
    maxWidth: 420,
    lineHeight: 36,
    color: C.white,
  });

  s3.drawText("Mais de 8 anos", {
    x: 42,
    y: H - 245,
    font: bold,
    size: 46,
    color: C.white,
  });
  drawLines(
    s3,
    "no mercado entregando confiabilidade e mais de 2 milhões de metros de mangueiras vendidos sem histórico de defeito de fabricação.",
    {
      x: 42,
      yTop: 262,
      font: regular,
      size: 20,
      maxWidth: 410,
      lineHeight: 27,
      color: C.white,
      maxLines: 5,
    },
  );
}

/** SLIDE 04 — O IMPACTO DA PARADA (R$ 7.700 / 9,1%) */
export function drawImpactSlide(ctx: IntroSlidesContext) {
  const { doc, fonts, totalSlides } = ctx;
  const { regular, bold } = fonts;

  const s4 = doc.addPage([W, H]);
  rectTop(s4, 0, 0, W, H, C.white);
  drawTopbarAndFooter(s4, fonts, {
    topic: "O IMPACTO",
    footerLeft: "TAWPER · SIMULAÇÃO DE PARADA",
    slideNum: 4,
    totalSlides,
  });

  drawKicker(s4, fonts, 42, 82, "SIMULAÇÃO DE 1 HORA DE MÁQUINA PARADA", C.ink);
  drawLines(s4, "A mangueira é apenas uma parte da conta.", {
    x: 42,
    yTop: 104,
    font: bold,
    size: 32,
    maxWidth: 720,
    lineHeight: 36,
    color: C.ink,
  });

  s4.drawText("R$", { x: 42, y: H - 228, font: bold, size: 18, color: C.ink });
  s4.drawText("7.700", { x: 42, y: H - 292, font: bold, size: 68, color: C.ink });
  drawLines(s4, "Custo estimado em 1 hora de colhedora parada durante a safra.", {
    x: 42,
    yTop: 310,
    font: regular,
    size: 12,
    maxWidth: 260,
    lineHeight: 16,
    color: C.muted,
  });

  s4.drawText("9,1%", { x: 42, y: H - 418, font: bold, size: 36, color: C.red });
  drawLines(s4, "A mangueira representa apenas 9,1% do prejuízo total do evento.", {
    x: 140,
    yTop: 390,
    font: regular,
    size: 12,
    maxWidth: 200,
    lineHeight: 16,
    color: C.ink,
  });

  const bars = [
    { label: "Colheita interrompida (produção)", val: "R$ 5.000", pct: 1.0 },
    { label: "Conjunto de mangueira + conexões", val: "R$ 700", pct: 0.18 },
    { label: "Óleo hidráulico perdido", val: "R$ 1.500", pct: 0.34 },
    { label: "Deslocamento + hora mecânica", val: "R$ 500", pct: 0.14 },
  ];
  for (let i = 0; i < bars.length; i++) {
    const by = 210 + i * 64;
    s4.drawText(pdfSafeText(bars[i].label), { x: 390, y: H - (by + 14), font: regular, size: 12, color: C.ink });
    const vw = bold.widthOfTextAtSize(bars[i].val, 16);
    s4.drawText(bars[i].val, { x: W - 42 - vw, y: H - (by + 14), font: bold, size: 16, color: C.ink });
    rectTop(s4, 390, by + 22, 409, 10, C.line);
    rectTop(s4, 390, by + 22, Math.max(12, 409 * bars[i].pct), 10, C.blue);
  }

  rectTop(s4, 42, 500, W - 84, 0.75, C.line);
  s4.drawText("Valores médios de referência operacional em frentes de colheita mecanizada.", {
    x: 42,
    y: H - 522,
    font: regular,
    size: 9.5,
    color: C.muted,
  });
}
