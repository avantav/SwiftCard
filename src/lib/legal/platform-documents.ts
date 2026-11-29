import "server-only";

import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { getPublicSupabaseConfig } from "@/lib/supabase/config";
import { privacyMarkdown } from "@/content/legal/privacy";
import { termsMarkdown } from "@/content/legal/terms";
import { LEGAL_VERSION, legalOperator } from "./company";

export const getPlatformDocuments = cache(async () => {
  const operator = legalOperator();
  const fallback = { version: LEGAL_VERSION, terms: termsMarkdown(operator), privacy: privacyMarkdown(operator) };
  const config = getPublicSupabaseConfig();
  if (!config) return fallback;
  const supabase = createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
  const { data, error } = await supabase.schema("app").rpc("current_platform_legal_documents");
  if (error && error.code !== "PGRST202") throw new Error("No se pudieron consultar los documentos legales vigentes.");
  const terms = data?.find((row: { kind: string }) => row.kind === "terms");
  const privacy = data?.find((row: { kind: string }) => row.kind === "privacy");
  if (!terms && !privacy) return fallback;
  if (!terms || !privacy || terms.version !== privacy.version) throw new Error("La publicación legal está incompleta.");
  return { version: terms.version as string, terms: terms.body as string, privacy: privacy.body as string };
});
