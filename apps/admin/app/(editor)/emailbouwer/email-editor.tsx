"use client";

import "@puckeditor/core/puck.css";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Puck, type Data, type Field } from "@puckeditor/core";
import { createEmailConfig } from "@lions/ui/email-builder";
import { shrinkImage } from "@/lib/image-input";
import { uploadEmailImage } from "../../(dashboard)/content/emails/actions";

const DICTIONARY = {
  "header-publish": "Opslaan",
  "action-duplicate": "Dupliceren",
  "action-delete": "Verwijderen",
  "action-drag": "Slepen om te verplaatsen",
  "label-page": "E-mail",
  "label-component": "Sectie",
  "outline-empty": "Nog geen secties",
  "outline-header-title": "Opbouw",
  "plugin-blocks": "Secties",
  "plugin-outline": "Opbouw",
  "plugin-fields": "Instellingen",
  "plugin-components": "Secties",
  "field-arrayitem-delete": "Verwijderen",
  "field-arrayitem-duplicate": "Dupliceren",
};

function ImageUploadField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set("file", await shrinkImage(file));
      const result = await uploadEmailImage(fd);
      if (result.url) onChange(result.url);
      else setError(result.error ?? "Uploaden mislukt.");
    } catch {
      setError("Uploaden mislukt.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }
  const btn = {
    padding: "6px 10px",
    borderRadius: 6,
    border: "1px solid #c4c4c4",
    background: "#fff",
    cursor: "pointer",
  } as const;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <span style={{ fontSize: 14, fontWeight: 600 }}>{label}</span>
      {value ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="" style={{ width: "100%", borderRadius: 8, border: "1px solid #ddd" }} />
      ) : (
        <div
          style={{
            padding: 16,
            border: "1px dashed #c4c4c4",
            borderRadius: 8,
            fontSize: 12,
            color: "#777",
            textAlign: "center",
          }}
        >
          {busy ? "Uploaden…" : "Nog geen afbeelding"}
        </div>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} style={btn}>
          {busy ? "Bezig…" : value ? "Andere afbeelding" : "Afbeelding kiezen"}
        </button>
        {value && !busy && (
          <button type="button" onClick={() => onChange("")} style={btn}>
            Verwijderen
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
        }}
      />
      {error && <span style={{ fontSize: 12, color: "#b91c1c" }}>{error}</span>}
    </div>
  );
}

/** Schermvullende e-mailbouwer. `onSave` slaat ontwerp + verzendklare HTML + onderwerp op. */
export function EmailEditor({
  title,
  backHref,
  initialData,
  defaultAccent,
  onSave,
}: {
  title: string;
  backHref: string;
  initialData: Data;
  defaultAccent: string;
  onSave: (data: Data) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "ok" | "error"; text?: string }>({ kind: "idle" });
  const config = useMemo(
    () =>
      createEmailConfig({
        defaultAccent,
        imageField: (label: string) =>
          ({
            type: "custom",
            label,
            render: ({ value, onChange }: { value?: string; onChange: (v: string) => void }) => (
              <ImageUploadField label={label} value={value ?? ""} onChange={onChange} />
            ),
          }) as Field,
      }),
    [defaultAccent],
  );

  async function save(data: Data) {
    setStatus({ kind: "busy", text: "Opslaan…" });
    const result = await onSave(data);
    setStatus(
      result.ok
        ? { kind: "ok", text: "Opgeslagen — deze versie wordt vanaf nu verstuurd." }
        : { kind: "error", text: result.error ?? "Er ging iets mis." },
    );
  }
  const color = status.kind === "error" ? "#b91c1c" : status.kind === "ok" ? "#15803d" : "#555";

  return (
    <Puck
      config={config}
      data={initialData}
      dictionary={DICTIONARY}
      headerTitle={title}
      onPublish={save}
      renderHeaderActions={({ state }) => (
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
          {status.kind !== "idle" && <span style={{ color }}>{status.text}</span>}
          <Link
            href={backHref}
            style={{
              padding: "6px 12px",
              borderRadius: 6,
              border: "1px solid #d4d4d4",
              background: "#f5f5f5",
              color: "#111",
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            ← Terug
          </Link>
          <button
            type="button"
            onClick={() => save(state.data)}
            style={{
              padding: "6px 12px",
              borderRadius: 6,
              border: 0,
              background: "#2563eb",
              color: "#fff",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Opslaan
          </button>
        </div>
      )}
    />
  );
}
