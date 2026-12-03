"use client";

import { useContext } from "react";
import { InlineText } from "@lions/ui/page-builder/rich-text";
import { EventBasePathContext } from "./event-path-context";

/** Het bericht "online bestellen gesloten" (admin → Evenementen) met dezelfde eenvoudige opmaak als de
 * paginabouwer: [de kraam](#waar-en-wanneer), [contact](/contact) of [website](https://...) wordt een link,
 * **tekst** vet; een enter blijft een nieuwe regel. */
export function ClosedMessage({ text }: { text: string }) {
  const basePath = useContext(EventBasePathContext) ?? "";
  return (
    <>
      {text.split("\n").map((line, i) => (
        <span key={i}>
          {i > 0 && <br />}
          {/* Het bericht staat op elke pagina: een anker (#waar-en-wanneer) verwijst naar een blok op de
              homepage, dus altijd via de homepage (/#anker). */}
          <InlineText line={line.replace(/\]\(#/g, "](/#")} basePath={basePath} />
        </span>
      ))}
    </>
  );
}
