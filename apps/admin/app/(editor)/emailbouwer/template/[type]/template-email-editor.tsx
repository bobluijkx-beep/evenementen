"use client";

import type { Data } from "@puckeditor/core";
import { EmailEditor } from "../../email-editor";
import { saveEmailTemplateDesign } from "../../actions";

export function TemplateEmailEditor(props: {
  eventId: string;
  type: string;
  title: string;
  backHref: string;
  initialData: Data;
  defaultAccent: string;
}) {
  return (
    <EmailEditor
      title={props.title}
      backHref={props.backHref}
      initialData={props.initialData}
      defaultAccent={props.defaultAccent}
      onSave={(data) => saveEmailTemplateDesign(props.eventId, props.type, data)}
    />
  );
}
