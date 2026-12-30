/* Gegevens voor de cirkeldiagrammen (pie-charts.tsx); los van de client-component zodat het dashboard
 * (server) ze kan voorbereiden. */

export interface PieSlice {
  label: string;
  value: number;
  /** Tekst voor de waarde, bv. "129 stuks" of "€ 238,25". */
  display: string;
}

/** Hooguit drie punten (meer kleuren zijn niet goed uit elkaar te houden): de rest wordt "Overig". */
export function foldSlices(slices: PieSlice[], format: (value: number) => string): PieSlice[] {
  const sorted = [...slices].filter((s) => s.value > 0).sort((a, b) => b.value - a.value);
  if (sorted.length <= 3) return sorted;
  const rest = sorted.slice(2).reduce((sum, s) => sum + s.value, 0);
  return [...sorted.slice(0, 2), { label: "Overig", value: rest, display: format(rest) }];
}

/** Zelfde indeling als foldSlices op de totalen (de twee grootste + "Overig"), maar met de waarden van één
 * weergave. Zo staat elk product in elke weergave op dezelfde plek en houdt het dezelfde kleur. */
export function foldSlicesLike(
  reference: PieSlice[],
  values: Map<string, number>,
  format: (value: number) => string,
): PieSlice[] {
  const named = reference.filter((s) => s.label !== "Overig").map((s) => s.label);
  const hasRest = reference.some((s) => s.label === "Overig");
  const out = named.map((label) => {
    const value = values.get(label) ?? 0;
    return { label, value, display: format(value) };
  });
  if (hasRest) {
    let rest = 0;
    for (const [label, value] of values) if (!named.includes(label)) rest += value;
    out.push({ label: "Overig", value: rest, display: format(rest) });
  }
  return out;
}
