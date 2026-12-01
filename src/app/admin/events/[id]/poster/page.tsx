/* eslint-disable @next/next/no-img-element -- the QR codes are served behind admin auth */
import { PrintButton } from "@/components/admin/PrintButton";
import { requireEventAdminPage } from "@/lib/auth/guard";
import { eventQrStyle } from "@/lib/events";
import { getT } from "@/lib/i18n/server";
import { readWallStyle, wifiQrActive } from "@/lib/wall";

export const dynamic = "force-dynamic";

/**
 * A4 poster: the event's name between two lines in the QR codes' accent colour,
 * then the Wi-Fi join code (when the wall has one set up) and the guest code.
 * Printed from the browser; the screen chrome is hidden in print.
 */
export default async function PosterPage({ params }: { params: Promise<{ id: string }> }) {
  const { event } = await requireEventAdminPage((await params).id);
  const t = await getT();
  const accent = eventQrStyle(event).eyeColor;
  const wall = readWallStyle(event.wallStyle);
  const wifi = wifiQrActive(wall);
  const qr = `/api/admin/events/${event.id}/qr?format=svg`;
  // Both codes whole on the page, with white space around each.
  const size = wifi ? "w-[44%]" : "w-[58%]";

  return (
    <div className="min-h-dvh bg-white text-[#1c1917]">
      {/* One A4 sheet, edge to edge: the poster has its own margins. */}
      <style>{"@page { size: A4; margin: 0 }"}</style>
      <div className="flex justify-center p-4 print:hidden">
        <PrintButton />
      </div>
      <article className="mx-auto flex aspect-[210/297] w-full max-w-[210mm] flex-col items-center justify-evenly bg-white px-[6%] py-[3%] text-center shadow-sm print:h-[297mm] print:w-[210mm] print:max-w-none print:shadow-none">
        <h1
          className="w-full border-y-[8px] px-[3%] py-[2.5%] text-[clamp(1.75rem,5.2vw,2.6rem)] leading-[1.2] font-extrabold text-balance"
          style={{ borderColor: accent }}
        >
          {event.name}
        </h1>
        {wifi && (
          <section className="flex w-full flex-col items-center">
            <h2 className="mb-[2%] text-[clamp(1.4rem,4.4vw,2.2rem)] font-bold text-balance">{t("admin.poster.wifi", { name: wall.wifiSsid })}</h2>
            <img src={`${qr}&kind=wifi`} alt="" className={size} />
          </section>
        )}
        <section className="flex w-full flex-col items-center">
          <h2 className="mb-[2%] text-[clamp(1.4rem,4.4vw,2.2rem)] font-bold text-balance">{t("admin.poster.scan")}</h2>
          <img src={qr} alt="" className={size} />
        </section>
      </article>
    </div>
  );
}
