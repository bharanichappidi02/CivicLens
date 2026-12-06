import Link from "next/link";
import { ChevronLeft, ChevronRight, ClipboardList, MapPin } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { requireCitizen } from "@/lib/auth/session";
import { reportCategories, reportImageBucket, reportStatusLabels } from "@/lib/reports/fields";
import { severityLabels } from "@/lib/reports/intelligence";
import type { ReportStatus } from "@/lib/supabase/database.types";
import { ReportPhoto } from "./report-photo";
import { RetryReports } from "./retry-reports";

export const reportPageSize = 12;
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

const statuses = {
  submitted: "bg-[#e7eeeb] text-[#24483d]",
  in_review: "bg-[#f4edd7] text-[#654b17]",
  in_progress: "bg-[#e1eef2] text-[#214f60]",
  resolved: "bg-[#e3efde] text-[#2b5338]",
} satisfies Record<ReportStatus, string>;

function pageHref(page: number) {
  return page === 1 ? "/dashboard#my-reports" : `/dashboard?page=${page}#my-reports`;
}

export function ReportListLoading() {
  return (
    <Card className="p-6 sm:p-8">
      <p role="status" className="font-semibold text-primary">Loading your reports…</p>
      <div aria-hidden="true" className="mt-4 grid gap-3 motion-safe:animate-pulse">
        <div className="h-3 w-2/5 rounded bg-muted" />
        <div className="h-3 w-3/5 rounded bg-muted" />
      </div>
    </Card>
  );
}

export async function ReportList({
  citizen: { supabase, userId },
  page,
}: {
  citizen: Awaited<ReturnType<typeof requireCitizen>>;
  page: number;
}) {
  const start = (page - 1) * reportPageSize;
  const { data, error } = await supabase
    .from("reports")
    .select("id, category, description, location_text, image_path, status, created_at, severity")
    .eq("reporter_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(start, start + reportPageSize);

  if (error) {
    console.error("Report list query failed", error.code);
    return (
      <Card className="grid gap-3 p-6 sm:p-8">
        <p role="alert" className="font-semibold text-red-800">We couldn’t load your reports. Please try again.</p>
        <RetryReports />
      </Card>
    );
  }

  if (!data?.length) {
    return (
      <Card className="p-6 sm:p-8">
        <ClipboardList aria-hidden="true" className="mb-4 text-primary" size={27} />
        <h3 className="text-lg font-bold">{page === 1 ? "No reports yet" : "No reports on this page"}</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {page === 1 ? "After you report an issue, you can check its status here." : "Go back to your most recent reports."}
        </p>
        {page > 1 && <Link href={pageHref(1)} className={buttonVariants({ variant: "outline", className: "mt-4" })}>Back to first page</Link>}
      </Card>
    );
  }

  const reports = data.slice(0, reportPageSize);
  const photoPaths = reports.flatMap((report) => report.image_path ? [report.image_path] : []);
  const photos = new Map<string, string>();
  if (photoPaths.length) {
    const { data: signed, error: photoError } = await supabase.storage
      .from(reportImageBucket)
      .createSignedUrls(photoPaths, 600);

    if (photoError) console.error("Report photo signing failed", photoError.name);
    for (const photo of signed ?? []) {
      if (photo.path && photo.signedUrl && !photo.error) photos.set(photo.path, photo.signedUrl);
    }
  }

  return (
    <>
      <ul className="grid gap-4 md:grid-cols-2">
        {reports.map((report) => (
            <li key={report.id} className="min-w-0">
              <Card className="grid h-full content-start gap-4 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <h3 className="text-lg font-bold">{reportCategories[report.category]}</h3>
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${statuses[report.status]}`}>{reportStatusLabels[report.status]}</span>
                </div>
                <div className="grid gap-1 text-sm text-muted-foreground">
                  <p className="flex min-w-0 items-start gap-2">
                    <MapPin size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                    <span className="wrap-anywhere">{report.location_text}</span>
                  </p>
                  <p>Submitted <time dateTime={report.created_at}>{dateFormat.format(new Date(report.created_at))}</time></p>
                  {report.severity && <p>Reported severity <span className="font-semibold">{severityLabels[report.severity]}</span></p>}
                </div>
                <p className="whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed">{report.description}</p>
                {report.image_path && <ReportPhoto src={photos.get(report.image_path)} />}
              </Card>
            </li>
        ))}
      </ul>
      {(page > 1 || data.length > reportPageSize) && (
        <nav aria-label="Report pages" className="mt-6 flex flex-wrap items-center gap-3">
          {page > 1 && (
            <Link href={pageHref(page - 1)} className={buttonVariants({ variant: "outline" })}>
              <ChevronLeft size={17} aria-hidden="true" /> Previous
            </Link>
          )}
          <span className="px-1 text-sm text-muted-foreground">Page {page}</span>
          {data.length > reportPageSize && (
            <Link href={pageHref(page + 1)} className={buttonVariants({ variant: "outline" })}>
              Next <ChevronRight size={17} aria-hidden="true" />
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
