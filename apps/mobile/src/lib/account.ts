/**
 * This app's account: @planner/app's steps, on the phone's backend. Screens read `useAccount()`
 * (@planner/app) and call the `account.*` actions; the session token never leaves the backend.
 */
import { createAccount } from "@planner/app";
import { phoneBackend } from "@/data/account-backend";

export const account = createAccount(phoneBackend);
