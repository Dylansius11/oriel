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
    body: "Borrow test dollars against your fund shares without selling them.",
    action: "Borrow",
  },
  {
    href: "/app/earn",
    art: "A13",
    title: "Grow spare cash",
    body: "Lend test dollars to the pool and earn the interest borrowers pay.",
    action: "Earn",
  },
  {
    href: "/app/pay",
    art: "A02",
    edge: true,
    title: "Send money safely",
    body: "Money goes only to people you picked, up to the limit you set.",
    action: "Pay",
  },
  {
    href: "/app/protect",
    art: "A18",
    title: "Stay safe",
    body: "Set money aside so your loan is paid down before prices hurt you.",
    action: "Protect",
  },
];

/** The first screen's map: four things you can do, each with its own painting. */
export function VaultHome({ manifest }: { manifest: ArtManifest }) {
  return (
    <section aria-labelledby="vault-home-heading" className="space-y-4">
      <h2 id="vault-home-heading" className="font-display pt-3 text-[30px] leading-tight text-ink">
        What would you like to do?
      </h2>

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {CHOICES.map((choice) => (
          <li key={choice.href}>
            <Link href={choice.href} data-card="" data-lift="" className="group flex h-full flex-col bg-vellum">
              <span
                aria-hidden="true"
                className="relative block h-44 overflow-hidden bg-[radial-gradient(70%_80%_at_50%_55%,color-mix(in_srgb,var(--gilt-200)_34%,transparent),transparent_75%)]"
              >
                <span
                  className={cn(
                    "absolute inset-y-4 transition-transform duration-500 ease-[var(--ease-out)] group-hover:scale-[1.06] motion-reduce:transition-none",
                    choice.edge ? "right-0 left-6" : "inset-x-6",
                  )}
                >
                  <Art
                    id={choice.art}
                    manifest={manifest}
                    alt=""
                    fill
                    sizes="(min-width: 1280px) 22vw, (min-width: 640px) 45vw, 90vw"
                    imageClassName={cn(
                      "object-contain drop-shadow-[0_16px_18px_rgba(60,40,10,0.28)]",
                      choice.edge && "object-right",
                    )}
                  />
                </span>
              </span>
              <span className="flex flex-1 flex-col gap-2 border-t border-hairline px-5 py-5">
                <span className="font-display text-[24px] leading-tight text-ink">{choice.title}</span>
                <span className="text-[14px] leading-relaxed text-ink-2">{choice.body}</span>
                <span className="mt-auto flex items-center gap-2 pt-3 text-[14px] font-semibold text-ink">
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

      <Link
        href="/app/proof"
        data-card=""
        data-lift=""
        className="group flex items-center gap-5 bg-vellum px-5 py-4"
      >
        <span aria-hidden="true" className="relative h-16 w-24 shrink-0">
          <Art id="A12" manifest={manifest} alt="" fill sizes="96px" />
        </span>
        <span className="flex-1">
          <span className="font-display block text-[21px] leading-tight text-ink">Do not trust us. Check.</span>
          <span className="block text-[14px] text-ink-2">
            Try to break a rule and open the receipt on Stellar.
          </span>
        </span>
        <ArrowRightIcon
          size={16}
          className="shrink-0 text-ink transition-transform duration-300 ease-[var(--ease-out)] group-hover:translate-x-1 motion-reduce:transition-none"
        />
      </Link>
    </section>
  );
}
