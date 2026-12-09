import { IDBPDatabase, IDBPTransaction } from "idb"
import { Indexable, IndexExpression, IndexValue } from "./indexes"
import { StandardSchemaV1 } from "./standardschema"
import {
  accessAtKeypath,
  changeProperty,
  keypaths,
  MaybePromise,
} from "./utils"
import { ReactivityConfig } from "./reactivity"
import { SearchConfig } from "./searching"

export function table<
  O extends StandardSchemaV1,
  const primaryKey extends string,
  const index extends string,
>(config: TableConfig<O, primaryKey, index>) {
  return new Table(config)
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

  setup(setup: TableSetup) {
    const instance = new Table(this.config)
    instance.#setup = setup
    return instance
  }

  // Does a key range search over the index
  // with a open-bounds search
  // bounds are prefix & prefix+\uFFFF
  async *search(prefix: string & IndexValue<Sch, PrimaryIndex>) {}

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
    index: i,
    query?: IDBKeyRange | IndexValue<Sch, i>,
  ) {
    const tx = await this.transaction("readonly")
    const idx = tx.store.index(index)
    const cursor = await idx.openKeyCursor(query)
    if (!cursor) return

    for await (const keys of cursor) {
      yield keys
    }
  }

  async update<F extends keypaths<StandardSchemaV1.InferInput<Sch>, any>>(
    key: IndexValue<Sch, PrimaryIndex>,
    field: F,
    value: accessAtKeypath<StandardSchemaV1.InferInput<Sch>, F>,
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
   * await db.tables.Observation.modify(id, (obs, { clearable }) => {
   *    if (clearable) obs.images = []
   * })
   * ```
   */
  async modify(
    key: IndexValue<Sch, PrimaryIndex>,
    tweaks: (
      stored: StandardSchemaV1.InferInput<Sch>,
      output: StandardSchemaV1.InferOutput<Sch>,
    ) => MaybePromise<StandardSchemaV1.InferInput<Sch>>,
  ) {
    const object = await this.getRaw(key)
    if (!object) throw new Error("not found")
    await tweaks(object, this.validateOrThrow(object))
    await this.put(object)
  }

  async get<i extends Index | PrimaryIndex>(
    ...query: i extends PrimaryIndex
      ? [IndexValue<Sch, i> | IDBKeyRange]
      : [i, IndexValue<Sch, i> | IDBKeyRange]
  ): Promise<undefined | StandardSchemaV1.InferOutput<Sch>> {
    return this.validateOrThrowMaybe(await this.getRaw(...query))
  }

  async getRaw<i extends Index | PrimaryIndex>(
    ...query: i extends PrimaryIndex
      ? [IndexValue<Sch, i> | IDBKeyRange]
      : [i, IndexValue<Sch, i> | IDBKeyRange]
  ): Promise<undefined | StandardSchemaV1.InferInput<Sch>> {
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

  async getOrThrow<i extends Index | PrimaryIndex>(
    ...query: i extends PrimaryIndex
      ? [IndexValue<Sch, i> | IDBKeyRange]
      : [i, IndexValue<Sch, i> | IDBKeyRange]
  ): Promise<StandardSchemaV1.InferOutput<Sch>> {
    const found = await this.get(...query)
    if (!found) throw new Error("not found")

    return found
  }

  async put(
    data: StandardSchemaV1.InferInput<Sch>,
  ): Promise<IndexValue<Sch, PrimaryIndex>> {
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

    return key as IndexValue<Sch, PrimaryIndex>
  }

  async delete(key: IndexValue<Sch, PrimaryIndex> | IDBKeyRange) {
    if (this.#txn && this.#txn.store.delete) {
      await this.#txn.store.delete(key)
    } else {
      await this.#idb.delete(this.#storeName, key)
    }
  }

  async deleteByIndex<i extends Index>(
    index: i,
    key?: undefined | IndexValue<Sch, i> | IDBKeyRange,
  ) {
    const tx = await this.transaction("readwrite")

    for await (const { primaryKey } of this.listKeys(index, key)) {
      await tx.store.delete(primaryKey)
    }
  }

  async getAll(keys: IndexValue<Sch, PrimaryIndex>[]) {
    const tx = this.#txn ?? this.#idb.transaction(this.#storeName, "readonly")
    const results: Array<undefined | StandardSchemaV1.InferInput<Sch>> = []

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
  async getAllOrThrow(keys: IndexValue<Sch, PrimaryIndex>[]) {
    const results = await this.getAll(keys)

    if (results.some((result) => result === undefined)) {
      throw new Error("not found")
    }

    return results as StandardSchemaV1.InferOutput<Sch>[]
  }

  /**
   * Ignores keys that are not found
   */
  async getMany(keys: IndexValue<Sch, PrimaryIndex>[]) {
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

  async validateOrThrow(
    object: unknown,
  ): Promise<StandardSchemaV1.InferOutput<Sch>> {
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
  ): Promise<undefined | StandardSchemaV1.InferOutput<Sch>> {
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
  reactivity?: ReactivityConfig<O, primaryKey, index>
  indexes: [
    primaryKey & keypaths<StandardSchemaV1.InferInput<O>, Indexable>,
    ...(index[] & IndexExpression<StandardSchemaV1.InferInput<O>>[]),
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
