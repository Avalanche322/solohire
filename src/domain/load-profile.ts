import "server-only";

import { db } from "@/db/client";

import { EMPTY_PROFILE, profileSchema, type ProfileData } from "./profile";

export async function loadProfile(): Promise<ProfileData> {
  const row = await db.profile.findUnique({ where: { id: 1 } });
  return row ? profileSchema.parse(row.data) : EMPTY_PROFILE;
}
