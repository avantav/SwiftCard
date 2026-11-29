import { SaxesParser } from "saxes";

const CFDI = "http://www.sat.gob.mx/cfd/4";
const STAMP = "http://www.sat.gob.mx/TimbreFiscalDigital";

export function readInvoiceXml(xml: string) {
  const parser = new SaxesParser({ xmlns: true });
  let depth = 0;
  let supplement = false;
  let invoice: { series: string; folio: string; total: string; currency: string } | undefined;
  let uuid = "";
  parser.on("doctype", () => { throw new Error("El XML no puede incluir DTD."); });
  parser.on("opentag", (tag) => {
    depth++;
    const attr = (name: string) => tag.attributes[name]?.value ?? "";
    if (depth === 1 && tag.uri === CFDI && tag.local === "Comprobante" && attr("Version") === "4.0") {
      invoice = { series: attr("Serie"), folio: attr("Folio"), total: attr("Total"), currency: attr("Moneda") };
    }
    if (depth === 2) supplement = tag.uri === CFDI && tag.local === "Complemento";
    if (depth === 3 && supplement && tag.uri === STAMP && tag.local === "TimbreFiscalDigital") {
      if (uuid || !attr("SelloSAT") || !attr("SelloCFD") || !attr("FechaTimbrado")) throw new Error("Timbre fiscal inválido.");
      uuid = attr("UUID").toLowerCase();
    }
  });
  parser.on("closetag", () => { depth--; });
  parser.write(xml).close();
  if (!invoice || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(uuid)
    || !/^\d{1,20}(?:\.\d{1,6})?$/.test(invoice.total) || !/^[A-Z]{3}$/.test(invoice.currency)
    || invoice.series.length > 25 || invoice.folio.length > 40) {
    throw new Error("Adjunta un XML CFDI 4.0 con timbre fiscal.");
  }
  return { uuid, ...invoice };
}

export function validInvoicePdf(pdf: Buffer) {
  return pdf.length <= 5 * 1024 * 1024 && pdf.subarray(0, 5).toString("ascii") === "%PDF-";
}
