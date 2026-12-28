/**
 * The schema as PowerSync's own objects, for opening the database. In its own entry
 * (`@planner/data/powersync-schema`) because it's the only code here that loads
 * `@powersync/common`, pinned to the desktop plugin's version (2.0.0). An app on another
 * version of PowerSync builds the same from `TABLES` and `LOCAL_TABLES`.
 */
import { Schema, Table, column } from "@powersync/common";
import { type ColumnType, LOCAL_TABLES, TABLES } from "./schema";

const columnsOf = (cols: Record<string, ColumnType>) =>
  Object.fromEntries(Object.entries(cols).map(([name, type]) => [name, column[type]]));

export const schema = new Schema({
  ...Object.fromEntries(Object.entries(TABLES).map(([name, cols]) => [name, new Table(columnsOf(cols))])),
  ...Object.fromEntries(Object.entries(LOCAL_TABLES).map(([name, cols]) => [name, new Table(columnsOf(cols), { localOnly: true })])),
});
