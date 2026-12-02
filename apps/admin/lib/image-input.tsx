"use client";

import { useEffect, useRef, useState } from "react";

const MAX_SIZE_PX = 1600;
const KEEP_ORIGINAL_BYTES = 900 * 1024;

/** Verkleint een foto in de browser (max. 1600 px, JPEG) voordat hij wordt geüpload. Telefoonfoto's
 * zijn al snel meerdere MB's — groter dan wat een Server Action (en Vercel) aanneemt, en onnodig
 * zwaar voor de webshop. Kleine of niet-verkleinbare bestanden (GIF, SVG) blijven ongewijzigd. */
export async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || /gif|svg/.test(file.type)) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIZE_PX / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= KEEP_ORIGINAL_BYTES) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.fillStyle = "#ffffff"; // transparante PNG's krijgen een witte achtergrond (JPEG kent geen transparantie)
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) return file;
  const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg" });
}

/** Bestandskiezer voor een foto met voorbeeld; verkleint de gekozen foto automatisch (shrinkImage)
 * en zet het verkleinde bestand terug in het formulierveld `name`, zodat de Server Action het
 * gewoon als File ontvangt. */
export function ImageInput({
  name,
  id,
  currentUrl,
  onBusyChange,
}: {
  name: string;
  id?: string;
  currentUrl?: string | null;
  onBusyChange?: (busy: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const original = e.target.files?.[0];
    if (!original) return;
    setBusy(true);
    onBusyChange?.(true);
    try {
      const shrunk = await shrinkImage(original);
      if (shrunk !== original && inputRef.current) {
        const dt = new DataTransfer();
        dt.items.add(shrunk);
        inputRef.current.files = dt.files;
      }
      setPreview(URL.createObjectURL(shrunk));
      setInfo(`${Math.round(shrunk.size / 1024)} kB`);
    } catch {
      setPreview(URL.createObjectURL(original));
      setInfo(null);
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  const shown = preview ?? currentUrl ?? null;
  return (
    <div className="flex items-start gap-4">
      <div className="flex size-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-input bg-muted">
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt="" className="size-full object-cover" />
        ) : (
          <span className="text-xs text-muted-foreground">Geen foto</span>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <input
          ref={inputRef}
          id={id}
          type="file"
          name={name}
          accept="image/*"
          onChange={handleChange}
          className="text-sm"
        />
        <p className="text-xs text-muted-foreground">
          {busy
            ? "Foto verkleinen…"
            : preview
              ? `Nieuwe foto gekozen${info ? ` (${info})` : ""} — wordt opgeslagen met "Opslaan".`
              : "Kies een foto; grote foto's worden automatisch verkleind."}
        </p>
      </div>
    </div>
  );
}
