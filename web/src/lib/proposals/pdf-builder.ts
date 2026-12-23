import { PDFDocument, StandardFonts } from "pdf-lib";
import { EXECUTIVE_PAGES, openBudgetPdf } from "../budget-pdf";
import { addDaysIso, fmtIsoDate, pdfSafeText, type ProposalDocumentInput, type ProposalPdfAssets } from "./model";
import { tryEmbedImage, type TextCtx } from "./pdf-primitives";
import { drawCommercialSlide, drawContactSlide } from "./slides-commercial";
import { drawCoverSlide, drawDiagnosisSlide, drawImpactSlide, drawQualitySlide } from "./slides-intro";
import { drawHydraSenseSlide, drawPortfolioSlides } from "./slides-portfolio";

/**
 * Monta o PDF executivo da proposta Tawper (9 slides A4 paisagem) + anexo integral do orçamento ERP.
 */
export async function buildProposalPdfBytes(
  input: ProposalDocumentInput,
  assets?: ProposalPdfAssets,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(pdfSafeText(`Proposta Comercial Tawper - ${input.cliente.nomeFantasia}`));
  doc.setAuthor(pdfSafeText(input.vendedor.nome || "Tawper Mangueiras e Conexoes"));
  doc.setSubject(pdfSafeText(input.termos.codigo));

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fonts: TextCtx = { regular, bold };

  const logoImg = await tryEmbedImage(doc, assets?.logoPngBytes);
  const capaImg = await tryEmbedImage(doc, assets?.capaHeroBytes ?? assets?.workshopPhotoBytes);
  const relImg = await tryEmbedImage(doc, assets?.reliabilityBytes);
  const hydraImg = await tryEmbedImage(doc, assets?.hydrasenseBytes ?? assets?.academyBytes);

  const erpDoc = assets?.erpPdfBytes ? await openBudgetPdf(assets.erpPdfBytes) : null;
  const totalSlides = EXECUTIVE_PAGES;
  const erpPageCount = erpDoc?.getPageCount() ?? 0;
  if (input.orcamento.paginasAnexo && input.orcamento.paginasAnexo !== erpPageCount) {
    throw new Error("O anexo mudou. Confira as páginas do orçamento antes de gerar o PDF.");
  }

  const nomeCliente = input.cliente.nomeFantasia || input.cliente.razaoSocial || "Cliente Parceiro";
  const emissaoFmt = fmtIsoDate(input.termos.dataEmissao);
  const validadeFmt = addDaysIso(input.termos.dataEmissao, input.termos.validadeDias);

  const introCtx = { doc, fonts, input, nomeCliente, emissaoFmt, totalSlides, logoImg, capaImg, relImg };
  drawCoverSlide(introCtx);
  drawDiagnosisSlide(introCtx);
  drawQualitySlide(introCtx);
  drawImpactSlide(introCtx);

  const portfolioCtx = { doc, fonts, totalSlides, logoImg, hydraImg };
  drawPortfolioSlides(portfolioCtx);
  drawHydraSenseSlide(portfolioCtx);

  const commercialCtx = { doc, fonts, input, nomeCliente, emissaoFmt, validadeFmt, erpPageCount, totalSlides };
  drawCommercialSlide(commercialCtx);
  drawContactSlide(commercialCtx);

  if (erpDoc && erpPageCount > 0) {
    const copied = await doc.copyPages(erpDoc, erpDoc.getPageIndices());
    for (const p of copied) {
      doc.addPage(p);
    }
  }

  if (doc.getPageCount() !== EXECUTIVE_PAGES + erpPageCount) {
    throw new Error("PDF incompleto. Confira o anexo e tente novamente.");
  }
  return doc.save();
}
