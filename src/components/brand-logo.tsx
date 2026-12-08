import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * Official FairCard Golf wordmark from /images/faircard-logo*.png.
 * Same asset family used by the public site and Manager Hub.
 * Do not stretch, crop, or apply invert filters that erase icon detail.
 */
export function BrandLogo({
  className,
  priority = false,
  variant = "default",
}: {
  className?: string;
  priority?: boolean;
  /** `light` = champagne/ivory mark for dark surfaces */
  variant?: "default" | "light";
}) {
  const src =
    variant === "light"
      ? "/images/faircard-logo-light.png"
      : "/images/faircard-logo.png";

  return (
    <Image
      src={src}
      alt="FairCard Golf"
      width={951}
      height={235}
      priority={priority}
      unoptimized
      className={cn(
        "h-8 w-auto max-w-none object-contain object-left sm:h-9",
        className
      )}
    />
  );
}
