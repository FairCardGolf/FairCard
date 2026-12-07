import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * Official FairCard wordmark + golf-flag icon from /images/faircard-logo.png.
 * Same asset used by the public site header and Manager Hub.
 * Do not apply brightness/invert filters — they erase the flag icon details.
 */
export function BrandLogo({
  className,
  priority = false,
}: {
  className?: string;
  priority?: boolean;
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
        // Multiply knocks out remaining white backdrop on light surfaces.
        "mix-blend-multiply",
        className
      )}
    />
  );
}
