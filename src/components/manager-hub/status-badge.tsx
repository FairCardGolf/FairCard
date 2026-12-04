import { cn } from "@/lib/utils";

const styles = {
  Live: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  Upcoming: "bg-sky-50 text-sky-700 ring-sky-200",
  "In Progress": "bg-amber-50 text-amber-700 ring-amber-200",
  Completed: "bg-slate-100 text-slate-600 ring-slate-200",
  Active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  Draft: "bg-amber-50 text-amber-800 ring-amber-200",
  Archived: "bg-slate-100 text-slate-500 ring-slate-200",
  Inactive: "bg-slate-100 text-slate-600 ring-slate-200",
  League: "bg-fairway-soft text-fairway-dark ring-fairway/20",
  Tournament: "bg-violet-50 text-violet-700 ring-violet-200",
  Scheduled: "bg-sky-50 text-sky-700 ring-sky-200",
  Postponed: "bg-amber-50 text-amber-700 ring-amber-200",
  Cancelled: "bg-rose-50 text-rose-700 ring-rose-200",
  "Pending Review": "bg-amber-50 text-amber-800 ring-amber-200",
  "Manager Approved": "bg-emerald-50 text-emerald-700 ring-emerald-200",
  "FairCard Calculated": "bg-sky-50 text-sky-700 ring-sky-200",
  "Official Handicap": "bg-slate-100 text-slate-700 ring-slate-300",
  "Not Required": "bg-slate-100 text-slate-600 ring-slate-200",
} as const;

export function StatusBadge({
  status,
}: {
  status: keyof typeof styles | string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
        styles[status as keyof typeof styles] ??
          "bg-slate-100 text-slate-600 ring-slate-200"
      )}
    >
      {status}
    </span>
  );
}
