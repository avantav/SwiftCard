import Link from "next/link";
import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/submit-button";
import { requireInternalArea } from "@/lib/auth/server";
import { sendTenantInvoice } from "./actions";

const errors: Record<string, string> = {
  files: "Adjunta el PDF de hasta 5 MB y el XML de hasta 1 MB. Revisa el correo adicional.",
  xml: "El XML debe ser un CFDI 4.0 con timbre fiscal.",
  admin: "El negocio necesita un administrador general con correo válido.",
  provider: "El envío no está disponible. Revisa la configuración de correo.",
  busy: "Esta factura ya se está enviando.",
  review: "Este envío requiere revisión porque cambiaron sus datos o venció el plazo de reintento.",
  unconfirmed: "No se pudo confirmar el resultado. Reintenta con los mismos archivos y destinatarios.",
  send: "El proveedor no confirmó el envío. Reintenta con los mismos archivos y destinatarios.",
};

export default async function InvoicePage({ params, searchParams }: {
  params: Promise<{ tenantId: string }>;
  searchParams: Promise<{ error?: string; sent?: string; already?: string }>;
}) {
  const context = await requireInternalArea("SUPERADMIN");
  const [{ tenantId }, query] = await Promise.all([params, searchParams]);
  const [{ data: tenant }, { data: admin }] = await Promise.all([
    context.supabase.from("tenants").select("name").eq("id", tenantId).maybeSingle(),
    context.supabase.from("staff_profiles").select("email").eq("tenant_id", tenantId)
      .eq("role", "ADMIN").in("status", ["ACTIVE", "PASSWORD_RESET_REQUIRED"]).maybeSingle(),
  ]);
  if (!tenant) notFound();

  return <main className="enterprise-page">
    <header className="enterprise-page-header"><div><p className="enterprise-breadcrumb">{tenant.name}</p><h1>Enviar factura</h1></div><Link href="/superadmin">Volver a tenants</Link></header>
    <section className="enterprise-content-card">
      {query.error ? <p role="alert" className="enterprise-alert is-error">{errors[query.error] ?? errors.send}</p> : null}
      {query.sent || query.already ? <p role="status" className="enterprise-alert is-success">{query.sent ? "Factura enviada." : "Esta factura ya se envió."}</p> : null}
      {admin?.email ? <form className="auth-form" action={sendTenantInvoice.bind(null, tenantId)}>
        <p>Se enviará a <strong>{admin.email}</strong>.</p>
        <label className="field"><span>Correo adicional (opcional)</span><input type="email" name="additionalEmail" maxLength={254} /></label>
        <label className="field"><span>PDF de la factura (hasta 5 MB)</span><input type="file" name="pdf" accept=".pdf,application/pdf" required /></label>
        <label className="field"><span>XML del CFDI timbrado (hasta 1 MB)</span><input type="file" name="xml" accept=".xml,text/xml,application/xml" required /></label>
        <SubmitButton confirmMessage="¿Enviar estos archivos al administrador del negocio y al correo adicional indicado?">Enviar factura</SubmitButton>
      </form> : <p>Agrega un administrador general al negocio para enviar su factura.</p>}
    </section>
  </main>;
}
