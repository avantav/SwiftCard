"use server";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { requireInternalArea } from "@/lib/auth/server";
import { readInvoiceXml, validInvoicePdf } from "@/lib/billing/invoice-files";
import { emailConfig, sendEmail } from "@/lib/email/resend";
import { escapeHtml } from "@/lib/email/templates";
import { legalOperator } from "@/lib/legal/company";

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export async function sendTenantInvoice(tenantId: string, form: FormData) {
  const context = await requireInternalArea("SUPERADMIN", { writable: true });
  const path = `/superadmin/tenants/${encodeURIComponent(tenantId)}/invoice`;
  const fail = (reason: string): never => redirect(`${path}?error=${reason}`);
  const pdf = form.get("pdf");
  const xml = form.get("xml");
  const additional = String(form.get("additionalEmail") ?? "").trim().toLowerCase();
  if (!(pdf instanceof File) || !(xml instanceof File) || pdf.size > 5 * 1024 * 1024
    || !xml.size || xml.size > 1024 * 1024 || (additional && (!EMAIL.test(additional) || additional.length > 254))) return fail("files");
  const pdfBytes = Buffer.from(await pdf.arrayBuffer());
  if (!validInvoicePdf(pdfBytes)) return fail("files");
  const xmlBytes = Buffer.from(await xml.arrayBuffer());
  let invoice;
  try {
    invoice = readInvoiceXml(new TextDecoder("utf-8", { fatal: true }).decode(xmlBytes));
  } catch {
    return fail("xml");
  }
  const [{ data: tenant }, { data: admin }] = await Promise.all([
    context.supabase.from("tenants").select("name").eq("id", tenantId).maybeSingle(),
    context.supabase.from("staff_profiles").select("email").eq("tenant_id", tenantId)
      .eq("role", "ADMIN").in("status", ["ACTIVE", "PASSWORD_RESET_REQUIRED"]).maybeSingle(),
  ]);
  const primary = admin?.email?.trim().toLowerCase();
  if (!tenant || !primary || !EMAIL.test(primary)) return fail("admin");
  if (!emailConfig().configured) return fail("provider");

  const recipients = [...new Set([primary, additional].filter(Boolean))];
  const operator = legalOperator();
  const terms = new URL("/terminos", operator.website).href;
  const privacy = new URL("/privacidad", operator.website).href;
  const subject = `Factura SwiftyCards · ${invoice.uuid}`;
  const intro = `Adjuntamos el PDF y el XML de la factura de ${tenant.name} por ${invoice.total} ${invoice.currency}.`;
  const text = `${intro}\n\nTérminos y condiciones: ${terms}\nAviso de privacidad: ${privacy}`;
  const html = `<p>${escapeHtml(intro)}</p><p><a href="${escapeHtml(terms)}">Términos y condiciones</a> · <a href="${escapeHtml(privacy)}">Aviso de privacidad</a></p>`;
  const attachments = [
    { filename: `${invoice.uuid}.pdf`, content: pdfBytes.toString("base64") },
    { filename: `${invoice.uuid}.xml`, content: xmlBytes.toString("base64") },
  ];
  const fingerprint = createHash("sha256").update(JSON.stringify({ recipients, subject, text, html, attachments })).digest("hex");
  const { data: claims, error: claimError } = await context.supabase.schema("app").rpc("begin_tenant_invoice_email", {
    target_tenant_id: tenantId, target_invoice_uuid: invoice.uuid, target_fingerprint: fingerprint, invoice_details: invoice,
  });
  const claim = claims?.[0];
  if (claimError || !claim) return fail("provider");
  if (claim.result === "SENT") redirect(`${path}?already=1`);
  if (claim.result !== "CLAIMED") return fail(claim.result === "BUSY" ? "busy" : "review");

  const sent = await sendEmail({ to: recipients, fromName: operator.brand, subject, text, html, attachments, idempotencyKey: `tenant-invoice/${claim.delivery_id}` });
  const { data: finalized, error: finalizeError } = await context.supabase.schema("app").rpc("finish_tenant_invoice_email", {
    target_delivery_id: claim.delivery_id, target_claim_id: claim.claim_id, sent: sent.ok,
  });
  if (finalizeError || !finalized) return fail("unconfirmed");
  if (!sent.ok) return fail("send");
  redirect(`${path}?sent=1`);
}
