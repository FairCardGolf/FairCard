"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function onLogout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/login");
      router.refresh();
    } catch {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      disabled={busy}
      onClick={onLogout}
      className="h-11 rounded-full border-fairway/30 px-6 font-semibold text-fairway-dark hover:bg-fairway-soft"
    >
      {busy ? "Signing out…" : "Log out"}
    </Button>
  );
}
