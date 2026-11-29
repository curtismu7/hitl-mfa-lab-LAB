import * as React from "react";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Variants beyond shadcn's default four: one per policy outcome, so a band reads the same everywhere it appears.
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider",
  {
    variants: {
      variant: {
        default: "bg-muted text-muted-foreground",
        permit: "bg-permit-bg text-permit-text",
        consent: "bg-consent-bg text-consent-text",
        mfa: "bg-mfa-bg text-mfa-text",
        deny: "bg-deny-bg text-deny-text",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

function Badge({ className, variant, ...props }) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
