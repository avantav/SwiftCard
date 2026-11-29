import { describe, expect, it } from "vitest";
import { readInvoiceXml, validInvoicePdf } from "./invoice-files";

const uuid = "d987f2b1-9300-4e81-acda-0951ff46449d";
const stamp = `<tfd:TimbreFiscalDigital UUID="${uuid}" SelloSAT="test" SelloCFD="test" FechaTimbrado="2026-11-28T12:00:00"/>`;
function cfdi(content = `<cfdi:Complemento>${stamp}</cfdi:Complemento>`) {
  return `<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Total="150.50" Moneda="MXN" Serie="A" Folio="12">${content}</cfdi:Comprobante>`;
}

describe("issuer invoice files", () => {
  it("extracts fiscal metadata from the namespaced complement", () => {
    expect(readInvoiceXml(cfdi())).toEqual({ uuid, series: "A", folio: "12", total: "150.50", currency: "MXN" });
  });

  it("rejects missing, misplaced, duplicate, malformed and DTD-backed stamps", () => {
    for (const xml of [cfdi(""), cfdi(stamp), cfdi(`<cfdi:Complemento>${stamp.repeat(2)}</cfdi:Complemento>`),
      cfdi().replace("150.50", "not a total"), cfdi().slice(0, -2), `<!DOCTYPE cfdi:Comprobante>${cfdi()}`]) {
      expect(() => readInvoiceXml(xml)).toThrow();
    }
  });

  it("checks the PDF signature and size", () => {
    expect(validInvoicePdf(Buffer.from("%PDF-1.7"))).toBe(true);
    expect(validInvoicePdf(Buffer.from("x%PDF-1.7"))).toBe(false);
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 1);
    oversized.write("%PDF-");
    expect(validInvoicePdf(oversized)).toBe(false);
  });
});
