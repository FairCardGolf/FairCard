"use client";

import { useEffect, useRef, useState } from "react";
import { Flag } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import type {
  TvBoard,
  TvColumnKey,
  TvDisplayPayload,
  TvDisplayDenied,
} from "@/lib/standings/tv-payload";
import {
  formatPoints,
  formatStrokeTotal,
  formatToPar,
  toParTone,
} from "@/lib/standings/tv-format";
import { sanitizePublicImageUrl } from "@/lib/security/public-url";

const PAGE_ROTATE_MS = 12_000;
const POLL_MS = 2_500;
const FALLBACK_POLL_MS = 5_000;

const COLUMN_LABELS: Record<TvColumnKey, string> = {
  pos: "POS",
  name: "PLAYER",
  members: "TEAM",
  thru: "THRU",
  toPar: "SCORE",
  gross: "GROSS",
  net: "NET",
  points: "PTS",
  match: "MATCH",
};

function rowsPerPageForViewport(): number {
  if (typeof window === "undefined") return 12;
  const h = window.innerHeight;
  if (h >= 2000) return 15;
  if (h >= 1080) return 12;
  if (h >= 800) return 10;
  return 8;
}

function formatClock(iso: string | null, fallback: Date) {
  const d = iso ? new Date(iso) : fallback;
  return d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

function ScoreCell({
  toPar,
  fallback,
}: {
  toPar: number | null;
  fallback: string;
}) {
  if (toPar == null) {
    return <span className="tabular-nums text-[#0b3d2e]">{fallback}</span>;
  }
  const tone = toParTone(toPar);
  const text = formatToPar(toPar);
  return (
    <span
      className={
        tone === "under"
          ? "tabular-nums font-bold text-red-600"
          : "tabular-nums font-bold text-[#0b3d2e]"
      }
    >
      {text}
    </span>
  );
}

function BoardTable({
  board,
  pageRows,
}: {
  board: TvBoard;
  pageRows: TvBoard["rows"];
}) {
  if (board.kind === "match") {
    if (board.matches.length === 0) {
      return (
        <div className="flex flex-1 items-center justify-center px-8 text-center text-2xl font-semibold text-[#0b3d2e]/70">
          {board.emptyMessage ?? "No matches posted yet."}
        </div>
      );
    }
    return (
      <table className="w-full table-fixed border-collapse">
        <thead>
          <tr className="border-b-2 border-[#0b3d2e]/15 text-left text-sm font-bold uppercase tracking-[0.14em] text-[#0b3d2e] sm:text-base">
            <th className="px-4 py-3 sm:px-8 sm:py-4">Player A</th>
            <th className="px-4 py-3 sm:px-8 sm:py-4">Player B</th>
            <th className="px-4 py-3 text-right sm:px-8 sm:py-4">Status</th>
            <th className="w-[12%] px-4 py-3 text-right sm:px-8 sm:py-4">
              Holes Left
            </th>
          </tr>
        </thead>
        <tbody>
          {board.matches.map((m, index) => (
            <tr
              key={m.id}
              className={`border-b border-slate-200 text-lg sm:text-2xl ${
                index % 2 === 0 ? "bg-white" : "bg-slate-50"
              }`}
            >
              <td className="truncate px-4 py-4 font-bold text-[#0b3d2e] sm:px-8 sm:py-5">
                {m.playerA}
              </td>
              <td className="truncate px-4 py-4 font-bold text-[#0b3d2e] sm:px-8 sm:py-5">
                {m.playerB}
              </td>
              <td className="px-4 py-4 text-right font-semibold text-[#0b3d2e] sm:px-8 sm:py-5">
                {m.statusLabel}
              </td>
              <td className="px-4 py-4 text-right tabular-nums text-[#0b3d2e]/80 sm:px-8 sm:py-5">
                {m.holesRemaining ?? "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  if (pageRows.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center px-8 text-center text-2xl font-semibold text-[#0b3d2e]/70">
        {board.emptyMessage ?? "Waiting for scores…"}
      </div>
    );
  }

  const cols = board.columns.filter((c) => c !== "match");

  return (
    <table className="w-full table-fixed border-collapse">
      <thead>
        <tr className="border-b-2 border-[#0b3d2e]/15 text-left text-sm font-bold uppercase tracking-[0.14em] text-[#0b3d2e] sm:text-base">
          {cols.map((col) => (
            <th
              key={col}
              className={
                col === "pos"
                  ? "w-[10%] px-3 py-3 sm:px-6 sm:py-4"
                  : col === "name" || col === "members"
                    ? "px-3 py-3 sm:px-6 sm:py-4"
                    : "w-[12%] px-3 py-3 text-right sm:px-6 sm:py-4"
              }
            >
              {COLUMN_LABELS[col]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {pageRows.map((row, index) => (
          <tr
            key={row.id}
            className={`border-b border-slate-200 text-lg sm:text-2xl lg:text-3xl ${
              index % 2 === 0 ? "bg-white" : "bg-slate-50"
            }`}
          >
            {cols.map((col) => {
              if (col === "pos") {
                return (
                  <td
                    key={col}
                    className="px-3 py-4 font-bold tabular-nums text-[#0b3d2e] sm:px-6 sm:py-5"
                  >
                    {row.positionLabel}
                  </td>
                );
              }
              if (col === "name") {
                return (
                  <td
                    key={col}
                    className="truncate px-3 py-4 font-bold uppercase tracking-wide text-[#0b3d2e] sm:px-6 sm:py-5"
                  >
                    {row.name}
                    {row.members && !cols.includes("members") ? (
                      <span className="mt-1 block truncate text-sm font-medium normal-case tracking-normal text-[#0b3d2e]/60 sm:text-base">
                        {row.members}
                      </span>
                    ) : null}
                  </td>
                );
              }
              if (col === "members") {
                return (
                  <td
                    key={col}
                    className="truncate px-3 py-4 text-base font-medium text-[#0b3d2e]/75 sm:px-6 sm:py-5 sm:text-xl"
                  >
                    {row.members ?? "—"}
                  </td>
                );
              }
              if (col === "thru") {
                return (
                  <td
                    key={col}
                    className="px-3 py-4 text-right font-semibold tabular-nums text-[#0b3d2e] sm:px-6 sm:py-5"
                  >
                    {row.thru}
                  </td>
                );
              }
              if (col === "toPar") {
                return (
                  <td
                    key={col}
                    className="px-3 py-4 text-right sm:px-6 sm:py-5"
                  >
                    <ScoreCell
                      toPar={row.toPar}
                      fallback={formatStrokeTotal(
                        row.gross ?? row.net ?? null
                      )}
                    />
                  </td>
                );
              }
              if (col === "gross") {
                return (
                  <td
                    key={col}
                    className="px-3 py-4 text-right font-bold tabular-nums text-[#0b3d2e] sm:px-6 sm:py-5"
                  >
                    {formatStrokeTotal(row.gross)}
                  </td>
                );
              }
              if (col === "net") {
                return (
                  <td
                    key={col}
                    className="px-3 py-4 text-right font-bold tabular-nums text-[#0b3d2e] sm:px-6 sm:py-5"
                  >
                    {formatStrokeTotal(row.net)}
                  </td>
                );
              }
              if (col === "points") {
                return (
                  <td
                    key={col}
                    className="px-3 py-4 text-right font-bold tabular-nums text-[#0b3d2e] sm:px-6 sm:py-5"
                  >
                    {formatPoints(row.points)}
                  </td>
                );
              }
              return null;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function TvStandingsClient({
  token,
  initial,
}: {
  token: string;
  initial: TvDisplayPayload | TvDisplayDenied;
}) {
  const [payload, setPayload] = useState<TvDisplayPayload | null>(
    initial.authorized ? initial : null
  );
  const [denied, setDenied] = useState(!initial.authorized);
  const [connection, setConnection] = useState<
    "connected" | "reconnecting" | "offline"
  >("connected");
  const [now, setNow] = useState(() => new Date());
  const [boardIndex, setBoardIndex] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(12);
  const [fade, setFade] = useState(true);

  const lastUpdatedAt = useRef(
    initial.authorized ? initial.updatedAt : ""
  );
  const boardIndexRef = useRef(0);
  const pageIndexRef = useRef(0);
  const pageCountRef = useRef(1);
  const boardCountRef = useRef(1);

  useEffect(() => {
    boardIndexRef.current = boardIndex;
  }, [boardIndex]);
  useEffect(() => {
    pageIndexRef.current = pageIndex;
  }, [pageIndex]);

  useEffect(() => {
    const updateSize = () => setPageSize(rowsPerPageForViewport());
    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  const boards = payload?.boards ?? [];
  const safeBoardIndex = boards.length
    ? Math.min(boardIndex, boards.length - 1)
    : 0;
  const activeBoard = boards[safeBoardIndex] ?? null;

  const matchMode = activeBoard?.kind === "match";
  const rowCount = matchMode
    ? activeBoard?.matches.length ?? 0
    : activeBoard?.rows.length ?? 0;
  const pageCount = Math.max(1, Math.ceil(rowCount / pageSize));
  const safePage = Math.min(pageIndex, pageCount - 1);

  useEffect(() => {
    pageCountRef.current = pageCount;
    boardCountRef.current = Math.max(1, boards.length);
  }, [pageCount, boards.length]);

  // Keep page index in range when data shrinks — without resetting the timer.
  useEffect(() => {
    if (pageIndex > pageCount - 1) {
      setPageIndex(0);
    }
  }, [pageCount, pageIndex]);

  useEffect(() => {
    if (boardIndex > boards.length - 1 && boards.length > 0) {
      setBoardIndex(0);
    }
  }, [boards.length, boardIndex]);

  const pageRows =
    activeBoard && !matchMode
      ? activeBoard.rows.slice(
          safePage * pageSize,
          safePage * pageSize + pageSize
        )
      : [];

  // Page / board rotation — independent of score polling.
  useEffect(() => {
    if (!payload) return;
    const id = window.setInterval(() => {
      setFade(false);
      window.setTimeout(() => {
        const pages = pageCountRef.current;
        const boardCount = boardCountRef.current;
        const nextPage = pageIndexRef.current + 1;
        if (nextPage < pages) {
          setPageIndex(nextPage);
        } else {
          setPageIndex(0);
          setBoardIndex((b) => (b + 1) % boardCount);
        }
        setFade(true);
      }, 180);
    }, PAGE_ROTATE_MS);
    return () => window.clearInterval(id);
  }, [payload?.competition.name]);

  // Poll for authoritative standings updates.
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    let failCount = 0;

    async function poll() {
      try {
        const res = await fetch(`/api/display/standings/${token}`, {
          cache: "no-store",
          headers: { Accept: "application/json" },
        });
        if (cancelled) return;

        if (res.status === 404) {
          setDenied(true);
          setPayload(null);
          setConnection("offline");
          return;
        }
        if (!res.ok) throw new Error("poll failed");

        const data = (await res.json()) as TvDisplayPayload | TvDisplayDenied;
        if (!data.authorized) {
          setDenied(true);
          setPayload(null);
          setConnection("offline");
          return;
        }

        // Prefer newer timestamps so stale responses from other instances cannot overwrite.
        if (
          !lastUpdatedAt.current ||
          data.updatedAt >= lastUpdatedAt.current
        ) {
          lastUpdatedAt.current = data.updatedAt;
          setPayload(data);
          setDenied(false);
          setConnection("connected");
          setNow(new Date());
          failCount = 0;
        }
      } catch {
        if (cancelled) return;
        failCount += 1;
        setConnection(failCount > 1 ? "offline" : "reconnecting");
      } finally {
        if (!cancelled) {
          const delay = failCount > 0 ? FALLBACK_POLL_MS : POLL_MS;
          timer = window.setTimeout(poll, delay);
        }
      }
    }

    timer = window.setTimeout(poll, POLL_MS);
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [token]);

  if (denied || !payload) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b3d2e] px-6 text-center text-white">
        <div className="max-w-lg space-y-3">
          <p className="text-2xl font-bold">Display unavailable</p>
          <p className="text-white/75">
            This television link is invalid, expired, or revoked. Ask a clubhouse
            manager to open a new Live TV Standings display.
          </p>
        </div>
      </div>
    );
  }

  const badge = payload.displayBadge;
  const connectionLabel =
    connection === "connected"
      ? "Live Updates Connected"
      : connection === "reconnecting"
        ? "Reconnecting…"
        : "Connection Interrupted — scores may be outdated";

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden bg-white text-[#0b3d2e]">
      <header className="grid shrink-0 grid-cols-[minmax(0,1.1fr)_minmax(0,1.6fr)_minmax(0,1.1fr)] items-center gap-3 bg-[#0b3d2e] px-4 py-3 text-white sm:gap-6 sm:px-8 sm:py-4">
        <div className="flex min-w-0 items-center gap-3">
          {sanitizePublicImageUrl(payload.clubhouse.logoUrl) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={sanitizePublicImageUrl(payload.clubhouse.logoUrl)!}
              alt=""
              className="h-10 w-10 rounded-full object-cover sm:h-12 sm:w-12"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 sm:h-12 sm:w-12">
              <Flag className="h-5 w-5 text-white" strokeWidth={1.75} />
            </span>
          )}
          <p className="truncate text-sm font-semibold uppercase tracking-[0.12em] sm:text-base">
            {payload.clubhouse.name}
          </p>
        </div>

        <div className="min-w-0 text-center">
          <p className="truncate text-lg font-bold uppercase tracking-wide sm:text-2xl lg:text-3xl">
            {payload.competition.name}
          </p>
          <p className="mt-1 truncate text-[11px] uppercase tracking-[0.16em] text-emerald-100/85 sm:text-xs">
            {[
              payload.competition.formatLabel,
              payload.competition.scoringBasisLabel,
              payload.competition.weekOrRoundLabel,
              payload.competition.eventDate,
              payload.competition.flightLabel,
              activeBoard?.label,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>

        <div className="flex items-center justify-end gap-3 sm:gap-4">
          {badge === "LIVE" ? (
            <span className="inline-flex items-center gap-2 rounded-md bg-red-600 px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-white sm:px-3 sm:text-sm">
              <span className="live-tv-indicator h-2 w-2 rounded-full bg-white" />
              Live
            </span>
          ) : (
            <span className="rounded-md border border-white/30 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white/90 sm:px-3 sm:text-xs">
              {badge}
            </span>
          )}
          <span className="hidden h-8 w-px bg-white/30 sm:block" aria-hidden />
          {/* Full-color official mark on a white plate — no CSS filters. */}
          <div className="shrink-0 rounded-lg bg-white px-2.5 py-1.5">
            <BrandLogo
              priority
              className="!h-7 !w-auto sm:!h-8 lg:!h-9"
            />
          </div>
        </div>
      </header>

      <main
        className={`flex min-h-0 flex-1 flex-col transition-opacity duration-300 ${
          fade ? "opacity-100" : "opacity-0"
        }`}
      >
        {activeBoard ? (
          <BoardTable
            board={
              matchMode
                ? {
                    ...activeBoard,
                    matches: activeBoard.matches.slice(
                      safePage * pageSize,
                      safePage * pageSize + pageSize
                    ),
                  }
                : activeBoard
            }
            pageRows={pageRows}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center text-2xl font-semibold text-[#0b3d2e]/70">
            No leaderboard available for this competition.
          </div>
        )}
      </main>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-600 sm:px-8 sm:text-xs">
        <p>
          <span
            className={
              connection === "connected"
                ? "font-semibold text-emerald-700"
                : "font-semibold text-amber-700"
            }
          >
            {connectionLabel}
          </span>
          {" · "}
          Updated {formatClock(payload.updatedAt, now)}
          {" · "}
          Page {safePage + 1} of {pageCount}
        </p>
        <p className="font-medium text-slate-500">Powered by FairCard</p>
      </footer>
    </div>
  );
}
