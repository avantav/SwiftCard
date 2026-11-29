"use server";

import { redirect } from "next/navigation";
import { requireInternalArea } from "@/lib/auth/server";

export async function publishLegalRelease(form: FormData) {
  const context = await requireInternalArea("SUPERADMIN", { writable: true });
  const read = (name: string) => String(form.get(name) ?? "").trim();
  const version = read("version");
  const name = read("operator");
  const address = read("address");
  const email = read("email");
  function document(field: string) {
    const body = read(field).replace(/\r\n/g, "\n");
    const heading = /^# [^\n]+/.exec(body)?.[0];
    if (!heading) return "";
    const content = body.slice(heading.length).replace(/^\s*Versión [^\n]+\n/u, "").trim();
    return content ? `${heading}\n\nVersión ${version}\n\n${content}` : "";
  }
  const terms = document("terms");
  const privacy = document("privacy");
  if (!/^\d{1,5}\.\d{1,5}(?:\.\d{1,5})?$/.test(version) || !name || name.length > 200
    || !address || address.length > 400 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || email.length > 254 || !terms || !privacy || terms.length > 60000 || privacy.length > 60000) {
    redirect("/superadmin/legal?error=invalid");
  }
  const { error } = await context.supabase.schema("app").rpc("publish_platform_legal_release", {
    release_version: version, operator_name: name, operator_address: address, contact_email: email,
    terms_body: terms, privacy_body: privacy,
  });
  redirect(error ? "/superadmin/legal?error=publish" : "/superadmin/legal?saved=1");
}
