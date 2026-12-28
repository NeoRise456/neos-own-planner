/**
 * This app's account: @planner/app's steps, on the Rust side. Screens read `useAccount()`
 * (@planner/app) and call the `account.*` actions; the session token never reaches the webview.
 */
import { createAccount } from "@planner/app";
import { rustBackend } from "./account-backend";

export const account = createAccount(rustBackend);
