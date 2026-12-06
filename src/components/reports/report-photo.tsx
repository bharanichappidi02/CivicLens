"use client";

import Image from "next/image";
import { ImageOff } from "lucide-react";
import { useState } from "react";

export function ReportPhoto({ src, alt = "Photo attached to this report" }: { src?: string; alt?: string }) {
  const [failedUrl, setFailedUrl] = useState<string>();

  if (!src || src === failedUrl) {
    return (
      <div className="flex min-h-20 items-center justify-center gap-2 rounded-lg bg-muted text-sm text-muted-foreground">
        <ImageOff size={17} aria-hidden="true" /> Photo unavailable
      </div>
    );
  }

  return (
    <Image
      src={src} unoptimized width={640} height={360} alt={alt}
      referrerPolicy="no-referrer" className="h-48 w-full rounded-lg bg-muted object-contain"
      onError={() => setFailedUrl(src)}
    />
  );
}
