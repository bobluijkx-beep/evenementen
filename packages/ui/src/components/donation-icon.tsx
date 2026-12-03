/** Pictogram voor donaties: een open hand met een euromunt. Lijnen in currentColor, zodat het de kleur van
 * de omringende tekst (of het donatieblok) aanneemt. Server- en client-veilig (geen hooks). */
export function DonationIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth={3.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <circle cx="40" cy="20" r="11.5" />
      <path d="M44.4 14.2 A7 7 0 1 0 44.4 25.8" />
      <path d="M32.4 18.2 H40 M32.4 21.8 H40" />
      <path d="M17 47.5 L11 51.5 L4.5 42 L11.5 37 C17 33.8 23 33.4 29 35.8 L40.5 41.2 C44.2 43 42.9 47.8 38.8 46.8 L26.5 42" />
      <path d="M42.2 43.4 L54.2 35 C57.4 32.8 60.6 36.6 57.8 39 L42.6 50.4 C38.6 53 34.4 53.4 30.2 52.2 L17 47.5" />
    </svg>
  );
}
