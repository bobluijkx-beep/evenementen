-- Voorspelling & bakkersbestelling: alleen nieuwe tabellen, bestaande tabellen blijven ongemoeid.

-- CreateTable
CREATE TABLE "forecast_configs" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "settings" JSONB NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "forecast_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forecast_order_moments" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "delivery" TEXT NOT NULL,
    "isFinal" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT NOT NULL DEFAULT '',
    "snapshotTakenAt" TIMESTAMP(3),
    "orderedAt" TIMESTAMP(3),
    "orderedBy" TEXT,
    "orderedQuantities" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "forecast_order_moments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forecast_snapshots" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "momentId" TEXT,
    "asOf" TIMESTAMP(3) NOT NULL,
    "data" JSONB NOT NULL,
    "createdBy" TEXT,
    "seenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forecast_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weather_observations" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "hourStart" TIMESTAMP(3) NOT NULL,
    "temperatureC" DOUBLE PRECISION,
    "precipitation" TEXT,
    "windBft" INTEGER,
    "note" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "weather_observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forecast_references" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "eventId" TEXT,
    "label" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forecast_references_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "forecast_configs_eventId_key" ON "forecast_configs"("eventId");

-- CreateIndex
CREATE INDEX "forecast_order_moments_eventId_scheduledAt_idx" ON "forecast_order_moments"("eventId", "scheduledAt");

-- CreateIndex
CREATE INDEX "forecast_snapshots_eventId_createdAt_idx" ON "forecast_snapshots"("eventId", "createdAt");

-- CreateIndex
CREATE INDEX "forecast_snapshots_momentId_idx" ON "forecast_snapshots"("momentId");

-- CreateIndex
CREATE UNIQUE INDEX "weather_observations_eventId_hourStart_key" ON "weather_observations"("eventId", "hourStart");

-- CreateIndex
CREATE INDEX "forecast_references_organizationId_idx" ON "forecast_references"("organizationId");

-- AddForeignKey
ALTER TABLE "forecast_configs" ADD CONSTRAINT "forecast_configs_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forecast_order_moments" ADD CONSTRAINT "forecast_order_moments_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forecast_snapshots" ADD CONSTRAINT "forecast_snapshots_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forecast_snapshots" ADD CONSTRAINT "forecast_snapshots_momentId_fkey" FOREIGN KEY ("momentId") REFERENCES "forecast_order_moments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weather_observations" ADD CONSTRAINT "weather_observations_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forecast_references" ADD CONSTRAINT "forecast_references_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forecast_references" ADD CONSTRAINT "forecast_references_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Tabellen in het public-schema zonder policies: niet bereikbaar via de Supabase-API (zelfde als de rest).
ALTER TABLE "forecast_configs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "forecast_order_moments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "forecast_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "weather_observations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "forecast_references" ENABLE ROW LEVEL SECURITY;
