import type { ReactNode } from "react";
import type { ArtId, ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { Art } from "../ui/Art";

export interface FeatureHeroStat {
  label: string;
  value: ReactNode;
}

export interface FeatureHeroProps {
  manifest: ArtManifest;
  art: ArtId;
  /** "object" floats a cut-out painting on the right; "scene" fills the panel with a full painting. */
  layout?: "object" | "scene";
  /** Where the cut-out sits. "edge" is for art cropped on its right side, such as the hands. */
  anchor?: "center" | "edge";
  name: string;
  title: ReactNode;
  lead: ReactNode;
  actions?: ReactNode;
  stats?: ReadonlyArray<FeatureHeroStat>;
  /** Shorter panel for a screen whose controls should stay above the fold. */
  compact?: boolean;
}

/** The one opening panel of every app page: what this place does, in plain words, with its painting. */
export function FeatureHero({
  manifest,
  art,
  layout = "object",
  anchor = "center",
  name,
  title,
  lead,
  actions,
  stats,
  compact = false,
}: FeatureHeroProps) {
  return (
    <section
      data-surface="basalt"
      data-hero=""
      className="relative isolate overflow-hidden bg-basalt text-bone"
    >
      {layout === "scene" ? (
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <Art id={art} manifest={manifest} alt="" fill priority sizes="(min-width: 768px) 80vw, 100vw" />
          <div className="absolute inset-0 bg-gradient-to-t from-basalt via-basalt/85 to-basalt/35 md:bg-gradient-to-r md:from-basalt md:via-basalt/80 md:to-transparent" />
        </div>
      ) : (
        <>
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-[radial-gradient(60%_90%_at_82%_45%,color-mix(in_srgb,var(--gilt-200)_26%,transparent),transparent_70%)]"
          />
          <div
            aria-hidden="true"
            className={cn(
              "relative mx-auto mt-6 h-40 w-56 md:absolute md:inset-y-6 md:mx-0 md:mt-0 md:h-auto md:w-[36%]",
              anchor === "edge" ? "mr-0 md:right-0" : "md:right-8",
            )}
          >
            <Art
              id={art}
              manifest={manifest}
              alt=""
              fill
              priority
              sizes="(min-width: 768px) 36vw, 224px"
              imageClassName={cn(
                "object-contain drop-shadow-[0_24px_30px_rgba(0,0,0,0.45)]",
                anchor === "edge" && "object-right",
              )}
            />
          </div>
        </>
      )}

      <div
        className={cn(
          "flex flex-col gap-6 px-6 py-8 sm:px-10 md:justify-center md:pr-0",
          compact ? "md:py-8" : "md:min-h-[320px] md:py-11",
          layout === "scene" ? "pt-36 md:max-w-[58%] md:pt-11" : "md:max-w-[62%]",
        )}
      >
        <div className="space-y-3">
          <p className="flex items-center gap-2.5 text-[13px] font-medium text-gilt-200">
            <span aria-hidden="true" className="h-px w-7 bg-gilt-200/70" />
            {name}
          </p>
          <h1 className="font-display text-balance text-[clamp(34px,3.8vw,54px)] leading-[1.02] text-bone">
            {title}
          </h1>
          <p className="max-w-[52ch] text-[15.5px] leading-relaxed text-bone-muted">{lead}</p>
        </div>

        {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}

        {stats && (
          <dl className="grid grid-cols-2 gap-x-8 gap-y-4 border-t border-bone/12 pt-5 sm:flex sm:flex-wrap">
            {stats.map((stat) => (
              <div key={stat.label}>
                <dt className="text-[12.5px] text-bone-muted">{stat.label}</dt>
                <dd className="font-display-num mt-1 text-[26px] leading-none text-bone">{stat.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}
