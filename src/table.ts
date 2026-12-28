import { IDBPDatabase, IDBPTransaction } from "idb"
import { Indexable, IndexExpression, IndexValue } from "./indexes"
import { StandardSchemaV1 } from "./standardschema"
import {
  accessAtKeypath,
  changeProperty,
  keypaths,
  MaybePromise,
} from "./utils"
import { BuiltinReactivityAdapter, ReactivityAdapter } from "./reactivity"
import { SearchConfig } from "./searching"
import { nanoid } from "nanoid"

/**
 * Overload for literal index tuples: infers each index as a literal string
 * and validates them against the document schema.
 */
export function table<
  O extends StandardSchemaV1,
  const primaryKey extends keypaths<Stored<O>, Indexable>,
  const indexes extends readonly IndexExpression<Stored<O>>[],
>(config: {
  documents: O
  indexes: [primaryKey, ...indexes]
  reactivity?: "none" | BuiltinReactivityAdapter | ReactivityAdapter
  search?: SearchConfig<O>
}): Table<O, primaryKey, indexes[number]>
export function table(config: any): any {
  return new Table<any, any, any>(config)
}

export class Table<
  Sch extends StandardSchemaV1,
  const PrimaryIndex extends string,
  const Index extends string = never,
> {
  #currentTransaction:
    | IDBPTransaction<unknown, [string], IDBTransactionMode>
    | undefined

  #setup: TableSetup | undefined

  constructor(public config: TableConfig<Sch, PrimaryIndex, Index>) {}

  setup(setup: TableSetup): Table<Sch, PrimaryIndex, Index> {
    const instance = new Table<Sch, PrimaryIndex, Index>(this.config)
    instance.#setup = setup
    return instance
  }

  get schema() {
    return this.config.documents
  }

  // Does a key range search over the index
  // with a open-bounds search
  // bounds are prefix & prefix+\uFFFF
  async *search(prefix: string & PrimaryKeyValue<Sch, PrimaryIndex>) {}

  async *list(...query: [] | [IDBKeyRange] | [Index, IDBKeyRange]) {
    const tx = await this.transaction("readonly")

    const [rangeOrIndex, indexRange] = query

    if (!indexRange) {
      const cursor = await tx.store.openCursor(rangeOrIndex)
      if (!cursor) return

      for await (const object of cursor) {
        yield this.validateOrThrow(object)
      }

      return
    }

    const index = tx.store.index(rangeOrIndex as Index)
    const cursor = await index.openCursor(indexRange)
    if (!cursor) return

    for await (const object of cursor) {
      yield this.validateOrThrow(object)
    }
  }

  async *listKeys<i extends Index>(
    ...query:
      | []
      | [IDBKeyRange]
      | [i]
      | [i, IDBKeyRange | IndexKeyValue<Sch, i> | undefined]
  ) {
    const tx = await this.transaction("readonly")
    const [indexOrRange, indexRange] = query

    const cursor =
      typeof indexOrRange === "string"
        ? await tx.store.index(indexOrRange).openKeyCursor(indexRange)
        : await tx.store.openKeyCursor(indexOrRange)
    if (!cursor) return

    for await (const keys of cursor) {
      yield keys
    }
  }

  async update<F extends keypaths<Stored<Sch>, any>>(
    key: PrimaryKeyValue<Sch, PrimaryIndex>,
    field: F,
    value: accessAtKeypath<Stored<Sch>, F>,
  ) {
    await this.modify(key, (obj) => {
      changeProperty(obj, field, value)
    })
  }

  /**
   * Modify an existing object by its primary key
   * the given tweaks function receives two arguments:
   * - the object, as stored in the database
   * - the object, with schema transforms applied
   *
   * to modify the object, you have to mutate in-place the FIRST argument
   *
   * @example
   * ```ts
   * // In this example, the schema for Observation has
   * // an OPTIONAL `clearable` field that defaults to true.
   * // Since the object is stored without transforms,
   * // its in-database version has clearable: undefined.
   * // therefore using `obs.clearable` would not work
   * await db.tables.Observation.modify(id, (obs, { clearable }) => {
   *    if (clearable) obs.images = []
   * })
   * ```
   */
  async modify(
    key: PrimaryKeyValue<Sch, PrimaryIndex>,
    tweaks: (stored: Stored<Sch>, output: Output<Sch>) => MaybePromise<void>,
  ) {
    const object = await this.getRaw(key)
    if (!object) throw new Error("not found")
    await tweaks(object, this.validateOrThrow(object))
    await this.put(object)
  }

  async get(
    key: KeyOrRange<Sch, PrimaryIndex>,
  ): Promise<undefined | Output<Sch>>
  async get<i extends Index>(
    index: i,
    key: IDBKeyRange | IndexKeyValue<Sch, i>,
  ): Promise<undefined | Output<Sch>>
  async get(...query: any[]): Promise<undefined | Output<Sch>> {
    // @ts-expect-error - spread of any[] into overloaded function
    return this.validateOrThrowMaybe(await this.getRaw(...query))
  }

  async getRaw(
    key: KeyOrRange<Sch, PrimaryIndex>,
  ): Promise<undefined | Stored<Sch>>
  async getRaw<i extends Index>(
    index: i,
    key: IDBKeyRange | IndexKeyValue<Sch, i>,
  ): Promise<undefined | Stored<Sch>>
  async getRaw(...query: any[]): Promise<undefined | Stored<Sch>> {
    const [indexOrKey, keyForIndex] = query

    if (keyForIndex && this.#txn) {
      const idx = this.#txn.store.index(indexOrKey as string)
      return await idx.get(keyForIndex)
    }

    if (keyForIndex) {
      return this.#idb.getFromIndex(
        this.#storeName,
        indexOrKey as string,
        keyForIndex,
      )
    }

    if (this.#txn) {
      return this.#txn.store.get(indexOrKey)
    }

    return this.#idb.get(this.#storeName, indexOrKey)
  }

  async getOrThrow(key: KeyOrRange<Sch, PrimaryIndex>): Promise<Output<Sch>>
  async getOrThrow<i extends Index>(
    index: i,
    key: IDBKeyRange | IndexKeyValue<Sch, i>,
  ): Promise<Output<Sch>>
  async getOrThrow(...query: any[]): Promise<Output<Sch>> {
    // @ts-expect-error - spread of any[] into overloaded function
    const found = await this.get(...query)
    if (!found) throw new Error("not found")

    return found
  }

  async put(data: Stored<Sch>): Promise<PrimaryKeyValue<Sch, PrimaryIndex>> {
    // Validate input data without transforming it
    // would require having access to eg arktype's .in
    // but it's not standard.
    // So we just validate in the void and check for issues

    await this.validateOrThrow(data)

    let key: IDBValidKey

    if (this.#txn && this.#txn.store.put) {
      key = await this.#txn.store.put(data)
    } else {
      key = await this.#idb.put(this.#storeName, data)
    }

    return key as PrimaryKeyValue<Sch, PrimaryIndex>
  }

  async add(
    data: Omit<Stored<Sch>, PrimaryIndex>,
  ): Promise<PrimaryKeyValue<Sch, PrimaryIndex>> {
    const [pk] = this.config.indexes
    const id = this.config.generateId?.() ?? nanoid()
    // @ts-expect-error cant know that pk is a key path to a value
    const PK = this.config.documents.get(...pk.split(".")) as Type

    return this.put({
      [pk]: PK.from(id),
      ...data,
    })
  }

  async delete(key: KeyOrRange<Sch, PrimaryIndex>) {
    if (this.#txn && this.#txn.store.delete) {
      await this.#txn.store.delete(key)
    } else {
      await this.#idb.delete(this.#storeName, key)
    }
  }

  async deleteByIndex<i extends Index>(
    index: i,
    key?: undefined | IndexKeyValue<Sch, i> | IDBKeyRange,
  ) {
    const tx = await this.transaction("readwrite")

    for await (const { primaryKey } of this.listKeys(index, key)) {
      await tx.store.delete(primaryKey)
    }
  }

  async getAll(keys: PrimaryKeyValue<Sch, PrimaryIndex>[]) {
    const tx = this.#txn ?? this.#idb.transaction(this.#storeName, "readonly")
    const results: Array<undefined | Stored<Sch>> = []

    for (const key of keys) {
      results.push(await tx.store.get(key))
    }

    return Promise.all(
      results.map(async (result) =>
        result === undefined ? undefined : this.validateOrThrow(result),
      ),
    )
  }

  /**
   * Throws if some keys are not found
   */
  async getAllOrThrow(keys: PrimaryKeyValue<Sch, PrimaryIndex>[]) {
    const results = await this.getAll(keys)

    if (results.some((result) => result === undefined)) {
      throw new Error("not found")
    }

    return results as Output<Sch>[]
  }

  /**
   * Ignores keys that are not found
   */
  async getMany(keys: PrimaryKeyValue<Sch, PrimaryIndex>[]) {
    const results = await this.getAll(keys)
    return results.filter((r) => r !== undefined)
  }

  get UninitializedError() {
    return new Error("Table is not initialized.")
  }

  get #idb() {
    if (!this.#setup) throw this.UninitializedError
    return this.#setup.handle
  }

  get #txn() {
    if (this.#currentTransaction) return this.#currentTransaction
    if (!this.#setup) throw this.UninitializedError
    return this.#setup.transaction
  }

  async transaction<Mode extends IDBTransactionMode>(
    mode: Mode,
  ): Promise<
    IDBPTransaction<
      unknown,
      [string],
      Mode extends "readonly"
        ? IDBTransactionMode
        : Mode extends "readwrite"
          ? "readwrite" | "versionchange"
          : Mode
    >
  > {
    switch (mode) {
      case "readonly": {
        // @ts-expect-error
        if (this.#txn) return this.#txn
        break
      }
      case "readwrite": {
        if (
          this.#txn &&
          ["readwrite", "versionchange"].includes(this.#txn.mode)
        ) {
          // @ts-expect-error
          return this.#txn
        }
        break
      }

      case "versionchange": {
        if (this.#txn && this.#txn.mode === "versionchange") {
          // @ts-expect-error
          return this.#txn
        }

        break
      }
    }

    const txn = this.#idb.transaction(this.#storeName, mode)
    this.#currentTransaction = txn
    // @ts-expect-error
    return txn
  }

  get #storeName() {
    if (!this.#setup) throw this.UninitializedError
    return this.#setup.objectStoreName
  }

  async validateOrThrow(object: unknown): Promise<Output<Sch>> {
    const validate = await this.config.documents["~standard"].validate(object)

    if (validate.issues) {
      throw new Error(
        validate.issues
          .map(
            (issue) =>
              `- ${issue.path?.map(String).join(".") ?? ""}: ${issue.message}`,
          )
          .join("\n"),
      )
    }

    return validate.value
  }

  async validateOrThrowMaybe(
    object: unknown,
  ): Promise<undefined | Output<Sch>> {
    if (object === undefined) return undefined
    return this.validateOrThrow(object)
  }
}

export type AnyTable = Table<any, any, any>

export type TableConfig<
  O extends StandardSchemaV1,
  primaryKey extends string,
  index extends string,
> = {
  documents: O
  reactivity?: BuiltinReactivityAdapter | ReactivityAdapter
  generateId?: () => string
  indexes: [
    primaryKey & keypaths<Stored<O>, Indexable>,
    ...(index & IndexExpression<Stored<O>>)[],
  ]
  search?: SearchConfig<O>
}

export type TableSetup<
  StoreName extends string = string,
  TransactionMode extends IDBTransactionMode = IDBTransactionMode,
> = {
  // TODO
  // handle: IDBPDatabase<SchemaToIDB<{[N in StoreName]:  }>>
  handle: IDBPDatabase
  objectStoreName: StoreName
  transaction?:
    | undefined
    | IDBPTransaction<unknown, [StoreName], TransactionMode>
}

/** A document as stored in the database (no schema transforms applied) */
export type Stored<Sch extends StandardSchemaV1> =
  StandardSchemaV1.InferInput<Sch>
/** A document with schema transforms applied */
export type Output<Sch extends StandardSchemaV1> =
  StandardSchemaV1.InferOutput<Sch>
/** The value of the primary key */
export type PrimaryKeyValue<
  Sch extends StandardSchemaV1,
  P extends string,
> = IndexValue<Sch, P>
/** The value of a secondary index key */
export type IndexKeyValue<
  Sch extends StandardSchemaV1,
  i extends string,
> = IndexValue<Sch, i>
/** A primary key or a key range */
export type KeyOrRange<Sch extends StandardSchemaV1, P extends string> =
  | PrimaryKeyValue<Sch, P>
  | IDBKeyRange
