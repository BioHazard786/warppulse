// Client-safe validation for maintenance windows.
import { z } from "zod";

const DAY = 86_400_000;
export const REPEAT_PERIOD: Record<string, number> = {
  daily: DAY,
  weekly: 7 * DAY,
};

const instant = z.number({ error: "Pick a date and time" }).int();

export const maintenanceInput = z
  .object({
    endsAt: instant,
    monitorIds: z.array(z.string()).max(500).default([]),
    repeat: z.enum(["none", "daily", "weekly"]).default("none"),
    startsAt: instant,
    title: z.string().trim().min(1, "Title is required").max(200),
  })
  .refine((m) => m.endsAt > m.startsAt, {
    message: "End must be after start",
    path: ["endsAt"],
  })
  .refine(
    (m) =>
      !REPEAT_PERIOD[m.repeat] ||
      m.endsAt - m.startsAt < REPEAT_PERIOD[m.repeat],
    {
      message: "A repeating window must be shorter than its repeat period",
      path: ["endsAt"],
    }
  );
