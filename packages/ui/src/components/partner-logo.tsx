import type { CSSProperties } from "react";
import { cn } from "../lib/cn";

/** Hoe een partnerlogo wordt getoond (admin → Website → Partner). */
export type PartnerLogoColor = "primary" | "text" | "original";

/** Logo van een partner van het evenement (bv. de bakker). Bij "primary" en "text" wordt het logo in één
 * kleur getoond — de themakleur (bv. goud) of de tekstkleur (bv. wit op een donker thema) — via een
 * CSS-mask over de vorm van het logo; dat vraagt een logo met een transparante achtergrond. "original"
 * toont het plaatje zoals het is geüpload. De hoogte komt uit `className` (bv. h-8), de breedte volgt.
 * Server- en client-veilig (geen hooks). */
export function PartnerLogo({
  src,
  alt,
  color = "primary",
  className,
}: {
  src: string;
  alt: string;
  color?: PartnerLogoColor;
  className?: string;
}) {
  if (color === "original") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt} className={cn("w-auto", className)} />;
  }
  const mask = `url("${src}")`;
  const maskStyle: CSSProperties = {
    maskImage: mask,
    WebkitMaskImage: mask,
    maskSize: "contain",
    WebkitMaskSize: "contain",
    maskRepeat: "no-repeat",
    WebkitMaskRepeat: "no-repeat",
    maskPosition: "center",
    WebkitMaskPosition: "center",
  };
  return (
    <span
      role="img"
      aria-label={alt}
      className={cn("relative inline-block", color === "primary" && "text-primary", className)}
    >
      {/* Onzichtbaar plaatje bepaalt de breedte (verhouding van het logo); de gekleurde laag erover. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" aria-hidden className="invisible block h-full w-auto max-w-none" />
      <span aria-hidden className="absolute inset-0 bg-current" style={maskStyle} />
    </span>
  );
}
