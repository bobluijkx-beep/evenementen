"use client";

/* Invoervelden voor klantgegevens die zichzelf netjes opmaken bij het verlaten van het veld (zelfde regels als de
 * server, zie @lions/core/utils/customer-format): naam met hoofdletters (tussenvoegsels klein), e-mail in kleine
 * letters met controle op het formaat en een suggestie bij een tikfout, telefoon als 10 cijfers zonder streepjes. */

import { useRef, useState } from "react";
import { Input } from "@lions/ui";
import {
  formatDutchName,
  isValidEmail,
  normalizeCustomerPhone,
  normalizeEmail,
  suggestEmailFix,
} from "@lions/core/utils/customer-format";

type Base = { id: string; name: string; required?: boolean; defaultValue?: string; className?: string };

export function NameInput({ id, name, required, defaultValue = "", className }: Base) {
  const [value, setValue] = useState(defaultValue);
  return (
    <Input
      id={id}
      name={name}
      type="text"
      autoComplete="name"
      autoCapitalize="words"
      required={required}
      maxLength={100}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => setValue(formatDutchName(value))}
      className={className}
    />
  );
}

const hint = "mt-1 text-xs";

export function EmailInput({ id, name, required, defaultValue = "", className }: Base) {
  const [value, setValue] = useState(defaultValue);
  const [touched, setTouched] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const invalid = touched && value !== "" && !isValidEmail(value);
  const suggestion = touched && !invalid ? suggestEmailFix(value) : null;
  const check = (v: string) =>
    ref.current?.setCustomValidity(
      v && !isValidEmail(v) ? "Vul een geldig e-mailadres in, bijvoorbeeld naam@voorbeeld.nl." : "",
    );
  return (
    <div>
      <Input
        ref={ref}
        id={id}
        name={name}
        type="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        required={required}
        maxLength={200}
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(e) => {
          setValue(e.target.value);
          check(normalizeEmail(e.target.value));
        }}
        onBlur={() => {
          const v = normalizeEmail(value);
          setValue(v);
          setTouched(true);
          check(v);
        }}
        className={className}
      />
      {invalid && (
        <p className={`${hint} text-destructive`}>Vul een geldig e-mailadres in, bijvoorbeeld naam@voorbeeld.nl.</p>
      )}
      {suggestion && (
        <p className={`${hint} text-muted-foreground`}>
          Bedoel je{" "}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => {
              setValue(suggestion);
              check(suggestion);
            }}
          >
            {suggestion}
          </button>
          ?
        </p>
      )}
    </div>
  );
}

export function PhoneInput({ id, name, required, defaultValue = "", className }: Base) {
  const [value, setValue] = useState(defaultValue);
  const [touched, setTouched] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const invalid = touched && value !== "" && !normalizeCustomerPhone(value);
  const message =
    "Vul 10 cijfers in die beginnen met 0, bijvoorbeeld 0612345678 (een buitenlands nummer met + en de landcode).";
  const check = (v: string) => ref.current?.setCustomValidity(v && !normalizeCustomerPhone(v) ? message : "");
  return (
    <div>
      <Input
        ref={ref}
        id={id}
        name={name}
        type="tel"
        autoComplete="tel"
        inputMode="tel"
        placeholder="0612345678"
        required={required}
        maxLength={20}
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(e) => {
          // Alleen cijfers (en + voor +31); geen streepjes of spaties.
          const v = e.target.value.replace(/[^\d+]/g, "");
          setValue(v);
          check(v);
        }}
        onBlur={() => {
          const n = normalizeCustomerPhone(value);
          if (n) setValue(n);
          setTouched(true);
          check(n ?? value);
        }}
        className={className}
      />
      {invalid && <p className={`${hint} text-destructive`}>{message}</p>}
    </div>
  );
}
