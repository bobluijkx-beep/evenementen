/* Exacte breuken (BigInt) voor de voorspelling: 0,1 + 0,2 is hier echt 0,3. Er wordt pas aan het eind
 * afgerond (ceil), zodat bv. 474 + 764,4 = 1238,4 → 1239 en niet 1238,999… → 1239 of 1239,000…1 → 1240. */

function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

export class Q {
  readonly n: bigint;
  readonly d: bigint;

  constructor(n: bigint, d: bigint = 1n) {
    if (d === 0n) throw new Error("Deling door nul");
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcd(n, d) || 1n;
    this.n = n / g;
    this.d = d / g;
  }

  static readonly ZERO = new Q(0n);
  static readonly ONE = new Q(1n);

  /** Geheel getal (aantallen stuks). */
  static int(value: number): Q {
    if (!Number.isInteger(value)) throw new Error(`Geen geheel getal: ${value}`);
    return new Q(BigInt(value));
  }

  /** Decimale tekst zoals een beheerder die invult: "1,40", "1.4", "62,5", "474". Null bij ongeldige invoer. */
  static parse(text: string | number | null | undefined): Q | null {
    if (text === null || text === undefined) return null;
    const raw = String(text).trim().replace(",", ".");
    const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(raw);
    if (!match) return null;
    const [, minus, whole, frac = ""] = match;
    const value = new Q(BigInt(whole + frac), 10n ** BigInt(frac.length));
    return minus ? value.neg() : value;
  }

  add(o: Q): Q {
    return new Q(this.n * o.d + o.n * this.d, this.d * o.d);
  }
  sub(o: Q): Q {
    return new Q(this.n * o.d - o.n * this.d, this.d * o.d);
  }
  mul(o: Q): Q {
    return new Q(this.n * o.n, this.d * o.d);
  }
  div(o: Q): Q {
    if (o.n === 0n) throw new Error("Deling door nul");
    return new Q(this.n * o.d, this.d * o.n);
  }
  neg(): Q {
    return new Q(-this.n, this.d);
  }
  cmp(o: Q): number {
    const diff = this.n * o.d - o.n * this.d;
    return diff === 0n ? 0 : diff > 0n ? 1 : -1;
  }
  isZero(): boolean {
    return this.n === 0n;
  }
  isPositive(): boolean {
    return this.n > 0n;
  }
  max(o: Q): Q {
    return this.cmp(o) >= 0 ? this : o;
  }
  min(o: Q): Q {
    return this.cmp(o) <= 0 ? this : o;
  }

  /** Naar boven afronden op een geheel getal. */
  ceil(): number {
    const q = this.n / this.d; // BigInt-deling rondt richting nul af
    const exact = q * this.d === this.n;
    return Number(exact || this.n < 0n ? q : q + 1n);
  }

  /** Naar beneden afronden op een geheel getal. */
  floor(): number {
    return -this.neg().ceil();
  }

  /** Afronden op een geheel getal (half naar boven). */
  round(): number {
    return this.add(new Q(1n, 2n)).floor();
  }

  /** Alleen voor weergave (nooit verder mee rekenen). */
  toNumber(): number {
    return Number(this.n) / Number(this.d);
  }

  /** Voor opslag in een momentopname: "n/d". */
  toString(): string {
    return this.d === 1n ? String(this.n) : `${this.n}/${this.d}`;
  }
}

/** Naar boven afronden op een veelvoud van de verpakkingseenheid (≥ 1). 0 blijft 0. */
export function ceilToPack(value: Q, packSize: number): number {
  const pack = Math.max(1, Math.floor(packSize));
  if (!value.isPositive()) return 0;
  return value.div(Q.int(pack)).ceil() * pack;
}
