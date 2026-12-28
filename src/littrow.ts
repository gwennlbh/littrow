import { openDB, type IDBPDatabase, type IDBPTransaction } from "idb"
import {
  DatabaseSchema,
  OutputDocuments,
  SchemaIndexes,
  SchemaPrimaryKey,
  StoredDocuments,
} from "./schema"
import { Table } from "./table"
import { accessAtKeypath, entries } from "./utils"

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

  /** Type-only. */
  get Stored(): { [T in keyof S]: StoredDocuments<S>[T] } {
    throw new Error("Type-only property")
  }

  /** Type-only. */
  get Docs(): { [T in keyof S]: OutputDocuments<S>[T] } {
    throw new Error("Type-only property")
  }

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

    this.#handle = await dbAny(
      this.config.databaseName ?? "database",
      this.config.version,
      {
        upgrade: async (db, oldVersion, newVersion, tx) => {
          if (!newVersion) return

          const upgradeTx = tx as IDBPTransaction<
            unknown,
            string[],
            "versionchange"
          >

          if (oldVersion > 0) {
            const migrations = this.config.migrations
              .filter(
                (migration) =>
                  migration.oldVersion >= oldVersion &&
                  migration.oldVersion < newVersion,
              )
              .toSorted((a, b) => a.oldVersion - b.oldVersion)

            for (const migration of migrations) {
              await migration.do(upgradeTx)
            }
          }

          // Migrations can create or delete stores and indexes. Synchronize the
          // final schema only after they have run.
          for (const entry of entries(this.config.schema)) {
            const [name, { config }] = entry as unknown as [
              string,
              Table<any, any, any>,
            ]
            const [primary, ...other] = config.indexes as string[]

            if (!db.objectStoreNames.contains(name)) {
              db.createObjectStore(name, { keyPath: primary })
            }

            const store = upgradeTx.objectStore(name)
            const existing = [...store.indexNames]

            for (const index of other) {
              const multiEntry = index.endsWith("[]")
              const indexName = multiEntry ? index.slice(0, -2) : index
              if (existing.includes(indexName)) continue

              store.createIndex(indexName, indexName, { multiEntry })
            }
          }
        },
      },
    )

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

  get tables(): S {
    // The schema values are already Table instances; we just need to attach
    // the database handle. Return them directly rather than reconstructing
    // via conditional type inference (which can hit TS2589 on large schemas).
    const result: Record<string, unknown> = {}
    for (const [name, table] of entries(this.config.schema)) {
      result[name as string] = (table as unknown as Table<any, any, any>).setup(
        {
          handle: this.handle as unknown as IDBPDatabase,
          objectStoreName: name as string,
        },
      )
    }
    return result as S
  }
}

export type SchemaToIDBType<S extends DatabaseSchema> = {
  [name in keyof S]: {
    key: accessAtKeypath<StoredDocuments<S>[name], SchemaPrimaryKey<S>[name]>
    value: StoredDocuments<S>[name]
    indexes: {
      [Index in SchemaIndexes<S>[name] & string]: Index extends `${infer inner}[]` ? accessAtKeypath<StoredDocuments<S>[name], inner> extends unknown[] ? accessAtKeypath<StoredDocuments<S>[name], inner>[number] : never : accessAtKeypath<StoredDocuments<S>[name], Index>
    }
  }
}

export type SchemaToIDB<S extends DatabaseSchema> = IDBPDatabase<SchemaToIDBType<S>>
