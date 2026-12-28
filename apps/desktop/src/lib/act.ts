/** `act` / `actOk` (@planner/app) with this app's toasts: how every screen runs a repository action. */
import { createActions } from "@planner/app";
import { toast } from "@/components/ui/toast";

export const { act, actOk } = createActions((text) => void toast(text));
