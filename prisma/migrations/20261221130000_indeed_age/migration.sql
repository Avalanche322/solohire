-- Indeed gets its own age: its postings reach TheirStack days late, so it looks 3 days further back.
ALTER TABLE "saved_searches" ADD COLUMN "indeedMaxAgeHours" INTEGER;
UPDATE "saved_searches" SET "indeedMaxAgeHours" = LEAST("maxAgeHours" + 72, 720) WHERE "maxAgeHours" IS NOT NULL;
