import Link from "next/link";

export function PlaceholderPage({
  title,
  description,
  nextSteps,
}: {
  title: string;
  description: string;
  nextSteps?: string[];
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl font-bold tracking-tight text-foreground">
        {title}
      </h1>
      <p className="mt-2 text-base text-muted-foreground">{description}</p>

      <div className="mt-6 rounded-2xl border border-dashed border-border bg-card p-6">
        <p className="text-sm font-semibold uppercase tracking-wide text-amber-700">
          Placeholder screen
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          This route is ready for the next build. Navigation and authentication
          already work; the management tools for this section still need to be
          connected to live FairCard data.
        </p>
        {nextSteps && nextSteps.length > 0 ? (
          <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {nextSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        ) : null}
        <Link
          href="/dashboard"
          className="mt-6 inline-flex h-10 items-center rounded-full bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105"
        >
          Back to Dashboard
        </Link>
      </div>
    </div>
  );
}
