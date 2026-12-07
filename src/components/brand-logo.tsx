import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * Official FairCard wordmark + icon from /images/faircard-logo.png.
 * Use on light surfaces by default; pass variant="onDark" for dark green/black bars.
 */
export function BrandLogo({
  className,
  priority = false,
  variant = "default",
}: {
  className?: string;
  priority?: boolean;
  variant?: "default" | "onDark";
}) {
  return (
    <Image
      src="/images/faircard-logo.png"
      alt="FairCard"
      width={1357}
      height={368}
      priority={priority}
      unoptimized
      className={cn(
        // Preserve native wordmark proportions — never stretch or crop.
        "h-8 w-auto max-w-none object-contain object-left sm:h-9",
        variant === "onDark"
          ? // Light mark for dark headers; drop multiply so invert is not muted.
            "brightness-0 invert mix-blend-normal"
          : // Multiply knocks out remaining white backdrop on light surfaces.
            "mix-blend-multiply",
        className
      )}
    />
  );
}
