"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const PAGE_SIZE = 12;

export function TvStandingsClient({
  status,
  basis,
  rotateSeconds,
  rows,
}: {
  status: string;
  basis: string;
  rotateSeconds: number;
  rows: Array<{
    position: number;
    name: string;
    score: number | null;
    holesCompleted: number;
  }>;
}) {
  const router = useRouter();
  const [page, setPage] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));

  useEffect(() => {
    const refresh = window.setInterval(() => {
      router.refresh();
      setNow(new Date());
    }, Math.max(rotateSeconds, 8) * 1000);
    return () => window.clearInterval(refresh);
  }, [router, rotateSeconds]);

  useEffect(() => {
    if (pageCount <= 1) return;
    const rotate = window.setInterval(() => {
      setPage((p) => (p + 1) % pageCount);
    }, Math.max(rotateSeconds, 8) * 1000);
    return () => window.clearInterval(rotate);
  }, [pageCount, rotateSeconds]);

  const slice = rows.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-white/70">
        <p>
          Status:{" "}
          <span className="font-semibold capitalize text-emerald-200">
            {status.replaceAll("_", " ")}
          </span>{" "}
          · {basis} · page {page + 1}/{pageCount}
        </p>
        <p>Updated {now.toLocaleTimeString()}</p>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-white/10 bg-white/5 px-6 py-16 text-center text-xl text-white/70">
          Waiting for scores…
        </p>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04]">
          <table className="min-w-full text-left">
            <thead className="border-b border-white/10 text-sm uppercase tracking-wide text-emerald-100/70">
              <tr>
                <th className="px-6 py-4">Pos</th>
                <th className="px-6 py-4">Name</th>
                <th className="px-6 py-4">Score</th>
                <th className="px-6 py-4">Thru</th>
              </tr>
            </thead>
            <tbody>
              {slice.map((row) => (
                <tr
                  key={`${row.position}-${row.name}`}
                  className="border-b border-white/5 text-2xl"
                >
                  <td className="px-6 py-5 font-bold text-emerald-200">
                    {row.position}
                  </td>
                  <td className="px-6 py-5 font-semibold text-white">
                    {row.name}
                  </td>
                  <td className="px-6 py-5 font-bold text-white">
                    {row.score ?? "—"}
                  </td>
                  <td className="px-6 py-5 text-white/80">
                    {row.holesCompleted}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
