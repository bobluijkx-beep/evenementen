/** Standaard accentkleur voor een nieuw e-mailontwerp: de hoofdkleur van het evenement als dat een
 * gewone kleurcode is, anders (bv. thema "Oud en nieuw", dat met oklch werkt — e-mailprogramma's
 * kennen dat niet) een passende vaste kleur. */
export function defaultAccentFor(theme: unknown): string {
  const t = (typeof theme === "object" && theme !== null ? theme : {}) as Record<string, unknown>;
  if (t.preset === "oud-en-nieuw") return "#b8860b";
  const primary = typeof t.primaryColor === "string" ? t.primaryColor : "";
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(primary) ? primary : "#00338d";
}
