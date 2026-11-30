import { EventForm } from "@/components/admin/event-form/EventForm";
import { PageHeader } from "@/components/admin/PageHeader";
import { config } from "@/lib/config";
import { getT } from "@/lib/i18n/server";
import { requireAdminPage } from "@/lib/auth/guard";

export default async function NewEventPage() {
  await requireAdminPage({ owner: true });
  const t = await getT();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("admin.newEvent")} />
      <EventForm defaultCaptureMode={config.defaultCaptureMode} />
    </div>
  );
}
