import type { PDFDocument, PDFImage, RGB } from "pdf-lib";
import { pdfSafeText } from "./model";
import { C, H, W, drawCoverImage, drawKicker, drawLines, drawTopbarAndFooter, rectTop, type TextCtx } from "./pdf-primitives";

export interface PortfolioSlidesContext {
  doc: PDFDocument;
  fonts: TextCtx;
  totalSlides: number;
  logoImg: PDFImage | null;
  hydraImg: PDFImage | null;
}

interface PortfolioSlideMeta {
  topic: string;
  footerLeft: string;
  kicker: string;
  title: string;
  accent: RGB;
  closing: string;
}

interface PortfolioItem {
  num: string;
  tag: string;
  title: string;
  desc: string;
  accent: RGB;
}

function drawPortfolioGridSlide(
  doc: PDFDocument,
  fonts: TextCtx,
  totalSlides: number,
  slideNum: number,
  slide: PortfolioSlideMeta,
  items: PortfolioItem[],
) {
  const { regular, bold } = fonts;
  const page = doc.addPage([W, H]);
  rectTop(page, 0, 0, W, H, C.white);
  drawTopbarAndFooter(page, fonts, { topic: slide.topic, footerLeft: slide.footerLeft, slideNum, totalSlides });

  drawKicker(page, fonts, 42, 74, slide.kicker, C.ink);
  drawLines(page, slide.title, { x: 42, yTop: 94, font: bold, size: 24, maxWidth: W - 84, lineHeight: 28, color: C.ink, maxLines: 1 });

  items.forEach((item, i) => {
    const cx = 42 + (i % 2) * 384;
    const cy = 142 + Math.floor(i / 2) * 116;
    rectTop(page, cx, cy, 372, 104, C.paper, { color: C.line, width: 0.75 });
    rectTop(page, cx, cy, 372, 3, item.accent);
    rectTop(page, cx + 12, cy + 14, 26, 22, item.accent);
    page.drawText(item.num, { x: cx + 18, y: H - (cy + 29), font: bold, size: 10, color: C.white });
    page.drawText(pdfSafeText(item.tag), { x: cx + 46, y: H - (cy + 24), font: bold, size: 7.5, color: item.accent });
    page.drawText(pdfSafeText(item.title), { x: cx + 46, y: H - (cy + 40), font: bold, size: 12, color: C.ink });
    drawLines(page, item.desc, { x: cx + 12, yTop: cy + 50, font: regular, size: 9.2, maxWidth: 348, lineHeight: 12.5, color: C.muted, maxLines: 3 });
  });

  rectTop(page, 42, 496, W - 84, 30, C.ink);
  rectTop(page, 42, 496, 4, 30, slide.accent);
  page.drawText(pdfSafeText(slide.closing), { x: 56, y: H - 515, font: bold, size: 9, color: C.white });
}

/** SLIDES 05 E 06 — PORTFÓLIO COMPLETO (ITENS 01 A 12) */
export function drawPortfolioSlides(ctx: PortfolioSlidesContext) {
  const { doc, fonts, totalSlides } = ctx;

  drawPortfolioGridSlide(
    doc,
    fonts,
    totalSlides,
    5,
    {
      topic: "PORTFÓLIO COMPLETO TAWPER · PARTE 1 DE 2",
      footerLeft: "TAWPER · PORTFÓLIO DE PRODUTOS E EQUIPAMENTOS (1/2)",
      kicker: "DA ESCOLHA DO COMPONENTE À MONTAGEM NA BANCADA (ITENS 01 A 06)",
      title: "Produtos, conexões e equipamentos de oficina Tawper.",
      accent: C.red,
      closing: "Fluxo de Bancada Tawper: Especificação ISO/MSHA/CCS -> Corte preciso -> Seleção por cor -> Prensagem com final de curso -> Descontaminação.",
    },
    [
      {
        num: "01",
        tag: "ALTA PRESSÃO · ISO · MSHA · CCS",
        title: "Mangueiras de tecnologia europeia",
        desc: "Origem técnica inglesa para aplicações agrícolas, industriais, florestais e mineração (4SH, 4SP, R13, R15, 2SN e R17).",
        accent: C.red,
      },
      {
        num: "02",
        tag: "COMPONENTES DO CONJUNTO",
        title: "Terminais crimpados, adaptadores e conexões",
        desc: "Terminais retos, curvos e adaptadores definidos em conjunto com a mangueira e a capa para compatibilidade exata.",
        accent: C.blue,
      },
      {
        num: "03",
        tag: "IDENTIFICAR -> CONFERIR -> MONTAR",
        title: "Sistema de cores Tawper (Mangueira + Castanha)",
        desc: "A cor da identificação na mangueira corresponde à cor da castanha da prensa (vermelho, verde, amarelo e roxo).",
        accent: C.red,
      },
      {
        num: "04",
        tag: "PREPARAÇÃO DA MANGUEIRA",
        title: "Máquina de corte Tawper",
        desc: "Equipamento próprio de bancada para corte preciso da mangueira no comprimento definido para cada conjunto.",
        accent: C.blue,
      },
      {
        num: "05",
        tag: "PRENSA COM FINAL DE CURSO",
        title: "Prensagem padronizada sem micrômetro",
        desc: "Prensa hidráulica com final de curso que dispensa ajustes por micrômetro: processo repetível, ágil e sem retrabalho.",
        accent: C.red,
      },
      {
        num: "06",
        tag: "MONTAGEM -> LIMPEZA INTERNA -> PROTEÇÃO",
        title: "Pistola de descontaminação interna",
        desc: "Remove resíduos internos de corte e borracha da mangueira antes da instalação, protegendo bombas e válvulas.",
        accent: C.blue,
      },
    ],
  );

  drawPortfolioGridSlide(
    doc,
    fonts,
    totalSlides,
    6,
    {
      topic: "PORTFÓLIO COMPLETO TAWPER · PARTE 2 DE 2",
      footerLeft: "TAWPER · PROTEÇÃO, INTELIGÊNCIA E SUPORTE TÉCNICO (2/2)",
      kicker: "PROTEÇÃO, RASTREABILIDADE, CAPACITAÇÃO E FORNECIMENTO DIRETO (ITENS 07 A 12)",
      title: "Identificação, HydraSense, Academy e suporte em campo.",
      accent: C.orange,
      closing: "Ecossistema Integrado Tawper: Lacre retrátil + Gravação a laser -> Rastreabilidade HydraSense -> Tawper Academy -> Fornecimento direto.",
    },
    [
      {
        num: "07",
        tag: "ARMAZENAMENTO · TRANSPORTE · INSTALAÇÃO",
        title: "Lacre retrátil para proteção da extremidade",
        desc: "O lacre termoencolhível se ajusta ao terminal após a limpeza e protege a abertura da mangueira até a instalação.",
        accent: C.blue,
      },
      {
        num: "08",
        tag: "EQUIPAMENTO · POSIÇÃO · DATA",
        title: "Gravação a laser customizada no terminal",
        desc: "Identificação permanente gravada na capa metálica com os dados da operação e código individual do conjunto.",
        accent: C.red,
      },
      {
        num: "09",
        tag: "HYDRASENSE · IDENTIDADE INDIVIDUAL",
        title: "Lacre numerado & registro do conjunto",
        desc: "O número do lacre conecta a mangueira ao seu histórico: montador, terminais, comprimento, máquina e horímetro.",
        accent: C.orange,
      },
      {
        num: "10",
        tag: "HYDRASENSE · GESTÃO DA INFORMAÇÃO",
        title: "Painel de indicadores, recorrências e custos",
        desc: "Transforma ocorrências em decisões: compara motivos de substituição, organiza custos e apoia a manutenção.",
        accent: C.orange,
      },
      {
        num: "11",
        tag: "CAPACITAÇÃO DA EQUIPE & ENGENHARIA",
        title: "Tawper Academy & Catálogos customizados",
        desc: "Escola própria com treinamento teórico e prático para a equipe + catálogos personalizados para cada equipamento.",
        accent: C.blue,
      },
      {
        num: "12",
        tag: "IMPORTAÇÃO DIRETA · SP & ALAGOAS",
        title: "Suporte técnico presencial & Fornecimento direto",
        desc: "Orientação presencial nas unidades e no campo + importação e fornecimento direto sem intermediação.",
        accent: C.red,
      },
    ],
  );
}

/** SLIDE 07 — HYDRASENSE: O DNA DE CADA MANGUEIRA */
export function drawHydraSenseSlide(ctx: PortfolioSlidesContext) {
  const { doc, fonts, totalSlides, logoImg, hydraImg } = ctx;
  const { regular, bold } = fonts;

  const s7 = doc.addPage([W, H]);
  rectTop(s7, 0, 0, W, H, C.hydraDark);
  if (hydraImg) {
    drawCoverImage(s7, hydraImg, 470, 0, W - 470, H);
    rectTop(s7, 0, 0, 470, H, C.hydraDark); // a foto passa da borda esquerda
    s7.drawRectangle({ x: 470, y: 0, width: 120, height: H, color: C.hydraDark, opacity: 0.65 });
  }
  drawTopbarAndFooter(s7, fonts, {
    topic: "INTELIGÊNCIA & RASTREABILIDADE",
    footerLeft: "TAWPER · HYDRASENSE",
    slideNum: 7,
    totalSlides,
    dark: true,
    logoImg,
  });

  drawKicker(s7, fonts, 42, 92, "HYDRASENSE · GESTÃO POR CONJUNTO", C.white, C.orange);
  drawLines(s7, "O DNA de cada mangueira.", {
    x: 42,
    yTop: 118,
    font: bold,
    size: 38,
    maxWidth: 420,
    lineHeight: 42,
    color: C.white,
  });

  drawLines(
    s7,
    "Cada mangueira montada recebe identificação individual para registrar onde foi aplicada, quando foi trocada e qual o histórico real de durabilidade na máquina.",
    {
      x: 42,
      yTop: 222,
      font: regular,
      size: 14,
      maxWidth: 400,
      lineHeight: 20,
      color: C.lightMuted,
    },
  );

  const hSteps = ["01 Identificar", "02 Registrar", "03 Consultar", "04 Decidir"];
  for (let i = 0; i < hSteps.length; i++) {
    const sx = 42 + i * 102;
    rectTop(s7, sx, 460, 92, 2, C.orange);
    s7.drawText(hSteps[i], { x: sx, y: H - 482, font: bold, size: 11, color: C.white });
  }
}
