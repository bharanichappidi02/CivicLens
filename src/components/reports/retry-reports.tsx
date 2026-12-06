"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";

export function RetryReports() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button" disabled={pending}
      className={buttonVariants({ variant: "outline", className: "w-fit cursor-pointer disabled:cursor-wait" })}
      onClick={() => startTransition(() => router.refresh())}
    >
      {pending ? "Retrying…" : "Try again"}
    </button>
  );
}
