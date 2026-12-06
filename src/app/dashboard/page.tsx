import type { Metadata } from "next";
import { Plus } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { ReportList, ReportListLoading, reportPageSize } from "@/components/reports/report-list";
import { requireCitizen } from "@/lib/auth/session";

export const metadata: Metadata = { title: "My dashboard | CivicLens" };
export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const citizen = await requireCitizen();
  const { signout, submitted, page: requestedPage } = await searchParams;
  const pageNumber = typeof requestedPage === "string" && /^[1-9]\d*$/.test(requestedPage) ? Number(requestedPage) : 1;
  const page = pageNumber * reportPageSize <= Number.MAX_SAFE_INTEGER ? pageNumber : 1;

  return (
    <>
      <SiteHeader variant="dashboard" />
      <main id="main" tabIndex={-1} className="mx-auto max-w-5xl px-5 py-12 sm:px-8 sm:py-16">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="min-w-0">
            <h1 className="font-serif text-5xl tracking-tight">My dashboard</h1>
            {citizen.email && <p className="mt-3 break-all text-sm text-muted-foreground">Signed in as {citizen.email}</p>}
          </div>
          <Link href="/dashboard/reports/new" className={buttonVariants()}>
            <Plus aria-hidden="true" size={17} /> Report an issue
          </Link>
        </div>
        {submitted === "1" && <p role="status" className="mt-5 rounded-lg bg-muted p-4 font-semibold text-primary">Your report was submitted.</p>}
        {signout === "failed" && <p role="alert" className="mt-5 text-sm text-red-800">We couldn’t sign you out. Please try again.</p>}
        <section id="my-reports" aria-labelledby="reports-title" className="mt-9 scroll-mt-4">
          <h2 id="reports-title" className="mb-4 font-serif text-3xl tracking-tight">My reports</h2>
          <Suspense key={page} fallback={<ReportListLoading />}>
            <ReportList citizen={citizen} page={page} />
          </Suspense>
        </section>
      </main>
    </>
  );
}
