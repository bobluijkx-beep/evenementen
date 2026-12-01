import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";

// Laadt de gedeelde .env uit de monorepo-root (single source of truth voor lokale
// dev). Op Vercel bestaat dat bestand niet — daar staan de env vars al in
// process.env, en doet dit gewoon niets (dotenv faalt stil als het bestand ontbreekt).
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
config({ path: path.join(rootDir, ".env") });

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: rootDir,
  // Foto-uploads gaan via Server Actions (standaard max. 1 MB). Foto's worden in de browser al
  // verkleind (lib/image-input.tsx), dit is de marge daarboven; Vercel zelf accepteert max. 4,5 MB.
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default nextConfig;
