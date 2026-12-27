import { Indexable } from "./indexes"
import { StandardSchemaV1 } from "./standardschema"
import { Stored, Table } from "./table"

export interface ReactivityAdapter<
  O extends StandardSchemaV1,
  primaryKey extends string,
  index extends string,
> {
  write(table: Table<O, primaryKey, index>, key: Indexable, obj: Stored<O>): void
  delete(table: Table<O, primaryKey, index>, key: Indexable): void
  refresh(table: Table<O, primaryKey, index>): Promise<void>
}
