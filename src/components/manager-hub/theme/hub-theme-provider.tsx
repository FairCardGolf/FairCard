"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type AppearanceMode,
  HUB_APPEARANCE_STORAGE_KEY,
  isAppearanceMode,
  readStoredAppearance,
  resolveDarkPreference,
  writeStoredAppearance,
} from "@/lib/theme/appearance";

type HubThemeContextValue = {
  appearance: AppearanceMode;
  resolvedDark: boolean;
  setAppearance: (mode: AppearanceMode) => void;
};

const HubThemeContext = createContext<HubThemeContextValue | null>(null);

function subscribeSystemPreference(onStoreChange: () => void) {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", onStoreChange);
  return () => mq.removeEventListener("change", onStoreChange);
}

function getSystemPrefersDark() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function getServerSystemPrefersDark() {
  return false;
}

function applyDocumentTheme(dark: boolean, appearance: AppearanceMode) {
  const root = document.documentElement;
  root.classList.toggle("hub-dark", dark);
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  root.dataset.hubAppearance = appearance;
}

function subscribeStorage(onStoreChange: () => void) {
  const handler = (event: StorageEvent) => {
    if (event.key === HUB_APPEARANCE_STORAGE_KEY) onStoreChange();
  };
  window.addEventListener("storage", handler);
  window.addEventListener("faircard-hub-appearance", onStoreChange);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener("faircard-hub-appearance", onStoreChange);
  };
}

function getStoredAppearanceSnapshot(): AppearanceMode {
  return readStoredAppearance();
}

function getServerAppearanceSnapshot(): AppearanceMode {
  return "system";
}

export function HubThemeProvider({ children }: { children: React.ReactNode }) {
  const appearance = useSyncExternalStore(
    subscribeStorage,
    getStoredAppearanceSnapshot,
    getServerAppearanceSnapshot
  );
  const systemPrefersDark = useSyncExternalStore(
    subscribeSystemPreference,
    getSystemPrefersDark,
    getServerSystemPrefersDark
  );
  const resolvedDark = resolveDarkPreference(appearance, systemPrefersDark);

  const setAppearance = useCallback((mode: AppearanceMode) => {
    writeStoredAppearance(mode);
    window.dispatchEvent(new Event("faircard-hub-appearance"));
  }, []);

  useEffect(() => {
    applyDocumentTheme(resolvedDark, appearance);
    return () => {
      // Leaving the Manager Hub — restore light marketing defaults.
      const root = document.documentElement;
      root.classList.remove("hub-dark", "dark");
      root.style.colorScheme = "";
      delete root.dataset.hubAppearance;
    };
  }, [appearance, resolvedDark]);

  const value = useMemo(
    () => ({ appearance, resolvedDark, setAppearance }),
    [appearance, resolvedDark, setAppearance]
  );

  return (
    <HubThemeContext.Provider value={value}>
      <div className={`manager-hub min-h-full flex-1 ${resolvedDark ? "dark" : ""}`}>
        {children}
      </div>
    </HubThemeContext.Provider>
  );
}

export function useHubTheme(): HubThemeContextValue {
  const ctx = useContext(HubThemeContext);
  if (!ctx) {
    throw new Error("useHubTheme must be used within HubThemeProvider");
  }
  return ctx;
}

/** Safe for optional embedding — returns null outside the hub theme tree. */
export function useOptionalHubTheme(): HubThemeContextValue | null {
  return useContext(HubThemeContext);
}

export function parseAppearanceParam(raw: string | null): AppearanceMode | null {
  return isAppearanceMode(raw) ? raw : null;
}
