import Image from "next/image";
import { cn } from "@/lib/utils";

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
      className={cn("h-8 w-auto sm:h-9", className)}
    />
  );
}
