import { rgb, type PDFDocument, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { pdfSafeText } from "./model";

export const W = 841.89; // 297mm (A4 Landscape sem bordas)
export const H = 595.28; // 210mm

export const C = {
  blue: rgb(41 / 255, 56 / 255, 127 / 255),     // --blue: #29387f
  red: rgb(227 / 255, 28 / 255, 63 / 255),      // --red: #e31c3f
  ink: rgb(20 / 255, 29 / 255, 53 / 255),       // --ink: #141d35
  hydraDark: rgb(23 / 255, 30 / 255, 37 / 255), // #171e25
  paper: rgb(245 / 255, 245 / 255, 242 / 255),  // --paper: #f5f5f2
  orange: rgb(246 / 255, 107 / 255, 22 / 255),  // --orange: #f66b16
  muted: rgb(98 / 255, 107 / 255, 125 / 255),   // --muted: #626b7d
  lightMuted: rgb(195 / 255, 204 / 255, 223 / 255),
  pinkAccent: rgb(255 / 255, 141 / 255, 163 / 255),
  line: rgb(220 / 255, 224 / 255, 232 / 255),   // --line: #dce0e8
  white: rgb(1, 1, 1),
};

export interface TextCtx {
  regular: PDFFont;
  bold: PDFFont;
}

export function wrapLines(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = pdfSafeText(text);
  if (!clean) return [];
  const words = clean.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(test, size) <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function drawLines(
  page: PDFPage,
  text: string,
  opts: {
    x: number;
    yTop: number;
    font: PDFFont;
    size: number;
    maxWidth: number;
    lineHeight?: number;
    color?: ReturnType<typeof rgb>;
    maxLines?: number;
  },
): number {
  const lh = opts.lineHeight ?? opts.size * 1.28;
  let lines = wrapLines(text, opts.font, opts.size, opts.maxWidth);
  if (opts.maxLines && lines.length > opts.maxLines) {
    lines = lines.slice(0, opts.maxLines);
    const last = lines[lines.length - 1] ?? "";
    lines[lines.length - 1] = last.length > 4 ? `${last.slice(0, last.length - 3)}...` : last;
  }
  for (let i = 0; i < lines.length; i++) {
    const yPdf = H - (opts.yTop + i * lh + opts.size);
    page.drawText(lines[i], {
      x: opts.x,
      y: yPdf,
      font: opts.font,
      size: opts.size,
      color: opts.color ?? C.ink,
    });
  }
  return opts.yTop + lines.length * lh;
}

export function rectTop(
  page: PDFPage,
  x: number,
  yTop: number,
  w: number,
  h: number,
  fill: ReturnType<typeof rgb>,
  border?: { color: ReturnType<typeof rgb>; width?: number },
) {
  page.drawRectangle({
    x,
    y: H - yTop - h,
    width: w,
    height: h,
    color: fill,
    borderColor: border?.color,
    borderWidth: border?.width,
  });
}

export function drawCoverImage(page: PDFPage, img: PDFImage, x: number, yTop: number, w: number, h: number) {
  const iw = img.width || 1;
  const ih = img.height || 1;
  const boxRatio = w / h;
  const imgRatio = iw / ih;
  const drawW = imgRatio > boxRatio ? h * imgRatio : w;
  const drawH = imgRatio > boxRatio ? h : w / imgRatio;
  const dx = x + (w - drawW) / 2;
  const dyTop = yTop + (h - drawH) / 2;
  page.drawImage(img, {
    x: dx,
    y: H - dyTop - drawH,
    width: drawW,
    height: drawH,
  });
}

export function drawTopbarAndFooter(
  page: PDFPage,
  fonts: TextCtx,
  opts: {
    topic: string;
    footerLeft: string;
    slideNum: number;
    totalSlides: number;
    dark?: boolean;
    logoImg?: PDFImage | null;
  },
) {
  const textColor = opts.dark ? C.white : C.ink;
  const mutedColor = opts.dark ? C.lightMuted : C.muted;

  if (opts.logoImg && opts.dark) {
    const ratio = opts.logoImg.width / Math.max(1, opts.logoImg.height);
    const lh = 22;
    page.drawImage(opts.logoImg, {
      x: 42,
      y: H - 26 - lh,
      width: lh * ratio,
      height: lh,
    });
  } else {
    page.drawText("Tawper", {
      x: 42,
      y: H - 44,
      font: fonts.bold,
      size: 20,
      color: opts.dark ? C.white : C.blue,
    });
    rectTop(page, 42, 48, 22, 3, C.red);
  }

  const topicClean = pdfSafeText(opts.topic.toUpperCase());
  page.drawText(topicClean, {
    x: W - 42 - fonts.bold.widthOfTextAtSize(topicClean, 8.5),
    y: H - 40,
    font: fonts.bold,
    size: 8.5,
    color: mutedColor,
  });

  const footLeft = pdfSafeText(opts.footerLeft.toUpperCase());
  const pageStr = `${String(opts.slideNum).padStart(2, "0")} / ${String(opts.totalSlides).padStart(2, "0")}`;
  page.drawText(footLeft, {
    x: 42,
    y: 18,
    font: fonts.regular,
    size: 7.5,
    color: mutedColor,
  });
  page.drawText(pageStr, {
    x: W - 42 - fonts.bold.widthOfTextAtSize(pageStr, 8),
    y: 18,
    font: fonts.bold,
    size: 8,
    color: textColor,
  });
}

export function drawKicker(
  page: PDFPage,
  fonts: TextCtx,
  x: number,
  yTop: number,
  text: string,
  color: ReturnType<typeof rgb>,
  barColor = C.red,
) {
  rectTop(page, x, yTop + 3, 18, 2.5, barColor);
  page.drawText(pdfSafeText(text.toUpperCase()), {
    x: x + 26,
    y: H - (yTop + 8),
    font: fonts.bold,
    size: 9,
    color,
  });
}

export async function tryEmbedImage(doc: PDFDocument, bytes?: Uint8Array | null): Promise<PDFImage | null> {
  if (!bytes || bytes.byteLength < 32) return null;
  try {
    return await doc.embedPng(bytes);
  } catch {
    try {
      return await doc.embedJpg(bytes);
    } catch {
      return null;
    }
  }
}
