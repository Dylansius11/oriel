import Image from "next/image";
import { ART_CATALOG, type ArtId, type ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";

export interface ArtProps {
  id: ArtId;
  manifest?: ArtManifest;
  alt?: string;
  priority?: boolean;
  sizes?: string;
  fill?: boolean;
  className?: string;
  imageClassName?: string;
  blendDraftOnPaper?: boolean;
}

export function Art({
  id,
  manifest,
  alt,
  priority = false,
  sizes = "(max-width: 768px) 100vw, 50vw",
  fill = false,
  className,
  imageClassName,
  blendDraftOnPaper = false,
}: ArtProps) {
  const spec = ART_CATALOG[id];
  const entry = manifest?.[id];
  const resolvedAlt = alt ?? spec.defaultAlt;

  if (!entry) {
    return (
      <div
        role="img"
        aria-label={resolvedAlt || `${spec.id} artwork placeholder`}
        style={fill ? undefined : { aspectRatio: `${spec.width} / ${spec.height}` }}
        className={cn(
          "relative flex flex-col items-center justify-center overflow-hidden border border-hairline bg-paper-2 text-muted select-none",
          fill && "absolute inset-0 h-full w-full",
          className,
        )}
      >
        <div className="pointer-events-none absolute inset-3 border border-hairline/70" />
        <span className="font-mono-label text-gilt-600">{spec.id}</span>
        <span className="mt-1.5 font-ledger text-[11px] text-muted">{spec.file}</span>
        <span className="mt-1 font-ledger text-[10px] text-muted/75">
          {spec.width} x {spec.height}
        </span>
      </div>
    );
  }

  const useDraftBlend = entry.isDraft && spec.transparent && blendDraftOnPaper;

  const defaultFit = spec.transparent ? "object-contain" : "object-cover";

  if (fill) {
    return (
      <Image
        src={entry.src}
        alt={resolvedAlt}
        fill
        sizes={sizes}
        preload={priority}
        className={cn(
          !imageClassName?.includes("object-") && defaultFit,
          useDraftBlend && "mix-blend-multiply",
          imageClassName,
          className,
        )}
      />
    );
  }

  return (
    <div
      style={{ aspectRatio: `${spec.width} / ${spec.height}` }}
      className={cn("relative", !spec.transparent && "overflow-hidden", className)}
    >
      <Image
        src={entry.src}
        alt={resolvedAlt}
        width={spec.width}
        height={spec.height}
        sizes={sizes}
        preload={priority}
        className={cn(
          "h-full w-full",
          !imageClassName?.includes("object-") && defaultFit,
          useDraftBlend && "mix-blend-multiply",
          imageClassName,
        )}
      />
    </div>
  );
}
