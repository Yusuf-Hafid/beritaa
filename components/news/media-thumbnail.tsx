'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';

const VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov', '.ogv', '.mkv'] as const;

/** Dashboard uploads and seeds can point at a video instead of a photo. */
export function isVideoThumbnail(url: string): boolean {
  const path = url.split(/[?#]/)[0].toLowerCase();
  return VIDEO_EXTENSIONS.some((extension) => path.endsWith(extension));
}

interface MediaThumbnailProps {
  src: string;
  alt: string;
  sizes: string;
  priority?: boolean;
  loading?: 'eager' | 'lazy';
  className?: string;
}

interface FailureState {
  src: string;
  attempt: number;
  failed: boolean;
}

function ThumbnailFallback({ alt }: { alt: string }) {
  // Thumbnail tanpa teks alt bersifat dekoratif (mis. kartu ringkas yang
  // judulnya sudah ada di sebelah gambar).
  return (
    <div
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      data-thumbnail-fallback
      className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-muted via-muted to-muted/50 text-muted-foreground"
    >
      <ImageOff className="h-6 w-6 opacity-45" aria-hidden />
    </div>
  );
}

/**
 * Renders the story thumbnail as a photo, or as a playable video when the
 * uploaded file is a video. Both fill the parent's aspect-ratio frame and
 * fall back to a neutral placeholder when the media cannot be loaded.
 */
export function MediaThumbnail({
  src,
  alt,
  sizes,
  priority = false,
  loading,
  className,
}: MediaThumbnailProps) {
  // Satu retry terkontrol untuk reset koneksi sesaat. Setelah itu fallback,
  // jadi tidak ada request berulang tanpa batas.
  const [failure, setFailure] = useState<FailureState>({
    src,
    attempt: 0,
    failed: false,
  });
  const imageRef = useRef<HTMLImageElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const failureForSrc = failure.src === src ? failure : null;
  const attempt = failureForSrc?.attempt ?? 0;
  const failed =
    src.trim().length === 0 || Boolean(failureForSrc?.failed);

  const handleImageError = () => {
    setFailure((previous) => {
      const current =
        previous.src === src
          ? previous
          : { src, attempt: 0, failed: false };

      if (current.failed) return current;

      if (current.attempt === 0) {
        return { src, attempt: 1, failed: false };
      }

      return { src, attempt: current.attempt, failed: true };
    });
  };

  useEffect(() => {
    const image = imageRef.current;

    // Gambar yang sudah gagal sebelum hidrasi (mis. hasil cache) tidak selalu
    // memicu onError lagi; langsung tampilkan fallback agar tidak request ulang.
    if (image?.complete && image.naturalWidth === 0) {
      setFailure({ src, attempt: 1, failed: true });
    }

    if (videoRef.current?.error) {
      setFailure({ src, attempt: 0, failed: true });
    }
  }, [src, attempt]);

  if (failed) {
    return <ThumbnailFallback alt={alt} />;
  }

  if (isVideoThumbnail(src)) {
    return (
      <video
        ref={videoRef}
        src={src}
        muted
        controls
        playsInline
        preload="metadata"
        aria-label={alt}
        onError={() => setFailure({ src, attempt: 0, failed: true })}
        onClick={(event) => {
          // Cards wrap the thumbnail in a <Link>; keep control clicks local.
          event.preventDefault();
          event.stopPropagation();
        }}
        className={cn('absolute inset-0 h-full w-full object-cover', className)}
      />
    );
  }

  return (
    <Image
      key={`${src}-${attempt}`}
      ref={imageRef}
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      loading={priority ? 'eager' : (loading ?? 'lazy')}
      fetchPriority={priority ? 'high' : loading === 'eager' ? 'high' : undefined}
      referrerPolicy="no-referrer"
      onError={handleImageError}
      className={className}
    />
  );
}
