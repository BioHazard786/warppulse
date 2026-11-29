import { fieldErrors } from "./form-errors";
import { maintenanceInput } from "./maintenance-schema";

export interface MaintenanceFormState {
  endsAt: string;
  monitorIds: string[];
  repeat: "daily" | "none" | "weekly";
  startsAt: string;
  title: string;
}

export const emptyMaintenance = (): MaintenanceFormState => ({
  endsAt: "",
  monitorIds: [],
  repeat: "none",
  startsAt: "",
  title: "",
});

/** datetime-local values are in the browser's time zone; Date turns them into absolute instants. */
export const toMaintenanceInput = (f: MaintenanceFormState) => ({
  ...f,
  endsAt: new Date(f.endsAt).getTime(),
  startsAt: new Date(f.startsAt).getTime(),
});

export const maintenanceErrors = (f: MaintenanceFormState) =>
  fieldErrors(maintenanceInput.safeParse(toMaintenanceInput(f)));
