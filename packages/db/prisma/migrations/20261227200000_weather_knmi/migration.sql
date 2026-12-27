-- Alleen nieuwe, optionele kolommen op de (eigen) weertabel van de voorspelling.
ALTER TABLE "weather_observations" ADD COLUMN "precipitationMm" DOUBLE PRECISION;
ALTER TABLE "weather_observations" ADD COLUMN "sunshineMin" INTEGER;
ALTER TABLE "weather_observations" ADD COLUMN "cloudOctas" INTEGER;
ALTER TABLE "weather_observations" ADD COLUMN "source" TEXT;
