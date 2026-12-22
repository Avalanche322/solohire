import "@/ai/import-profile";
import "@/ai/score";
import "@/ai/write";
import "@/ai/revise";
import { recoverJobs } from "@/jobs/queue";
import { startScheduler } from "@/jobs/scheduler";
import { groupAll } from "@/sources/groups";
import { fillLanguages, fillMentions, fillTitleWords } from "@/sources/save";

export async function start() {
  try {
    await recoverJobs();
    startScheduler();
    void fillTitleWords().catch((error: unknown) => console.error("[titles]", error instanceof Error ? error.message : error));
    void groupAll().catch((error: unknown) => console.error("[groups]", error instanceof Error ? error.message : error));
    void fillLanguages().catch((error: unknown) => console.error("[languages]", error instanceof Error ? error.message : error));
    void fillMentions().catch((error: unknown) => console.error("[left out]", error instanceof Error ? error.message : error));
  } catch (error) {
    console.error("The database can't be reached. Start it with `npm run db:up`, then restart the app.", error instanceof Error ? error.message : error);
  }
}
