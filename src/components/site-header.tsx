import { ScanLine } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { signOut } from "@/app/auth/actions";

export function SiteHeader({ variant = "landing" }: { variant?: "landing" | "account" | "dashboard" }) {
  return (
    <header className="border-b border-border bg-card">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-20 focus:rounded-lg focus:bg-card focus:p-3">
        Skip to content
      </a>
      <div className="mx-auto flex min-h-[76px] max-w-7xl items-center justify-between gap-3 px-5 sm:px-8">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2.5 rounded-lg text-xl font-bold tracking-tight">
          <span className="grid size-9 place-items-center rounded-lg bg-primary text-white">
            <ScanLine aria-hidden="true" size={20} />
          </span>
          CivicLens
        </Link>
        {variant === "landing" && (
          <nav aria-label="Main" className="flex items-center gap-5 sm:gap-8">
            <Link href="/#categories" className="hidden min-h-11 items-center rounded text-sm font-semibold hover:underline sm:inline-flex">What to report</Link>
            <Link href="/login" className={buttonVariants({ variant: "outline" })}>Sign in</Link>
          </nav>
        )}
        {variant === "dashboard" && (
          <form action={signOut}>
            <button className={buttonVariants({ variant: "outline", className: "cursor-pointer" })}>Sign out</button>
          </form>
        )}
      </div>
    </header>
  );
}
