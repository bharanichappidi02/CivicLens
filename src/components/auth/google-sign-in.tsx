"use client";

import { useFormStatus } from "react-dom";
import { signInWithGoogle } from "@/app/auth/actions";
import { buttonVariants } from "@/components/ui/button";

function GoogleButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit" disabled={pending}
      className={buttonVariants({ variant: "outline", className: "w-full cursor-pointer disabled:cursor-wait" })}
    >
      {pending ? "Connecting to Google…" : "Continue with Google"}
    </button>
  );
}

export function GoogleSignIn() {
  return (
    <form action={signInWithGoogle} className="mt-6">
      <GoogleButton />
    </form>
  );
}
