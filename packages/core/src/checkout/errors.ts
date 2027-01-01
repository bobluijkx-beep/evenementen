export class InsufficientStockError extends Error {
  constructor(public ticketTypeId: string) {
    super("Niet genoeg voorraad meer voor deze ticketsoort.");
    this.name = "InsufficientStockError";
  }
}

export class EventCancelledError extends Error {
  constructor() {
    super("Dit evenement is geannuleerd.");
    this.name = "EventCancelledError";
  }
}

export class InvalidDonationAmountError extends Error {
  constructor(public productId: string) {
    super("Ongeldig donatiebedrag (moet minimaal €2,50 zijn).");
    this.name = "InvalidDonationAmountError";
  }
}

/** Online bestellen is gesloten (Event.onlineOrdersCloseAt is verstreken). */
export class OnlineOrdersClosedError extends Error {
  constructor() {
    super("Online bestellen is gesloten.");
    this.name = "OnlineOrdersClosedError";
  }
}

/** Het bestelbedrag (producten, zonder donaties en bezorgkosten) is lager dan Event.minOrderCents. */
export class MinimumOrderError extends Error {
  constructor(public minOrderCents: number) {
    super("Het minimale bestelbedrag is niet gehaald.");
    this.name = "MinimumOrderError";
  }
}

/** Bezorgen gekozen voor een postcode buiten het bezorggebied van het evenement. */
export class DeliveryAreaError extends Error {
  constructor() {
    super("Op deze postcode wordt niet bezorgd.");
    this.name = "DeliveryAreaError";
  }
}

/** Afhalen met tijdslots: geen (geldig) tijdslot gekozen, of het gekozen tijdslot is inmiddels vol. */
export class PickupSlotUnavailableError extends Error {
  constructor() {
    super("Het gekozen afhaaltijdslot is niet (meer) beschikbaar.");
    this.name = "PickupSlotUnavailableError";
  }
}
