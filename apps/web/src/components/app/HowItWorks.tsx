export interface HowItWorksStep {
  title: string;
  body: string;
}

/** Three numbered steps in everyday words. Sits between a page's hero and its controls. */
export function HowItWorks({ steps }: { steps: ReadonlyArray<HowItWorksStep> }) {
  return (
    <section aria-label="How it works" data-card="" className="bg-vellum">
      <ol className="grid md:grid-cols-3">
        {steps.map((step, index) => (
          <li
            key={step.title}
            className="flex gap-4 border-hairline px-6 py-6 not-first:border-t md:not-first:border-t-0 md:not-first:border-l"
          >
            <span
              aria-hidden="true"
              className="font-display-num flex size-10 shrink-0 items-center justify-center rounded-full border border-gilt-600/35 text-[20px] leading-none text-gilt-600"
            >
              {index + 1}
            </span>
            <div className="space-y-1.5">
              <h2 className="font-display text-[20px] leading-tight text-ink">{step.title}</h2>
              <p className="text-[14px] leading-relaxed text-ink-2">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
