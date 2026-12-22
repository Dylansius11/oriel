import Link from "next/link";
import type { ArtId, ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { Art } from "../ui/Art";
import { ArrowRightIcon } from "../ui/Icons";

const CHOICES: ReadonlyArray<{
  href: string;
  art: ArtId;
  edge?: boolean;
  title: string;
  body: string;
  action: string;
}> = [
  {
    href: "/app/borrow",
    art: "A11",
    title: "Get cash",
    body: "Borrow against your fund shares without selling them.",
    action: "Borrow",
  },
  {
    href: "/app/earn",
    art: "A13",
    title: "Grow spare cash",
    body: "Lend to the pool and earn the interest borrowers pay.",
    action: "Earn",
  },
  {
    href: "/app/pay",
    art: "A02",
    edge: true,
    title: "Send money safely",
    body: "Pays only the people you picked, up to your limit.",
    action: "Pay",
  },
  {
    href: "/app/protect",
    art: "A18",
    title: "Stay safe",
    body: "Pay your loan down before a price drop hurts you.",
    action: "Protect",
  },
];

/** The first screen's map: four things you can do, each with its own painting. */
export function VaultHome({ manifest }: { manifest: ArtManifest }) {
  return (
    <section aria-labelledby="vault-home-heading" className="space-y-3">
      <h2 id="vault-home-heading" className="font-display text-[21px] leading-tight text-ink md:pt-1 md:text-[26px]">
        What would you like to do?
      </h2>

      <ul className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        {CHOICES.map((choice, index) => (
          <li key={choice.href} data-rise="" style={{ animationDelay: `${index * 70}ms` }}>
            <Link href={choice.href} data-card="" data-lift="" className="group flex h-full flex-col bg-vellum">
              <span
                aria-hidden="true"
                className="relative block h-16 overflow-hidden bg-[radial-gradient(60%_90%_at_50%_55%,color-mix(in_srgb,var(--gilt-200)_32%,transparent),transparent_75%)] md:h-32"
              >
                <span
                  className={cn(
                    "absolute inset-y-1.5 transition-transform duration-500 ease-[var(--ease-out)] group-hover:scale-[1.07] motion-reduce:transition-none md:inset-y-2.5",
                    choice.edge ? "right-0 left-4" : "inset-x-4",
                  )}
                >
                  <Art
                    id={choice.art}
                    manifest={manifest}
                    alt=""
                    fill
                    sizes="(min-width: 1280px) 22vw, 45vw"
                    imageClassName={cn(
                      "object-contain drop-shadow-[0_10px_12px_rgba(60,40,10,0.26)]",
                      choice.edge && "object-right",
                    )}
                  />
                </span>
              </span>
              <span className="flex flex-1 flex-col gap-1 border-t border-hairline px-4 py-2.5 md:gap-1.5 md:py-4">
                <span className="font-display text-[18px] leading-tight text-ink md:text-[21px]">{choice.title}</span>
                <span className="hidden text-[13.5px] leading-relaxed text-ink-2 md:block">{choice.body}</span>
                <span className="mt-auto flex items-center gap-2 text-[13.5px] font-semibold text-ink md:pt-1.5">
                  {choice.action}
                  <ArrowRightIcon
                    size={14}
                    className="transition-transform duration-300 ease-[var(--ease-out)] group-hover:translate-x-1 motion-reduce:transition-none"
                  />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <Link href="/app/proof" data-card="" data-lift="" className="group flex items-center gap-4 bg-vellum px-4 py-2.5">
        <span aria-hidden="true" className="relative h-11 w-16 shrink-0">
          <Art id="A12" manifest={manifest} alt="" fill sizes="64px" />
        </span>
        <span className="flex-1 leading-snug">
          <span className="font-display mr-2 text-[18px] text-ink">Do not trust us. Check.</span>
          <span className="text-[13.5px] text-ink-2">Try to break a rule and open the receipt.</span>
        </span>
        <ArrowRightIcon
          size={15}
          className="shrink-0 text-ink transition-transform duration-300 ease-[var(--ease-out)] group-hover:translate-x-1 motion-reduce:transition-none"
        />
      </Link>
    </section>
  );
}
