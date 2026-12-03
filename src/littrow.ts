import { openDB, type IDBPDatabase } from "idb"
import { accessAtKeypath } from "./utils"
import { AnyTable, IndexExpressionToKeypath } from "./table"
import { Documents, SchemaIndexes, SchemaPrimaryKey } from "./schema"

export class Littrow<Sch extends Record<string, AnyTable>> {
  constructor(
    public config: {
      schema: Sch
    },
  ) {}

  #handle:
    | undefined
    | IDBPDatabase<{
        [name in keyof Sch]: {
          key: accessAtKeypath<
            Documents<Sch>[name],
            SchemaPrimaryKey<Sch>[name]
          >
          value: Documents<Sch>[name]
          indexes: {
            [Index in SchemaIndexes<Sch>[name]]: accessAtKeypath<
              Documents<Sch>[name],
              IndexExpressionToKeypath<Index>
            >
          }
        }
      }>

  async open() {
    if (this.#handle) return
    this.#handle = await openDB("database", 1)
  }

  get handle() {
    if (!this.#handle)
      throw new Error("database not initialized. call await .open() first")
    return this.#handle
  }
}
