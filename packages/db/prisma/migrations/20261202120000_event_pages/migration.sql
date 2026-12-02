-- CreateTable
CREATE TABLE "event_pages" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "path" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL DEFAULT 'Startpagina',
    "draftData" JSONB NOT NULL,
    "publishedData" JSONB,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_pages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "event_pages_eventId_path_key" ON "event_pages"("eventId", "path");

-- AddForeignKey
ALTER TABLE "event_pages" ADD CONSTRAINT "event_pages_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
