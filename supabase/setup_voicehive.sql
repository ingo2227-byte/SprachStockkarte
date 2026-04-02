-- VoiceHive Setup (sicherer Start ohne Datenverlust)
-- Diese Datei im Supabase SQL Editor komplett einfügen und ausführen.
-- Sie erstellt die neuen Tabellen und übernimmt vorhandene Daten aus "Volk",
-- ohne die alte Tabelle zu löschen.

BEGIN;

-- Standard-Demo-Imker anlegen (passt zur .env.example)
CREATE TABLE IF NOT EXISTS "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "displayName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'User_email_key') THEN
    CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
  END IF;
END $$;

INSERT INTO "User" ("id", "email", "displayName", "createdAt", "updatedAt")
VALUES ('dev-local-user', 'demo@voicehive.local', 'VoiceHive Demo', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO UPDATE SET
  "email" = EXCLUDED."email",
  "displayName" = EXCLUDED."displayName",
  "updatedAt" = CURRENT_TIMESTAMP;

CREATE TABLE IF NOT EXISTS "Hive" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Hive_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "HiveNote" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "hiveId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "source" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HiveNote_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Inspection" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "hiveId" TEXT NOT NULL,
    "inspectedAt" TIMESTAMP(3) NOT NULL,
    "broodFrames" INTEGER,
    "honeyFrames" INTEGER,
    "temperament" TEXT,
    "queenSeen" BOOLEAN,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Inspection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "VoiceCapture" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "hiveId" TEXT,
    "rawText" TEXT NOT NULL,
    "parsedJson" JSONB,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VoiceCapture_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'Hive_ownerId_idx') THEN
    CREATE INDEX "Hive_ownerId_idx" ON "Hive"("ownerId");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'HiveNote_ownerId_idx') THEN
    CREATE INDEX "HiveNote_ownerId_idx" ON "HiveNote"("ownerId");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'HiveNote_hiveId_idx') THEN
    CREATE INDEX "HiveNote_hiveId_idx" ON "HiveNote"("hiveId");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'Inspection_ownerId_idx') THEN
    CREATE INDEX "Inspection_ownerId_idx" ON "Inspection"("ownerId");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'Inspection_hiveId_idx') THEN
    CREATE INDEX "Inspection_hiveId_idx" ON "Inspection"("hiveId");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'VoiceCapture_ownerId_idx') THEN
    CREATE INDEX "VoiceCapture_ownerId_idx" ON "VoiceCapture"("ownerId");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'VoiceCapture_hiveId_idx') THEN
    CREATE INDEX "VoiceCapture_hiveId_idx" ON "VoiceCapture"("hiveId");
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'Hive_ownerId_fkey') THEN
    ALTER TABLE "Hive"
      ADD CONSTRAINT "Hive_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'HiveNote_ownerId_fkey') THEN
    ALTER TABLE "HiveNote"
      ADD CONSTRAINT "HiveNote_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'HiveNote_hiveId_fkey') THEN
    ALTER TABLE "HiveNote"
      ADD CONSTRAINT "HiveNote_hiveId_fkey"
      FOREIGN KEY ("hiveId") REFERENCES "Hive"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'Inspection_ownerId_fkey') THEN
    ALTER TABLE "Inspection"
      ADD CONSTRAINT "Inspection_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'Inspection_hiveId_fkey') THEN
    ALTER TABLE "Inspection"
      ADD CONSTRAINT "Inspection_hiveId_fkey"
      FOREIGN KEY ("hiveId") REFERENCES "Hive"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'VoiceCapture_ownerId_fkey') THEN
    ALTER TABLE "VoiceCapture"
      ADD CONSTRAINT "VoiceCapture_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'VoiceCapture_hiveId_fkey') THEN
    ALTER TABLE "VoiceCapture"
      ADD CONSTRAINT "VoiceCapture_hiveId_fkey"
      FOREIGN KEY ("hiveId") REFERENCES "Hive"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Vorhandene Daten aus der alten Tabelle "Volk" übernehmen,
-- aber nur, wenn diese Tabelle existiert.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'Volk'
  ) THEN
    INSERT INTO "Hive" ("id", "ownerId", "name", "location", "createdAt", "updatedAt")
    SELECT
      v."id",
      'dev-local-user',
      v."name",
      v."stand",
      COALESCE(v."createdAt", CURRENT_TIMESTAMP),
      COALESCE(v."updatedAt", CURRENT_TIMESTAMP)
    FROM "Volk" v
    WHERE NOT EXISTS (
      SELECT 1 FROM "Hive" h WHERE h."id" = v."id"
    );

    INSERT INTO "Inspection" (
      "id", "ownerId", "hiveId", "inspectedAt", "broodFrames", "honeyFrames",
      "temperament", "queenSeen", "notes", "createdAt", "updatedAt"
    )
    SELECT
      'migr-' || v."id",
      'dev-local-user',
      v."id",
      COALESCE(v."letzteDurchsicht", CURRENT_TIMESTAMP),
      v."brutwaben",
      v."futterwaben",
      v."verhalten",
      v."koeniginGesehen",
      v."notiz",
      COALESCE(v."createdAt", CURRENT_TIMESTAMP),
      COALESCE(v."updatedAt", CURRENT_TIMESTAMP)
    FROM "Volk" v
    WHERE NOT EXISTS (
      SELECT 1 FROM "Inspection" i WHERE i."id" = 'migr-' || v."id"
    );

    INSERT INTO "HiveNote" (
      "id", "ownerId", "hiveId", "text", "source", "createdAt", "updatedAt"
    )
    SELECT
      'note-' || v."id",
      'dev-local-user',
      v."id",
      v."notiz",
      'migration',
      COALESCE(v."createdAt", CURRENT_TIMESTAMP),
      COALESCE(v."updatedAt", CURRENT_TIMESTAMP)
    FROM "Volk" v
    WHERE v."notiz" IS NOT NULL
      AND btrim(v."notiz") <> ''
      AND NOT EXISTS (
        SELECT 1 FROM "HiveNote" n WHERE n."id" = 'note-' || v."id"
      );
  END IF;
END $$;

COMMIT;
