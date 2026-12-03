import Link from "next/link";
import { prisma } from "@lions/core";
import {
  Card,
  CardContent,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  buttonVariants,
} from "@lions/ui";
import { requireStaffRole } from "@/lib/require-role";
import { DuplicateTemplateButton, RenameTemplateButton } from "./template-name-buttons";
import { DeleteTemplateButton } from "./delete-template-button";

export default async function MailingTemplatesPage() {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);

  const allTemplates = await prisma.mailingTemplate.findMany({
    where: { organizationId: actor.organizationId },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      name: true,
      subject: true,
      updatedAt: true,
      design: true,
      event: { select: { name: true, isVisible: true } },
    },
  });
  // Templates van een inactief evenement (bv. de keuzemail van een afgelopen feest) niet tonen.
  const templates = allTemplates.filter((t) => !t.event || t.event.isVisible);
  const hiddenCount = allTemplates.length - templates.length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Herbruikbare mailing-inhoud, los van een doelgroep — kies &apos;m pas bij het versturen zelf (Doelgroep &amp;
          versturen).
        </p>
        <div className="flex gap-2">
          <Link href="/mailings/templates/new" className={buttonVariants({ size: "sm", variant: "outline" })}>
            + Nieuwe template (HTML)
          </Link>
          <Link href="/emailbouwer/mailing/nieuw" className={buttonVariants({ size: "sm" })}>
            + Nieuwe mailing ontwerpen
          </Link>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Naam</TableHead>
                <TableHead>Onderwerp</TableHead>
                <TableHead>Evenement</TableHead>
                <TableHead>Laatst gewijzigd</TableHead>
                <TableHead>Acties</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {templates.map((t) => (
                <TableRow key={t.id}>
                  <TableCell>
                    {/* Ontworpen in de e-mailbouwer: daar ook bewerken (het HTML-formulier zou het ontwerp loslaten). */}
                    <Link
                      href={t.design ? `/emailbouwer/mailing/${t.id}` : `/mailings/templates/${t.id}`}
                      className="text-primary hover:underline"
                    >
                      {t.name}
                    </Link>
                  </TableCell>
                  <TableCell>{t.subject}</TableCell>
                  <TableCell className="text-muted-foreground">{t.event?.name ?? "Algemeen"}</TableCell>
                  <TableCell>{t.updatedAt.toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam" })}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Link
                        href={t.design ? `/emailbouwer/mailing/${t.id}` : `/mailings/templates/${t.id}`}
                        className={buttonVariants({ size: "sm", variant: "outline" })}
                      >
                        {t.design ? "Bewerken in e-mailbouwer" : "Bewerken (HTML)"}
                      </Link>
                      <DuplicateTemplateButton id={t.id} name={t.name} />
                      <RenameTemplateButton id={t.id} name={t.name} />
                      {actor.role === "ADMIN" && <DeleteTemplateButton id={t.id} name={t.name} />}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {templates.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    Nog geen templates.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {hiddenCount > 0 && (
        <p className="text-xs text-muted-foreground">
          {hiddenCount} template{hiddenCount === 1 ? "" : "s"} van een inactief evenement verborgen. Zet het evenement
          weer op actief om {hiddenCount === 1 ? "deze" : "ze"} te tonen.
        </p>
      )}
    </div>
  );
}
