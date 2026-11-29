import { describe, expect, it } from "vitest";

import { emptyMaintenance, maintenanceErrors } from "./maintenance-form";

const form = (patch: Partial<ReturnType<typeof emptyMaintenance>>) => ({
  ...emptyMaintenance(),
  endsAt: "2026-12-01T12:00",
  startsAt: "2026-12-01T10:00",
  title: "Upgrade",
  ...patch,
});

describe(maintenanceErrors, () => {
  it("accepts a valid window", () => {
    expect(maintenanceErrors(form({}))).toBeUndefined();
  });

  it("asks for missing dates on the field itself", () => {
    expect(
      maintenanceErrors(form({ endsAt: "", startsAt: "", title: "" }))?.fields
    ).toStrictEqual({
      endsAt: "Pick a date and time",
      startsAt: "Pick a date and time",
      title: "Title is required",
    });
  });

  it("checks the window against its start and its repeat", () => {
    expect(
      maintenanceErrors(form({ endsAt: "2026-12-01T09:00" }))?.fields
    ).toStrictEqual({ endsAt: "End must be after start" });
    expect(
      maintenanceErrors(form({ endsAt: "2026-12-03T10:00", repeat: "daily" }))
        ?.fields
    ).toHaveProperty("endsAt");
  });
});
