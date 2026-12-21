import { useState } from "react";
import { ShoppingBag } from "lucide-react";

interface ProductImageProps {
  src: string | null | undefined;
  alt: string;
  fallbackSize?: number;
  className?: string;
}

export function ProductImage({
  src,
  alt,
  fallbackSize = 48,
  className,
}: ProductImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return <ShoppingBag size={fallbackSize} aria-hidden="true" />;
  }

  const isLoaded = loadedSrc === src;

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className={`${className ?? ""} ${isLoaded ? "img-loaded" : "img-loading"}`.trim()}
      onLoad={() => setLoadedSrc(src)}
      onError={() => setFailedSrc(src)}
    />
  );
}
