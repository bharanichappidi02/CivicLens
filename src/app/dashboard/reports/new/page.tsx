import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ReportForm } from "@/components/reports/report-form";
import { SiteHeader } from "@/components/site-header";
import { Card } from "@/components/ui/card";
import { requireCitizen } from "@/lib/auth/session";
import { getPhotoAnalysisProvider } from "@/lib/reports/vision-config";

export const metadata: Metadata = { title: "Report an issue | CivicLens" };
export const dynamic = "force-dynamic";

export default async function NewReportPage() {
  await requireCitizen();

  return (
    <>
      <SiteHeader variant="dashboard" />
      <main id="main" tabIndex={-1} className="mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-14">
        <Link href="/dashboard" className="inline-flex min-h-11 items-center gap-2 rounded text-sm font-semibold text-primary hover:underline">
          <ArrowLeft aria-hidden="true" size={16} /> My dashboard
        </Link>
        <h1 className="mt-4 font-serif text-5xl tracking-tight">Report an issue</h1>
        <p className="mt-3 text-muted-foreground">Tell us what you found and where it’s located.</p>
        <Card className="mt-7 p-5 sm:p-8">
          <ReportForm submissionKey={crypto.randomUUID()} photoAnalysisProvider={getPhotoAnalysisProvider()} />
        </Card>
      </main>
    </>
  );
}
