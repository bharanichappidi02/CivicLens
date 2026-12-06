import { ArrowDown, ArrowRight, Droplets, Lightbulb, MapPin, Route, Trash2 } from "lucide-react";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { demoEntryUrl } from "@/lib/demo/config";

const categories = [
  { name: "Potholes", description: "Holes or damaged pavement on local roads.", icon: Route, color: "bg-[#edeadc] text-[#695324]" },
  { name: "Garbage accumulation", description: "Uncollected waste or overflowing public bins.", icon: Trash2, color: "bg-[#e7eee0] text-[#365541]" },
  { name: "Broken streetlights", description: "Public streetlights that are dark or damaged.", icon: Lightbulb, color: "bg-[#f4ecd4] text-[#715219]" },
  { name: "Water leakage", description: "Visible leaks from public pipes or fixtures.", icon: Droplets, color: "bg-[#e0eef1] text-[#245863]" },
];

export default function Home() {
  const demo = demoEntryUrl();
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        <section className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[1fr_0.9fr] lg:gap-16 lg:py-20">
          <div>
            <p className="mb-5 flex items-center gap-2 text-sm font-bold text-primary">
              <MapPin size={17} aria-hidden="true" /> Civic issue reporting
            </p>
            <h1 className="max-w-[12ch] font-serif text-[clamp(3.1rem,8vw,6rem)] leading-[0.99] tracking-[-0.065em]">
              Report problems on your street.
            </h1>
            <p className="mt-6 max-w-[43ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
              Spot a pothole, a broken streetlight, or a leak? CivicLens gives you a place to record the issue, share where it happened, and track your report.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link href="/register" className={buttonVariants()}>
                Create an account <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <a href="#how-it-works" className="inline-flex min-h-11 items-center gap-2 rounded text-sm font-semibold text-primary hover:underline">
                See how reporting works <ArrowDown size={16} aria-hidden="true" />
              </a>
              {demo && <a href={demo} referrerPolicy="no-referrer" className={buttonVariants({ variant: "outline" })}>Try Demo Mode</a>}
              {process.env.CIVICLENS_PUBLIC_WARDS === "true" && <Link href="/wards" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">
                View civic impact
              </Link>}
            </div>
          </div>
          <div aria-hidden="true" className="neighborhood relative aspect-[1.32] overflow-hidden rounded-[1.5rem] border border-[#cbd9cc]">
            <span className="neighborhood-road neighborhood-road-diagonal" />
            <span className="neighborhood-road neighborhood-road-cross" />
            <span className="absolute left-[22%] top-[21%] grid size-12 rotate-[-10deg] place-items-center rounded-xl border border-white/70 bg-card text-primary shadow-md sm:size-15"><Lightbulb size={25} /></span>
            <span className="absolute bottom-[20%] left-[30%] grid size-12 rotate-[-12deg] place-items-center rounded-xl border border-white/70 bg-card text-primary shadow-md sm:size-15"><Route size={25} /></span>
            <span className="absolute bottom-[18%] right-[15%] grid size-12 rotate-[9deg] place-items-center rounded-xl border border-white/70 bg-card text-primary shadow-md sm:size-15"><Droplets size={25} /></span>
            <span className="absolute right-[27%] top-[26%] grid size-16 rotate-[8deg] place-items-center rounded-2xl border-4 border-white bg-primary text-white shadow-lg sm:size-22"><MapPin className="size-8 sm:size-10" /></span>
          </div>
        </section>

        <section id="categories" aria-labelledby="categories-title" className="scroll-mt-5 border-y border-border bg-[#eef1e9]">
          <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
            <h2 id="categories-title" className="font-serif text-4xl tracking-tight sm:text-5xl">What you can report</h2>
            <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {categories.map(({ name, description, icon: Icon, color }) => (
                <Card key={name} className="p-5 sm:p-6">
                  <span className={`mb-5 inline-grid size-11 place-items-center rounded-lg ${color}`}>
                    <Icon aria-hidden="true" size={21} />
                  </span>
                  <h3 className="font-bold leading-tight">{name}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <section id="how-it-works" aria-labelledby="steps-title" className="mx-auto max-w-7xl scroll-mt-5 px-5 py-12 sm:px-8 sm:py-16">
          <div className="rounded-[1.5rem] bg-primary p-7 text-primary-foreground sm:p-10 lg:p-12">
            <h2 id="steps-title" className="font-serif text-4xl tracking-tight sm:text-5xl">How reporting works</h2>
            <ol className="mt-8 grid gap-7 md:grid-cols-3">
              {[
                ["Describe the issue", "Pick a category and explain what you found."],
                ["Add the location", "Enter an address or landmark. Attach a photo if you have one."],
                ["Check your report", "Find your submission and its current status in your dashboard."],
              ].map(([title, description], index) => (
                <li key={title} className="border-t border-white/35 pt-4">
                  <h3 className="font-bold"><span className="mr-2 text-[#b4d8ca]">{index + 1}.</span>{title}</h3>
                  <p className="mt-2 max-w-[30ch] text-sm leading-relaxed text-[#e0eeea]">{description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm sm:px-8">
          <span className="font-bold">CivicLens</span>
          <span className="text-muted-foreground">Reporting for everyday civic issues</span>
        </div>
      </footer>
    </>
  );
}
