import {
  Calendar,
  Flag,
  Trophy,
  Users,
} from "lucide-react";
import { StatusBadge } from "@/components/manager-hub/status-badge";

export const instant = false;

export default function DashboardFixturePage() {
  const cards = [
    { label: "Active leagues", value: "3", icon: Flag },
    { label: "Clubhouse golfers", value: "42", icon: Users },
    { label: "Active tournaments", value: "2", icon: Trophy },
    { label: "Rounds played", value: "186", icon: Calendar },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Good afternoon, Preview Manager
        </h1>
        <p className="mt-1 text-muted-foreground">
          FCG Test · fixture dashboard for dark-mode screenshot QA
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="rounded-2xl border border-border bg-card p-5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">{label}</p>
              <Icon className="h-4 w-4 text-fairway" />
            </div>
            <p className="mt-3 text-3xl font-bold text-foreground">{value}</p>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">This week</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Tuesday Men’s League · Week 7 · First tee 4:30 PM
        </p>
        <div className="mt-4 overflow-hidden rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Matchup</th>
                <th className="px-3 py-2">Tee</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-border">
                <td className="px-3 py-2 text-foreground">Morgan / Lee</td>
                <td className="px-3 py-2 text-muted-foreground">4:30</td>
                <td className="px-3 py-2">
                  <StatusBadge status="Scheduled" />
                </td>
              </tr>
              <tr className="border-t border-border hover:bg-muted/70">
                <td className="px-3 py-2 text-foreground">Patel / Nguyen</td>
                <td className="px-3 py-2 text-muted-foreground">4:40</td>
                <td className="px-3 py-2">
                  <StatusBadge status="Scheduled" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
