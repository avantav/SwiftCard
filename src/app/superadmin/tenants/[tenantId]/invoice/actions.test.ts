import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireInternalArea, rpc, sendEmail } = vi.hoisted(() => ({
  requireInternalArea: vi.fn(),
  rpc: vi.fn(),
  sendEmail: vi.fn(),
}));
vi.mock("@/lib/auth/server", () => ({ requireInternalArea }));
vi.mock("@/lib/email/resend", () => ({ emailConfig: () => ({ configured: true }), sendEmail }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(path); } }));

import { sendTenantInvoice } from "./actions";

const uuid = "d987f2b1-9300-4e81-acda-0951ff46449d";
const tenant = "30adc38c-2d36-4294-84e4-9884b5ee2a3d";
const path = `/superadmin/tenants/${tenant}/invoice`;

function files(xml = `<c:Comprobante xmlns:c="http://www.sat.gob.mx/cfd/4" xmlns:t="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Total="100" Moneda="MXN"><c:Complemento><t:TimbreFiscalDigital UUID="${uuid}" SelloSAT="sat" SelloCFD="cfd" FechaTimbrado="2026-11-28T12:00:00"/></c:Complemento></c:Comprobante>`) {
  const data = new FormData();
  data.set("pdf", new File(["%PDF-1.7"], "invoice.pdf"));
  data.set("xml", new File([xml], "invoice.xml"));
  data.set("additionalEmail", "ADMIN@example.org");
  return data;
}

describe("Superadmin invoice action", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    const from = (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        in: () => query,
        maybeSingle: async () => ({ data: table === "tenants" ? { name: "<Paramo>" } : { email: "admin@example.org" } }),
      };
      return query;
    };
    requireInternalArea.mockResolvedValue({ supabase: { from, schema: () => ({ rpc }) } });
    rpc.mockResolvedValueOnce({ data: [{ result: "CLAIMED", delivery_id: "delivery", claim_id: "attempt" }] })
      .mockResolvedValueOnce({ data: true });
    sendEmail.mockResolvedValue({ ok: true });
  });

  it("deduplicates recipients, sends both files and records the attempt", async () => {
    await expect(sendTenantInvoice(tenant, files())).rejects.toThrow(`${path}?sent=1`);
    expect(requireInternalArea).toHaveBeenCalledWith("SUPERADMIN", { writable: true });
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: ["admin@example.org"], idempotencyKey: "tenant-invoice/delivery",
      html: expect.stringContaining("&lt;Paramo&gt;"),
      attachments: [
        expect.objectContaining({ filename: `${uuid}.pdf` }),
        expect.objectContaining({ filename: `${uuid}.xml` }),
      ],
    }));
    expect(rpc).toHaveBeenLastCalledWith("finish_tenant_invoice_email", {
      target_delivery_id: "delivery", target_claim_id: "attempt", sent: true,
    });
  });

  it("rejects an invalid XML before claiming a delivery or sending email", async () => {
    await expect(sendTenantInvoice(tenant, files("<bad/>"))).rejects.toThrow(`${path}?error=xml`);
    expect(rpc).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("does not call Resend again for an already sent invoice", async () => {
    rpc.mockReset().mockResolvedValueOnce({ data: [{ result: "SENT" }] });
    await expect(sendTenantInvoice(tenant, files())).rejects.toThrow(`${path}?already=1`);
    expect(sendEmail).not.toHaveBeenCalled();
  });
});
