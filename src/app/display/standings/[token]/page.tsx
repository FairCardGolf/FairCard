import { notFound } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { loadPublicStandingsDisplay } from "@/lib/standings/tv-tokens";
import { TvStandingsClient } from "@/components/manager-hub/standings/tv-standings";

export const instant = false;

export const metadata = {
  title: "FairCard Clubhouse Display",
  robots: { index: false, follow: false },
};

export default async function StandingsTvPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const payload = await loadPublicStandingsDisplay(token);
  if (!payload) notFound();

  // Never expose emails, manager controls, or private IDs beyond display names/scores.
  return (
    <div className="min-h-screen bg-[#07140f] text-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-8 sm:px-10">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div className="flex items-center gap-4">
            <BrandLogo className="h-9 w-auto brightness-0 invert !mix-blend-normal" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-200/80">
                Clubhouse TV
              </p>
              <p className="text-lg font-semibold text-white">
                {payload.clubhouseName}
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold tracking-tight">{payload.title}</p>
            <p className="text-sm text-white/70">{payload.subtitle}</p>
          </div>
        </header>

        <TvStandingsClient
          status={payload.status}
          basis={payload.basis}
          rotateSeconds={payload.token.rotateSeconds}
          rows={payload.rows
            .slice()
            .sort((a, b) => {
              if (payload.basis === "points") {
                return (b.pointsTotal ?? -1) - (a.pointsTotal ?? -1);
              }
              if (payload.basis === "net") {
                const an = a.netTotal;
                const bn = b.netTotal;
                if (an == null && bn == null) return 0;
                if (an == null) return 1;
                if (bn == null) return -1;
                return an - bn;
              }
              const ag = a.grossTotal;
              const bg = b.grossTotal;
              if (ag == null && bg == null) return 0;
              if (ag == null) return 1;
              if (bg == null) return -1;
              return ag - bg;
            })
            .map((r, index) => ({
              position: index + 1,
              name: r.name,
              score:
                payload.basis === "points"
                  ? r.pointsTotal
                  : payload.basis === "net"
                    ? r.netTotal
                    : r.grossTotal,
              holesCompleted: r.holesCompleted,
            }))}
        />
      </div>
    </div>
  );
}
