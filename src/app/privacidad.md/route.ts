import { textResponse } from "@/lib/marketing/agent-content";
import { getPlatformDocuments } from "@/lib/legal/platform-documents";

export const dynamic = "force-dynamic";

export async function GET() {
  return textResponse((await getPlatformDocuments()).privacy, "text/markdown");
}
