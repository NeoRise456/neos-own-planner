/** `act` / `actOk` (@planner/app) with this app's messages: how every screen runs a repository action. */
import { createActions } from "@planner/app";
import { showMessage } from "@/ui/snackbar";

export const { act, actOk } = createActions((text) => showMessage(text));
