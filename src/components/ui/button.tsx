import { cva } from "class-variance-authority";

export const buttonVariants = cva(
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold transition-colors",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-[#245663]",
        outline: "border border-border bg-card text-primary hover:bg-muted",
      },
    },
    defaultVariants: { variant: "default" },
  },
);
