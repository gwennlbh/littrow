import { IDBPTransaction } from "idb"
import * as idb from "idb"
import { DatabaseSchema, TableNames } from "./schema"
import { SchemaToIDB } from "./littrow"

export type Migration<S extends DatabaseSchema> = {
  oldVersion: number
  do: (
    tx: IDBPTransaction<
      SchemaToIDB<S>,
      idb.StoreNames<SchemaToIDB<S>>[],
      "versionchange"
    >,
  ) => Promise<void>
}
