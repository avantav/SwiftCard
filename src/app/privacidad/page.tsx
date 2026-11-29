import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal-document";
import { getPlatformDocuments } from "@/lib/legal/platform-documents";

export const metadata: Metadata = {
  title: "Aviso de privacidad · SwiftyCards",
  description: "Aviso de privacidad integral de la plataforma SwiftyCards.",
  alternates: { canonical: "/privacidad", types: { "text/markdown": "/privacidad.md" } },
};

export const dynamic = "force-dynamic";

export default async function PrivacyPage() {
  return <LegalDocument source={(await getPlatformDocuments()).privacy} current="/privacidad" />;
}
