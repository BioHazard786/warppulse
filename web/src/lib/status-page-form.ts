import { fieldErrors } from "./form-errors";
import { statusPageInput } from "./status-page-schema";
import type { StatusPageInput } from "./status-page-schema";

export interface StatusPageFormState {
  accentColor: string;
  components: { displayName: string; groupName: string; monitorId: string }[];
  description: string;
  domain: string;
  logoUrl: string;
  passcode: string;
  passcodeMode: "keep" | "remove" | "set";
  slug: string;
  title: string;
}

export interface StatusPageInitial {
  accentColor: string | null;
  components: {
    displayName: string | null;
    groupName: string | null;
    monitorId: string;
  }[];
  description: string | null;
  domain: string | null;
  hasPasscode: boolean;
  logoUrl: string | null;
  slug: string;
  title: string;
}

export const emptyStatusPage = (): StatusPageFormState => ({
  accentColor: "",
  components: [],
  description: "",
  domain: "",
  logoUrl: "",
  passcode: "",
  passcodeMode: "remove",
  slug: "",
  title: "",
});

export const formFromStatusPage = (
  p: StatusPageInitial
): StatusPageFormState => ({
  accentColor: p.accentColor ?? "",
  components: p.components.map((c) => ({
    displayName: c.displayName ?? "",
    groupName: c.groupName ?? "",
    monitorId: c.monitorId,
  })),
  description: p.description ?? "",
  domain: p.domain ?? "",
  logoUrl: p.logoUrl ?? "",
  passcode: "",
  passcodeMode: p.hasPasscode ? "keep" : "remove",
  slug: p.slug,
  title: p.title,
});

export const toStatusPageInput = ({
  passcode,
  passcodeMode,
  ...rest
}: StatusPageFormState): StatusPageInput => ({
  ...rest,
  passcode: { keep: undefined, remove: "", set: passcode }[passcodeMode],
});

export const statusPageErrors = (f: StatusPageFormState) => {
  const errors = fieldErrors(statusPageInput.safeParse(toStatusPageInput(f)));
  // The schema reads "" as "remove the passcode", which is not what "set" means.
  if (f.passcodeMode === "set" && f.passcode === "") {
    return {
      ...errors,
      fields: { ...errors?.fields, passcode: "At least 4 characters" },
    };
  }
  return errors;
};
