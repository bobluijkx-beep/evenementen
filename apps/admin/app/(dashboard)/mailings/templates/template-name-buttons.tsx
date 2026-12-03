"use client";

import { useRef } from "react";
import { Button } from "@lions/ui";
import { duplicateTemplate, renameTemplate } from "./actions";

/** Knop die eerst om een naam vraagt en die met het formulier meestuurt (Dupliceren, Naam wijzigen). */
function NamePromptForm({
  id,
  action,
  label,
  question,
  defaultName,
}: {
  id: string;
  action: (formData: FormData) => Promise<void>;
  label: string;
  question: string;
  defaultName: string;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        const name = window.prompt(question, defaultName)?.trim();
        if (!name) {
          e.preventDefault();
          return;
        }
        if (nameRef.current) nameRef.current.value = name;
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input ref={nameRef} type="hidden" name="name" defaultValue={defaultName} />
      <Button type="submit" variant="outline" size="sm">
        {label}
      </Button>
    </form>
  );
}

export function DuplicateTemplateButton({ id, name }: { id: string; name: string }) {
  return (
    <NamePromptForm
      id={id}
      action={duplicateTemplate}
      label="Dupliceren"
      question="Naam van de nieuwe versie (daarna opent de kopie in de e-mailbouwer):"
      defaultName={`${name} (kopie)`}
    />
  );
}

export function RenameTemplateButton({ id, name }: { id: string; name: string }) {
  return (
    <NamePromptForm id={id} action={renameTemplate} label="Naam wijzigen" question="Nieuwe naam:" defaultName={name} />
  );
}
