import { buttonVariants } from "@lions/ui";
import type { EventOffSeason } from "@lions/core/utils/event-site";

/** Startpagina in de rustmodus (admin → Website): alleen een mededeling, eventueel met een knop. */
export function OffSeasonHome({ offSeason }: { offSeason: EventOffSeason }) {
  const paragraphs = offSeason.text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const external = /^https?:\/\//.test(offSeason.linkUrl);
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col justify-center gap-6 px-4 py-16 text-center">
      <h1 className="font-display text-4xl leading-tight md:text-5xl">{offSeason.title}</h1>
      {paragraphs.map((p, i) => (
        <p key={i} className="whitespace-pre-line text-lg leading-relaxed text-muted-foreground">
          {p}
        </p>
      ))}
      {offSeason.linkLabel && offSeason.linkUrl && (
        <a
          href={offSeason.linkUrl}
          {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          className={buttonVariants({ size: "lg", className: "mx-auto w-fit" })}
        >
          {offSeason.linkLabel}
        </a>
      )}
    </main>
  );
}
