import type { Source } from "@/generated/prisma/enums";

import { djinni } from "./djinni";
import { dou } from "./dou";
import { indeed } from "./indeed";
import { linkedin } from "./linkedin";
import { localSource } from "./local";
import type { JobSource } from "./types";

export type SearchableSource = Exclude<Source, "MANUAL">;

/** A site read only on this computer is there when src/sources/local/ has one. */
export const SOURCES: Partial<Record<SearchableSource, JobSource>> = { DOU: dou, DJINNI: djinni, LINKEDIN: linkedin, INDEED: indeed, ...(localSource && { LOCAL: localSource }) };
