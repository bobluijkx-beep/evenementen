"use client";

import { useEffect, useState } from "react";
import { useActionState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  Textarea,
} from "@lions/ui";
import { HtmlEditor } from "../content/emails/html-editor";
import { ImageInput } from "@/lib/image-input";
import { updateProduct, deleteProduct, type ProductActionState } from "./actions";

const initialState: ProductActionState = {};

interface Product {
  id: string;
  kind: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  priceCents: number;
  costPriceCents: number | null;
  infoTitle: string | null;
  infoText: string | null;
  totalStock: number;
  reservedStock: number;
  soldStock: number;
  donationPresetsCents: number[];
  isActive: boolean;
  availableOnline: boolean;
  availableInStall: boolean;
  eventName: string;
}

const KIND_LABEL: Record<string, string> = { TICKET: "Ticket", MERCHANDISE: "Product", DONATION: "Donatie" };
const euro = (cents: number) => `€${(cents / 100).toFixed(2).replace(".", ",")}`;

function PencilIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4"
      aria-hidden="true"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

/** Eén product als compacte regel (foto, naam, prijs, voorraad) met een potlood-knop die een groot
 * bewerkvenster opent met alle instellingen, overzichtelijk in blokken. */
export function ProductRowForm({
  product,
  selected,
  onToggleSelect,
}: {
  product: Product;
  /** Alleen meegegeven door ProductsList (products-list.tsx), dat de selectievakjes-werkbalk
   * erboven rendert. */
  selected?: boolean;
  onToggleSelect?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const isDonation = product.kind === "DONATION";

  return (
    <Card>
      <CardContent className="flex items-center gap-4 py-3">
        {onToggleSelect && (
          <input
            type="checkbox"
            checked={selected ?? false}
            onChange={onToggleSelect}
            className="size-4 shrink-0 rounded border-input"
            aria-label={`Selecteer ${product.name}`}
          />
        )}
        <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-input bg-muted">
          {product.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={product.imageUrl} alt="" className="size-full object-cover" />
          ) : (
            <span className="text-[10px] text-muted-foreground">geen foto</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{product.name}</p>
          <p className="text-xs text-muted-foreground">
            {KIND_LABEL[product.kind] ?? product.kind}
            {!isDonation && (
              <>
                {" · "}
                {euro(product.priceCents)}
                {product.costPriceCents !== null && ` (kostprijs ${euro(product.costPriceCents)})`}
                {" · "}
                {product.soldStock} verkocht, {product.totalStock - product.reservedStock - product.soldStock} van{" "}
                {product.totalStock} beschikbaar
              </>
            )}
          </p>
        </div>
        <Badge variant="outline" className="hidden sm:inline-flex">
          {product.eventName}
        </Badge>
        {product.isActive && !product.availableOnline && <Badge variant="outline">Alleen kraam</Badge>}
        {product.isActive && !product.availableInStall && product.kind === "MERCHANDISE" && (
          <Badge variant="outline">Alleen webshop</Badge>
        )}
        {!product.isActive && <Badge variant="secondary">Inactief</Badge>}
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={() => setOpen(true)}
          aria-label={`${product.name} bewerken`}
          title="Bewerken"
        >
          <PencilIcon />
        </Button>
      </CardContent>
      {/* Pas mounten bij openen: elk keer een vers formulier met de actuele waarden. */}
      {open && <ProductEditDialog product={product} onClose={() => setOpen(false)} />}
    </Card>
  );
}

function ProductEditDialog({ product, onClose }: { product: Product; onClose: () => void }) {
  const [updateState, updateAction, updatePending] = useActionState(updateProduct, initialState);
  const [deleteState, deleteAction, deletePending] = useActionState(deleteProduct, initialState);
  const [kind, setKind] = useState(product.kind);
  const [description, setDescription] = useState(product.description ?? "");
  const [imageBusy, setImageBusy] = useState(false);
  const [removeImage, setRemoveImage] = useState(false);
  const [priceEuros, setPriceEuros] = useState((product.priceCents / 100).toFixed(2));
  const [costEuros, setCostEuros] = useState(
    product.costPriceCents !== null ? (product.costPriceCents / 100).toFixed(2) : "",
  );
  const committed = product.reservedStock + product.soldStock;
  const isDonation = kind === "DONATION";
  const presets = [0, 1, 2].map((i) => product.donationPresetsCents[i]);

  // Na succesvol opslaan of verwijderen het venster sluiten.
  useEffect(() => {
    if (updateState.success || deleteState.success) onClose();
  }, [updateState, deleteState, onClose]);

  const price = Number(priceEuros.replace(",", "."));
  const cost = Number(costEuros.replace(",", "."));
  const margin = costEuros.trim() && Number.isFinite(price) && Number.isFinite(cost) ? price - cost : null;

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{product.name} bewerken</DialogTitle>
          <p className="text-xs text-muted-foreground">{product.eventName}</p>
        </DialogHeader>

        <form action={updateAction} className="flex flex-col gap-5">
          <input type="hidden" name="id" value={product.id} />

          <section className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold">Algemeen</h3>
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <div className="flex flex-col gap-1">
                <Label htmlFor={`name-${product.id}`}>Naam</Label>
                <Input id={`name-${product.id}`} type="text" name="name" defaultValue={product.name} required />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`kind-${product.id}`}>Soort</Label>
                <Select
                  id={`kind-${product.id}`}
                  name="kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value)}
                  className="w-40"
                >
                  <option value="TICKET">Ticket</option>
                  <option value="MERCHANDISE">Product</option>
                  <option value="DONATION">Donatie</option>
                </Select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="isActive"
                defaultChecked={product.isActive}
                className="size-4 rounded border-input"
              />
              Actief
            </label>
            <div className="flex flex-wrap gap-4 text-sm">
              <span className="text-muted-foreground">Te koop in:</span>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="availableOnline"
                  defaultChecked={product.availableOnline}
                  className="size-4 rounded border-input"
                />
                Webshop
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="availableInStall"
                  defaultChecked={product.availableInStall}
                  className="size-4 rounded border-input"
                />
                Kraam (kassa)
              </label>
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold">Foto</h3>
            {removeImage ? (
              <p className="text-sm text-muted-foreground">De foto wordt verwijderd bij opslaan.</p>
            ) : (
              <ImageInput
                name="image"
                id={`image-${product.id}`}
                currentUrl={product.imageUrl}
                onBusyChange={setImageBusy}
              />
            )}
            {product.imageUrl && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="removeImage"
                  checked={removeImage}
                  onChange={(e) => setRemoveImage(e.target.checked)}
                  className="size-4 rounded border-input"
                />
                Foto verwijderen
              </label>
            )}
          </section>

          <section className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold">{isDonation ? "Tekst boven de bedragen" : "Omschrijving"}</h3>
            {isDonation ? (
              <>
                <HtmlEditor value={description} onChange={setDescription} rows={4} />
                <input type="hidden" name="description" value={description} />
              </>
            ) : (
              <Textarea
                id={`description-${product.id}`}
                name="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optioneel — wordt getoond op de productpagina"
                rows={3}
              />
            )}
          </section>

          {!isDonation && (
            <section className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold">Infoblok op de productpagina (optioneel)</h3>
              <Input
                id={`infoTitle-${product.id}`}
                name="infoTitle"
                defaultValue={product.infoTitle ?? ""}
                placeholder="Titel, bv. Allergeneninformatie"
              />
              <Textarea
                id={`infoText-${product.id}`}
                name="infoText"
                defaultValue={product.infoText ?? ""}
                placeholder="Tekst, bv. Bevat gluten. Kan sporen van melk bevatten."
                rows={3}
              />
            </section>
          )}

          {isDonation ? (
            <section className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold">Standaardbedragen</h3>
              <div className="flex flex-wrap gap-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="flex flex-col gap-1">
                    <Label htmlFor={`donationPreset${n}Euros-${product.id}`}>Bedrag {n} (€)</Label>
                    <Input
                      id={`donationPreset${n}Euros-${product.id}`}
                      type="number"
                      name={`donationPreset${n}Euros`}
                      defaultValue={presets[n - 1] !== undefined ? (presets[n - 1] / 100).toFixed(2) : undefined}
                      step="0.01"
                      min="2.50"
                      required
                      className="w-28"
                    />
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <section className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold">Prijs en voorraad</h3>
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`priceEuros-${product.id}`}>Verkoopprijs (€)</Label>
                  <Input
                    id={`priceEuros-${product.id}`}
                    type="number"
                    name="priceEuros"
                    value={priceEuros}
                    onChange={(e) => setPriceEuros(e.target.value)}
                    step="0.01"
                    min="0.01"
                    required
                    className="w-32"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`costEuros-${product.id}`}>Kostprijs (€)</Label>
                  <Input
                    id={`costEuros-${product.id}`}
                    type="number"
                    name="costEuros"
                    value={costEuros}
                    onChange={(e) => setCostEuros(e.target.value)}
                    step="0.01"
                    min="0"
                    placeholder="Optioneel"
                    className="w-32"
                  />
                </div>
                {margin !== null && (
                  <p className="pb-2 text-sm text-muted-foreground">
                    Marge per stuk:{" "}
                    <span className="font-medium text-foreground">{euro(Math.round(margin * 100))}</span>
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`totalStock-${product.id}`}>Totale voorraad</Label>
                  <Input
                    id={`totalStock-${product.id}`}
                    type="number"
                    name="totalStock"
                    defaultValue={product.totalStock}
                    min={committed}
                    required
                    className="w-32"
                  />
                </div>
                <p className="pb-2 text-sm text-muted-foreground">
                  {product.soldStock} verkocht, {product.reservedStock} gereserveerd (lopende betalingen) — de voorraad
                  kan niet lager dan {committed}.
                </p>
              </div>
            </section>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
            {updateState.error && <p className="mr-auto text-sm text-destructive">{updateState.error}</p>}
            <Button type="button" variant="outline" onClick={onClose}>
              Annuleren
            </Button>
            <Button type="submit" disabled={updatePending || imageBusy}>
              {updatePending ? "Opslaan…" : imageBusy ? "Foto verkleinen…" : "Opslaan"}
            </Button>
          </div>
        </form>

        {/* Verwijderen kan alleen als het product al op inactief staat (zelfde regel als bestellingen). */}
        {!product.isActive && (
          <form
            action={deleteAction}
            onSubmit={(e) => {
              if (!window.confirm(`Product "${product.name}" definitief verwijderen?`)) e.preventDefault();
            }}
            className="flex items-center gap-3"
          >
            <input type="hidden" name="id" value={product.id} />
            <Button type="submit" variant="destructive" size="sm" disabled={deletePending}>
              {deletePending ? "Bezig…" : "Product verwijderen"}
            </Button>
            {deleteState.error && <p className="text-sm text-destructive">{deleteState.error}</p>}
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
