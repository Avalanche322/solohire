"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { dayFrom, today } from "@/applications/status";
import { move, undoLast } from "@/applications/store";
import { db } from "@/db/client";
import { ApplicationStatus } from "@/generated/prisma/enums";

const idSchema = z.string().max(40);
const refresh = () => revalidatePath("/", "layout");

/** From the board: happened today. */
export async function moveTo(id: string, status: ApplicationStatus): Promise<void> {
  await move(idSchema.parse(id), z.enum(ApplicationStatus).parse(status));
  refresh();
}

export type FormState = { ok: boolean; text: string } | null;

export async function moveWithDetails(id: string, _: FormState, form: FormData): Promise<FormState> {
  const status = z.enum(ApplicationStatus).safeParse(form.get("status"));
  const on = dayFrom(String(form.get("on")));
  if (!status.success) return { ok: false, text: "Choose a status." };
  if (!on || String(form.get("on")) > today()) return { ok: false, text: "Choose a day that isn’t in the future." };
  await move(idSchema.parse(id), status.data, { on, note: String(form.get("note") ?? "").trim().slice(0, 1000) });
  refresh();
  return null;
}

export async function undoMove(id: string): Promise<void> {
  await undoLast(idSchema.parse(id));
  refresh();
}

export async function saveReminder(id: string, _: FormState, form: FormData): Promise<FormState> {
  const remindOn = dayFrom(String(form.get("remindOn")));
  if (!remindOn) return { ok: false, text: "Choose a day." };
  await db.application.updateMany({ where: { id: idSchema.parse(id) }, data: { remindOn, remindText: String(form.get("remindText") ?? "").trim().slice(0, 300) } });
  refresh();
  return { ok: true, text: "Saved" };
}

export async function clearReminder(id: string): Promise<void> {
  await db.application.updateMany({ where: { id: idSchema.parse(id) }, data: { remindOn: null, remindText: "" } });
  refresh();
}

/** The posting and its documents stay. */
export async function deleteApplication(id: string): Promise<void> {
  await db.application.deleteMany({ where: { id: idSchema.parse(id) } });
  refresh();
  redirect("/applications");
}
