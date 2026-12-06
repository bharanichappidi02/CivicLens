"use client";

import { useActionState, useState } from "react";
import { ArrowRight } from "lucide-react";
import { authenticate } from "@/app/auth/actions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const inputStyle = "min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-base aria-invalid:border-red-700";

export function CredentialsForm({ mode }: { mode: "login" | "register" }) {
  const registering = mode === "register";
  const [state, submit, pending] = useActionState(authenticate.bind(null, mode), {});
  const [email, setEmail] = useState("");
  const passwordDescription = [
    registering && "password-hint",
    state.fields?.password && "password-error",
  ].filter(Boolean).join(" ");

  return (
    <form action={submit} className="mt-7 grid gap-5">
      <div className="grid gap-2">
        <label htmlFor="email" className="text-sm font-semibold">Email address</label>
        <input
          id="email" name="email" type="email" autoComplete="email" required maxLength={254}
          value={email} onChange={(event) => setEmail(event.target.value)} className={inputStyle}
          aria-invalid={Boolean(state.fields?.email)} aria-describedby={state.fields?.email ? "email-error" : undefined}
        />
        {state.fields?.email && <p id="email-error" role="alert" className="text-sm text-red-800">{state.fields.email}</p>}
      </div>
      <div className="grid gap-2">
        <label htmlFor="password" className="text-sm font-semibold">Password</label>
        <input
          id="password" name="password" type="password" autoComplete={registering ? "new-password" : "current-password"}
          required minLength={registering ? 8 : undefined} className={inputStyle}
          aria-invalid={Boolean(state.fields?.password)} aria-describedby={passwordDescription || undefined}
        />
        {registering && <p id="password-hint" className="text-sm text-muted-foreground">Use at least 8 characters.</p>}
        {state.fields?.password && <p id="password-error" role="alert" className="text-sm text-red-800">{state.fields.password}</p>}
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{state.error}</p>}
      {state.notice && <p role="status" className="rounded-lg bg-muted p-3 text-sm text-primary">{state.notice}</p>}
      <button type="submit" disabled={pending} className={cn(buttonVariants(), "cursor-pointer disabled:cursor-wait disabled:opacity-70")}>
        {pending ? (registering ? "Creating account…" : "Signing in…") : (registering ? "Create account" : "Sign in")}
        <ArrowRight size={16} aria-hidden="true" />
      </button>
    </form>
  );
}
