import { openDB, type IDBPDatabase } from "idb"
import { Migration } from "./migrations"
import {
  DatabaseSchema,
  Documents,
  SchemaExtraIndexes,
  SchemaIndexes,
  SchemaPrimaryKey,
  SchemaSchemas,
  TableNames,
} from "./schema"
import { Table } from "./table"
import { accessAtKeypath, entries, fromEntries } from "./utils"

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
    if (this.#handle) return this
    this.#handle = await openDB(this.config.databaseName ?? "database", 1, {
      upgrade: async (db, oldVersion, newVersion, tx) => {
        if (!newVersion) return

        const existingStores = [...db.objectStoreNames] as string[]

        // Create missing object stores
        for (const entry of entries(this.config.schema)) {
          const [name, { config }] = entry as [string, S[keyof S]]
          const [primary, ...other] = config.indexes as string[]

          if (!existingStores.includes(name)) {
            db.createObjectStore(name, {
              keyPath: primary,
            })
          }

          // Create missing indexes
          const existing = [...tx.objectStore(name).indexNames]

          for (const index of other) {
            if (existing.includes(index)) continue

            tx.objectStore(name).createIndex(index, index.replace("[]", ""), {
              multiEntry: index.includes("[]"),
            })
          }
        }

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

  get tables(): {
    [Name in TableNames<S>]: Table<
      SchemaSchemas<S>[Name],
      SchemaPrimaryKey<S>[Name],
      SchemaExtraIndexes<S>[Name]
    >
  } {
    return fromEntries(
      entries(this.config.schema).map(
        ([name, table]) =>
          [
            name,
            table.setup({
              handle: this.handle,
              objectStoreName: name,
            }),
          ] as const,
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
