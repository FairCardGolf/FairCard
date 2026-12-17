import { cn } from "@/lib/utils";

const styles = {
  Live:
    "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800/50",
  Upcoming:
    "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:ring-sky-800/50",
  "In Progress":
    "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-800/50",
  Completed: "bg-muted text-muted-foreground ring-border",
  Active:
    "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800/50",
  Draft:
    "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-800/50",
  Archived: "bg-muted text-muted-foreground ring-border",
  Inactive: "bg-muted text-muted-foreground ring-border",
  League:
    "bg-fairway-soft text-fairway-dark ring-fairway/20 dark:ring-fairway/40",
  Tournament:
    "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:ring-violet-800/50",
  Scheduled:
    "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:ring-sky-800/50",
  Postponed:
    "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-800/50",
  Cancelled:
    "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:ring-rose-800/50",
  "Pending Review":
    "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-800/50",
  "Manager Approved":
    "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800/50",
  "FairCard Calculated":
    "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:ring-sky-800/50",
  "Official Handicap": "bg-muted text-muted-foreground ring-border",
  "Not Required": "bg-muted text-muted-foreground ring-border",
} as const;

const fallbackStyle = "bg-muted text-muted-foreground ring-border";

export function StatusBadge({
  status,
}: {
  status: keyof typeof styles | string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
        styles[status as keyof typeof styles] ?? fallbackStyle
      )}
    >
      {status}
    </span>
  );
}