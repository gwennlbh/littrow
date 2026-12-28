import * as idb from "idb"
import { IDBPTransaction } from "idb"
import { SchemaToIDB } from "./littrow"
import { DatabaseSchema } from "./schema"

/**
 * A database migration. `oldVersion` is the lowest database version to which
 * this migration applies. Migrations run in ascending order when upgrading
 * from that version. Fresh databases are initialized from the schema without
 * running migrations.
 *
 * `do` is declared as a method (not a function property) so that TypeScript
 * uses bivariant parameter checking. This defers instantiation of
 * `SchemaToIDB<S>` during assignability checks, avoiding TS2589 when
 * annotating `Migration<Schema>[]` for large schemas.
 */
export interface Migration<S extends DatabaseSchema> {
  oldVersion: number
  do(
    tx: IDBPTransaction<
      SchemaToIDB<S>,
      idb.StoreNames<SchemaToIDB<S>>[],
      "versionchange"
    >,
  ): Promise<void>
}
