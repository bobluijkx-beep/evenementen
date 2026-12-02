import Link from "next/link";
import { Card, CardContent, Badge } from "@lions/ui";

interface GridProduct {
  id: string;
  name: string;
  priceCents: number;
  imageUrl: string | null;
  totalStock: number;
  reservedStock: number;
  soldStock: number;
  /** Bv. "Elke 5e €0,75 korting" als het product in een kortingsgroep zit. */
  discountLabel?: string | null;
}

export function ProductGrid({ products, basePath }: { products: GridProduct[]; basePath: string }) {
  return (
    <div className="flex flex-wrap justify-center gap-4">
      {products.map((product) => {
        const available = product.totalStock - product.reservedStock - product.soldStock;
        return (
          <Link
            className="w-[calc(50%-0.5rem)] sm:w-[calc(33.333%-0.667rem)] lg:w-[calc(25%-0.75rem)]"
            key={product.id}
            href={`${basePath}/producten/${product.id}`}
          >
            <Card className="h-full gap-0 overflow-hidden p-0">
              <div className="aspect-square w-full bg-muted">
                {product.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={product.imageUrl} alt="" className="size-full object-cover" />
                ) : (
                  <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
                    Geen foto
                  </div>
                )}
              </div>
              <CardContent className="flex flex-col gap-1 p-3">
                <p className="text-sm font-medium">{product.name}</p>
                <p className="text-sm text-muted-foreground">
                  €{(product.priceCents / 100).toFixed(2).replace(".", ",")}
                </p>
                {product.discountLabel && (
                  <span className="w-fit rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
                    Korting: {product.discountLabel}
                  </span>
                )}
                {available <= 0 && (
                  <Badge variant="secondary" className="w-fit">
                    Uitverkocht
                  </Badge>
                )}
              </CardContent>
            </Card>
          </Link>
        );
      })}
    </div>
  );
}
