import { openDB, type IDBPDatabase } from "idb"
import { accessAtKeypath, entries, fromEntries } from "./utils"
import { IndexExpressionToKeypath } from "./table"
import {
  DatabaseSchema,
  Documents,
  SchemaIndexes,
  SchemaPrimaryKey,
} from "./schema"
import { Migration } from "./migrations"

export class Littrow<S extends DatabaseSchema> {
  constructor(
    public config: {
      schema: S
      version: number
      databaseName?: string
      migrations: Migration<S>[]
    },
  ) {}

  #handle: undefined | SchemaToIDB<S>

  async open() {
    if (this.#handle) return
    this.#handle = await openDB(this.config.databaseName ?? "database", 1, {
      upgrade: async (_, oldVersion, newVersion, tx) => {
        if (!newVersion) return

        const migrations = this.config.migrations
          .filter((migration) => migration.oldVersion <= oldVersion)
          .toSorted((m1, m2) => m2.oldVersion - m1.oldVersion)

        for (const migration of migrations) {
          await migration.do(tx)
        }
      },
    })

    return this
  }

  reuse(handle: SchemaToIDB<S>) {
    this.#handle = handle
    return this
  }

  get handle() {
    if (!this.#handle)
      throw new Error("database not initialized. call await .open() first")
    return this.#handle
  }

  get tables() {
    return fromEntries(
      entries(this.config.schema).map(
        ([name, table]) =>
          [name, table.withDatabaseHandle(this.handle)] as const,
      ),
    )
  }
}

export type SchemaToIDB<S extends DatabaseSchema> = IDBPDatabase<{
  [name in keyof S]: {
    key: accessAtKeypath<Documents<S>[name], SchemaPrimaryKey<S>[name]>
    value: Documents<S>[name]
    indexes: {
      [Index in SchemaIndexes<S>[name]]: Index extends `${infer inner}[]`
        ? accessAtKeypath<Documents<S>[name], inner> extends unknown[]
          ? accessAtKeypath<Documents<S>[name], inner>[number]
          : never
        : accessAtKeypath<Documents<S>[name], Index>
    }
  }
}>
