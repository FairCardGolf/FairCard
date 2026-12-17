export type AppearanceMode = "light" | "dark" | "system";

export const HUB_APPEARANCE_STORAGE_KEY = "faircard-manager-hub-appearance";

export function isAppearanceMode(value: unknown): value is AppearanceMode {
  return value === "light" || value === "dark" || value === "system";
}

export function readStoredAppearance(): AppearanceMode {
  if (typeof window === "undefined") return "system";
  try {
    const raw = window.localStorage.getItem(HUB_APPEARANCE_STORAGE_KEY);
    return isAppearanceMode(raw) ? raw : "system";
  } catch {
    return "system";
  }
}

export function writeStoredAppearance(mode: AppearanceMode): void {
  try {
    window.localStorage.setItem(HUB_APPEARANCE_STORAGE_KEY, mode);
  } catch {
    // Ignore quota / private mode failures — preference stays in-memory.
  }
}

export function resolveDarkPreference(
  mode: AppearanceMode,
  systemPrefersDark: boolean
): boolean {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  return systemPrefersDark;
}

/** Inline script for hub layout — prevents bright flash before React hydrates. */
export const HUB_THEME_BOOTSTRAP_SCRIPT = `(function(){try{var k=${JSON.stringify(
  HUB_APPEARANCE_STORAGE_KEY
)};var v=localStorage.getItem(k)||'system';var dark=v==='dark'||(v!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var root=document.documentElement;if(dark){root.classList.add('hub-dark');root.style.colorScheme='dark';}else{root.classList.remove('hub-dark');root.style.colorScheme='light';}root.dataset.hubAppearance=v;}catch(e){}})();`;
