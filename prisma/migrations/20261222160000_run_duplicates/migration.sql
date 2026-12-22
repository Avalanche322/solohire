-- How many of a run's new postings were copies of one already here; null for runs before this.
ALTER TABLE "source_runs" ADD COLUMN "duplicates" INTEGER;
