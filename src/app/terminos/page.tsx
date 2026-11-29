import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal-document";
import { getPlatformDocuments } from "@/lib/legal/platform-documents";

export const metadata: Metadata = {
  title: "Términos y condiciones · SwiftyCards",
  description: "Términos y condiciones del servicio de la plataforma de lealtad digital SwiftyCards.",
  alternates: { canonical: "/terminos", types: { "text/markdown": "/terminos.md" } },
};

export const dynamic = "force-dynamic";

export default async function TermsPage() {
  return <LegalDocument source={(await getPlatformDocuments()).terms} current="/terminos" />;
}
