import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

// shadcn/ui's class-name helper: join, then let the last Tailwind class win.
export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
