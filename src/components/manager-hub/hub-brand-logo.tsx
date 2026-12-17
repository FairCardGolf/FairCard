"use client";

import { BrandLogo } from "@/components/brand-logo";
import { useOptionalHubTheme } from "@/components/manager-hub/theme/hub-theme-provider";

/** Brand mark that switches to the light logo asset in Manager Hub dark mode. */
export function HubBrandLogo({ className }: { className?: string }) {
  const theme = useOptionalHubTheme();
  return (
    <BrandLogo
      className={className}
      variant={theme?.resolvedDark ? "light" : "default"}
    />
  );
}
