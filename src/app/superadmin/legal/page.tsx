import Link from "next/link";
import { SubmitButton } from "@/components/submit-button";
import { requireInternalArea } from "@/lib/auth/server";
import { legalOperator } from "@/lib/legal/company";
import { getPlatformDocuments } from "@/lib/legal/platform-documents";
import { publishLegalRelease } from "./actions";

export default async function PlatformLegalPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const context = await requireInternalArea("SUPERADMIN");
  const [current, query] = await Promise.all([getPlatformDocuments(), searchParams]);
  const { data: acceptances, error } = await context.supabase.schema("app").rpc("list_platform_legal_acceptances", { target_version: current.version });
  const operator = legalOperator();

  return <main className="enterprise-page">
    <header className="enterprise-page-header"><div><h1>Documentos legales</h1><p>Versión vigente {current.version}</p></div><Link href="/superadmin">Volver a tenants</Link></header>
    <section className="enterprise-content-card">
      <h2>Publicar versión</h2>
      {query.error ? <p role="alert" className="enterprise-alert is-error">No se publicó. Revisa los campos y usa una versión superior a la vigente.</p> : null}
      {query.saved ? <p role="status" className="enterprise-alert is-success">Versión publicada.</p> : null}
      <form action={publishLegalRelease} className="auth-form">
        <label className="field"><span>Versión nueva</span><input name="version" required placeholder="1.3" pattern="[0-9]{1,5}\.[0-9]{1,5}(\.[0-9]{1,5})?" /></label>
        <label className="field"><span>Operador</span><input name="operator" defaultValue={operator.operatorName} maxLength={200} required /></label>
        <label className="field"><span>Domicilio</span><input name="address" defaultValue={operator.address} maxLength={400} required /></label>
        <label className="field"><span>Correo de contacto</span><input name="email" type="email" defaultValue={operator.privacyEmail ?? ""} maxLength={254} required /></label>
        <label className="field"><span>Términos y condiciones en Markdown</span><textarea name="terms" defaultValue={current.terms} rows={12} maxLength={60000} required /></label>
        <label className="field"><span>Aviso de privacidad en Markdown</span><textarea name="privacy" defaultValue={current.privacy} rows={12} maxLength={60000} required /></label>
        <SubmitButton confirmMessage="¿Publicar ambos documentos? El personal deberá aceptar la nueva versión.">Publicar documentos</SubmitButton>
      </form>
    </section>
    <section className="enterprise-data-panel">
      <h2>Aceptaciones de la versión {current.version}</h2>
      {error ? <p role="alert">No se pudieron cargar las aceptaciones.</p> : !acceptances?.length ? <p>Sin aceptaciones registradas.</p> :
        <div className="enterprise-table-wrap"><table className="enterprise-table">
          <thead><tr><th scope="col">Negocio</th><th scope="col">Cuenta</th><th scope="col">Operador PIN</th><th scope="col">Fecha</th></tr></thead>
          <tbody>{acceptances.map((row: { id: string; tenant_name: string; account_name: string; pin_name: string | null; accepted_at: string }) =>
            <tr key={row.id}><td>{row.tenant_name}</td><td>{row.account_name}</td><td>{row.pin_name ?? "—"}</td><td>{new Date(row.accepted_at).toLocaleString("es-MX", { timeZone: "America/Hermosillo" })}</td></tr>)}</tbody>
        </table></div>}
    </section>
  </main>;
}
