"use client";

import "@puckeditor/core/puck.css";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Puck, type Data, type Field } from "@puckeditor/core";
import {
  createPageConfig,
  CONTACT_TEMPLATE,
  INFO_TEMPLATE,
  STARTER_TEMPLATES,
  type PageBuilderMetadata,
  type StarterTemplate,
} from "@lions/ui/page-builder";
import { shrinkImage } from "@/lib/image-input";
import { publishPage, savePageDraft, unpublishPage, uploadPageImage } from "../../actions";

/** Puck-teksten in het Nederlands. */
const DICTIONARY = {
  "header-publish": "Publiceren",
  "header-undo": "ongedaan maken",
  "header-redo": "opnieuw",
  "header-toggle-leftsidebar": "Linkerpaneel tonen/verbergen",
  "header-toggle-rightsidebar": "Rechterpaneel tonen/verbergen",
  "action-selectparent": "Bovenliggende selecteren",
  "action-drag": "Slepen om te verplaatsen",
  "action-duplicate": "Dupliceren",
  "action-delete": "Verwijderen",
  "label-page": "Pagina",
  "label-component": "Sectie",
  "outline-empty": "Nog geen secties",
  "outline-header-title": "Opbouw",
  "outline-item-duplicate": "Dupliceren",
  "outline-item-delete": "Verwijderen",
  "drawer-category-other": "Overig",
  "field-arrayitem-summary": "Item {index}",
  "field-arrayitem-duplicate": "Dupliceren",
  "field-arrayitem-delete": "Verwijderen",
  "plugin-blocks": "Secties",
  "plugin-outline": "Opbouw",
  "plugin-fields": "Instellingen",
  "plugin-components": "Secties",
  "loader-loading": "laden",
};

/** Foto-veld: kiezen of slepen, wordt in de browser verkleind en naar de opslag geüpload. */
function ImageUploadField({
  eventId,
  label,
  value,
  onChange,
}: {
  eventId: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const small = await shrinkImage(file);
      const fd = new FormData();
      fd.set("eventId", eventId);
      fd.set("file", small);
      const result = await uploadPageImage(fd);
      if (result.url) onChange(result.url);
      else setError(result.error ?? "Uploaden mislukt.");
    } catch {
      setError("Uploaden mislukt.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <span style={{ fontSize: 14, fontWeight: 600 }}>{label}</span>
      <div
        style={{
          aspectRatio: "16 / 10",
          borderRadius: 8,
          border: "1px dashed #c4c4c4",
          background: "#f5f5f5",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 12,
          color: "#777",
        }}
      >
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : busy ? (
          "Uploaden…"
        ) : (
          "Nog geen foto"
        )}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          style={{
            padding: "6px 10px",
            borderRadius: 6,
            border: "1px solid #c4c4c4",
            background: "#fff",
            cursor: "pointer",
          }}
        >
          {busy ? "Bezig…" : value ? "Andere foto" : "Foto kiezen"}
        </button>
        {value && !busy && (
          <button
            type="button"
            onClick={() => onChange("")}
            style={{
              padding: "6px 10px",
              borderRadius: 6,
              border: "1px solid #c4c4c4",
              background: "#fff",
              cursor: "pointer",
            }}
          >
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
          const file = e.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      {error && <span style={{ fontSize: 12, color: "#b91c1c" }}>{error}</span>}
    </div>
  );
}

type Status =
  { kind: "idle" } | { kind: "busy"; text: string } | { kind: "ok"; text: string } | { kind: "error"; text: string };

/** Startindelingen per soort pagina. Aanvullende secties ("_..."): direct leeg beginnen. */
function templatesFor(path: string): StarterTemplate[] | null {
  const empty = STARTER_TEMPLATES.find((t) => t.key === "leeg")!;
  if (path === "") return STARTER_TEMPLATES;
  if (path === "contact") return [CONTACT_TEMPLATE, empty];
  if (path.startsWith("_")) return null;
  return [INFO_TEMPLATE, ...STARTER_TEMPLATES];
}

export function PageEditor({
  eventId,
  path,
  pageLabel,
  eventName,
  initialData,
  isPublished: initiallyPublished,
  hasTickets,
  metadata,
  siteUrl,
}: {
  eventId: string;
  path: string;
  pageLabel: string;
  eventName: string;
  initialData: Data | null;
  isPublished: boolean;
  hasTickets: boolean;
  metadata: PageBuilderMetadata;
  siteUrl: string;
}) {
  const choices = templatesFor(path);
  const [data, setData] = useState<Data | null>(
    initialData ?? (choices ? null : ({ root: { props: {} }, content: [] } as unknown as Data)),
  );
  const [isPublished, setIsPublished] = useState(initiallyPublished);
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  const config = useMemo(
    () =>
      createPageConfig({
        imageField: (label: string) =>
          ({
            type: "custom",
            label,
            render: ({ value, onChange }: { value?: string; onChange: (v: string) => void }) => (
              <ImageUploadField eventId={eventId} label={label} value={value ?? ""} onChange={onChange} />
            ),
          }) as Field,
      }),
    [eventId],
  );

  async function run(label: string, action: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setStatus({ kind: "busy", text: label });
    const result = await action();
    setStatus(result.ok ? { kind: "ok", text: done } : { kind: "error", text: result.error ?? "Er ging iets mis." });
    return result.ok;
  }

  if (!data) {
    const preferred = hasTickets ? "evenement" : "verkoop";
    return (
      <main style={{ maxWidth: 960, margin: "0 auto", padding: "48px 20px", fontFamily: "var(--font-sans)" }}>
        <Link href={`/paginabouwer/${eventId}`} style={{ fontSize: 14, color: "#555" }}>
          ← Terug naar de pagina&apos;s
        </Link>
        <h1 style={{ fontSize: 28, fontWeight: 700, margin: "16px 0 4px" }}>
          {pageLabel} — {eventName}
        </h1>
        <p style={{ color: "#555", marginBottom: 24 }}>
          Kies een indeling om mee te beginnen. Je kunt daarna alle secties aanpassen, verplaatsen, verwijderen en
          nieuwe toevoegen.
        </p>
        <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
          {[...(choices ?? [])]
            .sort((a, b) => (a.key === preferred ? -1 : b.key === preferred ? 1 : 0))
            .map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setData(structuredClone(t.data))}
                style={{
                  textAlign: "left",
                  padding: 20,
                  borderRadius: 12,
                  border: t.key === preferred ? "2px solid #2563eb" : "1px solid #d4d4d4",
                  background: "#fff",
                  cursor: "pointer",
                }}
              >
                <strong style={{ fontSize: 16 }}>{t.label}</strong>
                {t.key === preferred && (
                  <span style={{ marginLeft: 8, fontSize: 12, color: "#2563eb" }}>aanbevolen</span>
                )}
                <p style={{ marginTop: 8, fontSize: 14, color: "#555" }}>{t.description}</p>
              </button>
            ))}
        </div>
      </main>
    );
  }

  const statusColor = status.kind === "error" ? "#b91c1c" : status.kind === "ok" ? "#15803d" : "#555";

  return (
    <Puck
      config={config}
      data={data}
      metadata={metadata as Record<string, unknown>}
      dictionary={DICTIONARY}
      headerTitle={`${pageLabel} — ${eventName}`}
      onPublish={async (next) => {
        if (await run("Publiceren…", () => publishPage(eventId, path, next), "Gepubliceerd: de pagina staat live.")) {
          setIsPublished(true);
        }
      }}
      renderHeaderActions={({ state }) => (
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
          {status.kind !== "idle" && <span style={{ color: statusColor }}>{status.text}</span>}
          <Link
            href={`/paginabouwer/${eventId}`}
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
            ← Alle pagina&apos;s
          </Link>
          <a href={siteUrl} target="_blank" rel="noreferrer" style={{ color: "#555" }}>
            Bekijk site
          </a>
          {isPublished && (
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm("Pagina offline halen? Je concept blijft bewaard.")) return;
                if (await run("Offline halen…", () => unpublishPage(eventId, path), "Offline gehaald."))
                  setIsPublished(false);
              }}
              style={{
                padding: "6px 10px",
                borderRadius: 6,
                border: "1px solid #d4d4d4",
                background: "#fff",
                cursor: "pointer",
              }}
            >
              Offline halen
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              run("Opslaan…", () => savePageDraft(eventId, path, state.data), "Concept opgeslagen (nog niet live).")
            }
            style={{
              padding: "6px 10px",
              borderRadius: 6,
              border: "1px solid #d4d4d4",
              background: "#fff",
              cursor: "pointer",
            }}
          >
            Concept opslaan
          </button>
          <button
            type="button"
            onClick={async () => {
              if (
                await run(
                  "Publiceren…",
                  () => publishPage(eventId, path, state.data),
                  "Gepubliceerd: de pagina staat live.",
                )
              ) {
                setIsPublished(true);
              }
            }}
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
            Publiceren
          </button>
        </div>
      )}
    />
  );
}
