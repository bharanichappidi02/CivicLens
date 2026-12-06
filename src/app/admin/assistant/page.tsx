import { requireAdmin } from "@/lib/admin/access";
import { getDates } from "@/lib/admin/data";
import { AssistantForm } from "@/components/admin/assistant-form";
import { Heading } from "@/components/admin/workspace";

export default async function AssistantPage() {
  await requireAdmin();
  return <>
    <Heading title="Civic assistant">Ask about supported report trends. Answers use live figures for the selected UTC submission dates.</Heading>
    <AssistantForm dates={getDates({})} />
  </>;
}
