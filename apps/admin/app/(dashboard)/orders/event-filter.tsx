"use client";

import { useRouter } from "next/navigation";
import { Select } from "@lions/ui";

export function EventFilter({
  events,
  selectedId,
  basePath = "/orders",
}: {
  events: { id: string; name: string }[];
  selectedId?: string;
  /** Pagina waar de filter op staat (bv. /kraamverkopen). */
  basePath?: string;
}) {
  const router = useRouter();

  return (
    <Select
      value={selectedId ?? ""}
      onChange={(e) => {
        const value = e.target.value;
        router.push(value ? `${basePath}?eventId=${value}` : basePath);
      }}
      className="w-64"
    >
      <option value="">Alle evenementen</option>
      {events.map((event) => (
        <option key={event.id} value={event.id}>
          {event.name}
        </option>
      ))}
    </Select>
  );
}
