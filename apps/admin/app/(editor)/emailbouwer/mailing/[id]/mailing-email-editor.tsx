"use client";

import type { Data } from "@puckeditor/core";
import { EmailEditor } from "../../email-editor";
import { saveMailingDesign } from "../../actions";

export function MailingEmailEditor(props: {
  templateId: string;
  title: string;
  initialData: Data;
  defaultAccent: string;
}) {
  return (
    <EmailEditor
      title={props.title}
      backHref="/mailings/templates"
      initialData={props.initialData}
      defaultAccent={props.defaultAccent}
      onSave={(data) => saveMailingDesign(props.templateId, data)}
    />
  );
}
