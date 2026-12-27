import { openDB, type IDBPDatabase, type IDBPTransaction } from "idb"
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
      // Loose migration type: the precise Migration<S> type is only needed
      // when running migrations, not when constructing the database.
      // Using a structural type here avoids forcing SchemaToIDB<S>
      // instantiation during contextual typing (TS2589 on large schemas).
      migrations: Array<{
        oldVersion: number
        do(tx: any): Promise<void>
      }>
    },
  ) {}

  #handle: undefined | SchemaToIDB<S>

  async open() {
    if (this.#handle) return this
    const dbAny = openDB as unknown as (
      name: string,
      version: number,
      options: {
        upgrade: (
          db: IDBPDatabase<unknown>,
          oldVersion: number,
          newVersion: number | null,
          tx: IDBPTransaction<unknown, string[], "versionchange">,
        ) => void | Promise<void>
      },
    ) => Promise<SchemaToIDB<S>>
    this.#handle = await dbAny(this.config.databaseName ?? "database", 1, {
      upgrade: async (db, oldVersion, newVersion, tx) => {
        if (!newVersion) return

        const existingStores = [...db.objectStoreNames] as string[]
        const upgradeTx = tx as IDBPTransaction<
          unknown,
          string[],
          "versionchange"
        >

        // Create missing object stores
        for (const entry of entries(this.config.schema)) {
          const [name, { config }] = entry as unknown as [
            string,
            Table<any, any, any>,
          ]
          const [primary, ...other] = config.indexes as string[]

          if (!existingStores.includes(name)) {
            db.createObjectStore(name as string, {
              keyPath: primary,
            })
          }

          // Create missing indexes
          const existing = [...upgradeTx.objectStore(name as string).indexNames]

          for (const index of other) {
            if (existing.includes(index)) continue

            upgradeTx.objectStore(name as string).createIndex(index, index.replace("[]", ""), {
              multiEntry: index.includes("[]"),
            })
          }
        }

        const upgradeTxAny = upgradeTx as any

        const migrations = (this.config.migrations as any[])
          .filter((migration: any) => migration.oldVersion <= oldVersion)
          .toSorted((m1: any, m2: any) => m2.oldVersion - m1.oldVersion)

        for (const migration of migrations) {
          await migration.do(upgradeTxAny)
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
    return this.#handle as unknown as IDBPDatabase
  }

  get tables(): S {
    // The schema values are already Table instances; we just need to attach
    // the database handle. Return them directly rather than reconstructing
    // via conditional type inference (which can hit TS2589 on large schemas).
    const result: Record<string, unknown> = {}
    for (const [name, table] of entries(this.config.schema)) {
      result[name as string] = (table as unknown as Table<any, any, any>).setup({
        handle: this.handle,
        objectStoreName: name as string,
      })
    }
    return result as S
  }
}

export type SchemaToIDB<S extends DatabaseSchema> = IDBPDatabase<{
  [name in keyof S]: {
    key: accessAtKeypath<Documents<S>[name], SchemaPrimaryKey<S>[name]>
    value: Documents<S>[name]
    indexes: {
      [Index in SchemaIndexes<S>[name] & string]: Index extends `${infer inner}[]`
        ? accessAtKeypath<Documents<S>[name], inner> extends unknown[]
          ? accessAtKeypath<Documents<S>[name], inner>[number]
          : never
        : accessAtKeypath<Documents<S>[name], Index>
    }
  }
}>
