import { describe, expect, it } from "vitest";

import {
  emptyStatusPage,
  statusPageErrors,
  toStatusPageInput,
} from "./status-page-form";

const form = (patch: Partial<ReturnType<typeof emptyStatusPage>>) => ({
  ...emptyStatusPage(),
  slug: "acme",
  title: "Acme",
  ...patch,
});

describe(toStatusPageInput, () => {
  it("turns the passcode choice into keep, remove or set", () => {
    const passcode = (patch: Parameters<typeof form>[0]) =>
      toStatusPageInput(form(patch)).passcode;
    expect(passcode({ passcodeMode: "keep" })).toBeUndefined();
    expect(passcode({ passcode: "old", passcodeMode: "remove" })).toBe("");
    expect(passcode({ passcode: "secret", passcodeMode: "set" })).toBe(
      "secret"
    );
  });
});

describe(statusPageErrors, () => {
  it("accepts a minimal page", () => {
    expect(statusPageErrors(form({}))).toBeUndefined();
  });

  it("puts each message on its own field", () => {
    expect(
      statusPageErrors(
        form({
          accentColor: "red",
          components: [
            { displayName: "x".repeat(101), groupName: "", monitorId: "m" },
          ],
          domain: "https://x.com",
          slug: "Bad Slug",
          title: "",
        })
      )?.fields
    ).toMatchObject({
      accentColor: "Use a hex colour like #2563eb",
      "components[0].displayName": expect.any(String),
      domain: "Enter a bare host name like status.example.com",
      slug: "Lowercase letters, digits and dashes",
      title: "Title is required",
    });
  });

  it("does not let an empty passcode silently make the page public", () => {
    expect(
      statusPageErrors(form({ passcodeMode: "set" }))?.fields
    ).toStrictEqual({ passcode: "At least 4 characters" });
  });
});
