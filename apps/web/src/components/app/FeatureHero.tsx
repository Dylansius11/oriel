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
  title: ReactNode;
  lead: ReactNode;
  actions?: ReactNode;
  /** Phones show the first two only, so put the most useful ones first. */
  stats?: ReadonlyArray<FeatureHeroStat>;
  /** "How it works" in a few words each, numbered along the foot of the panel. */
  steps?: ReadonlyArray<string>;
}

/**
 * The one opening panel of every app page. Deliberately short, so the page's
 * controls are already on screen below it.
 */
export function FeatureHero({
  manifest,
  art,
  layout = "object",
  anchor = "center",
  title,
  lead,
  actions,
  stats,
  steps,
}: FeatureHeroProps) {
  const scene = layout === "scene";

  return (
    <section data-surface="basalt" data-hero="" className="relative isolate overflow-hidden bg-basalt text-bone">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {scene ? (
          <>
            <Art
              id={art}
              manifest={manifest}
              alt=""
              fill
              priority
              sizes="(min-width: 768px) 80vw, 100vw"
              imageClassName="object-cover object-[50%_62%]"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-basalt from-30% via-basalt/80 to-basalt/10" />
          </>
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(45%_110%_at_86%_40%,color-mix(in_srgb,var(--gilt-200)_24%,transparent),transparent_70%)]" />
        )}
      </div>

      {!scene && (
        <div
          aria-hidden="true"
          className={cn(
            "absolute top-3 size-20 md:inset-y-4 md:h-auto md:w-[230px]",
            anchor === "edge" ? "right-0" : "right-3 md:right-8",
          )}
        >
          <Art
            id={art}
            manifest={manifest}
            alt=""
            fill
            priority
            sizes="(min-width: 768px) 230px, 96px"
            imageClassName={cn(
              "object-contain drop-shadow-[0_16px_20px_rgba(0,0,0,0.45)]",
              anchor === "edge" && "object-right",
            )}
          />
        </div>
      )}

      <div className={cn("flex flex-col gap-4 px-5 py-5 sm:px-8 md:py-6", !scene && "md:pr-[280px]")}>
        <div className="space-y-2">
          <h1
            className={cn(
              "font-display text-balance text-[clamp(27px,2.7vw,38px)] leading-[1.05] text-bone",
              !scene && "flex min-h-[72px] items-center pr-20 md:block md:min-h-0 md:pr-0",
            )}
          >
            {title}
          </h1>
          <p className={cn("text-[14.5px] leading-relaxed text-bone-muted", scene ? "max-w-[48ch]" : "max-w-[68ch]")}>
            {lead}
          </p>
        </div>

        {(actions || stats) && (
          <div className="flex flex-wrap items-center gap-x-9 gap-y-3">
            {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
            {stats && (
              <dl
                className={cn(
                  "w-full grid-cols-2 gap-x-7 gap-y-3 sm:flex sm:w-auto sm:flex-wrap",
                  actions ? "hidden" : "grid",
                )}
              >
                {stats.map((stat) => (
                  <div key={stat.label} className="max-sm:[&:nth-child(n+3)]:hidden">
                    <dt className="text-[12px] text-bone-muted">{stat.label}</dt>
                    <dd className="font-display-num mt-0.5 text-[22px] leading-tight text-bone">{stat.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )}

        {steps && (
          <ol aria-label="How it works" className="grid grid-cols-3 gap-3 border-t border-bone/12 pt-3 md:flex md:gap-8">
            {steps.map((step, index) => (
              <li key={step} className="flex flex-col items-start gap-1.5 md:flex-row md:items-center md:gap-2.5">
                <span
                  aria-hidden="true"
                  className="font-display-num flex size-6 shrink-0 items-center justify-center rounded-full border border-gilt-200/45 text-[13px] leading-none text-gilt-200"
                >
                  {index + 1}
                </span>
                <span className="text-[12.5px] leading-snug text-bone md:text-[13.5px]">{step}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
