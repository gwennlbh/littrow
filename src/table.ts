import { IDBPDatabase } from "idb"
import { StandardSchemaV1 } from "./standardschema"
import { keypaths } from "./utils"

export type Indexable = string | number | boolean | null | undefined

export type IndexExpression<Obj> =
  | keypaths<Obj, Indexable>
  | `${keypaths<Obj, Indexable[]>}[]`

export type IndexExpressionToKeypath<E extends string> =
  E extends `${infer inner}[]` ? inner : E

export type TableIndex<Obj> = {
  name: string
  keyPath: keypaths<Obj, Indexable | Indexable[]>
  primary: boolean
  multiEntry: boolean
  unique: boolean
}

export type TableConfig<
  O extends StandardSchemaV1,
  primaryKey extends string,
  index extends string,
> = {
  documents: O
  reactivity?: "none" | "svelte"
  indexes: [
    primaryKey & keypaths<StandardSchemaV1.InferInput<O>, Indexable>,
    ...(index[] & IndexExpression<StandardSchemaV1.InferInput<O>>[]),
  ]
}

export type TableSetup = { handle: IDBPDatabase; objectStoreName: string }

export class Table<
  Sch extends StandardSchemaV1,
  const PrimaryIndex extends string,
  const Index extends string = never,
> {
  #setup: TableSetup | undefined

  constructor(
    // public name: Name,
    public config: TableConfig<Sch, PrimaryIndex, Index>,
  ) {}

  setup(setup: TableSetup) {
    const instance = new Table(this.config)
    instance.#setup = setup
    return instance
  }

  get UninitializedError() {
    return new Error("Table is not initialized.")
  }

  get #idb() {
    if (!this.#setup) throw this.UninitializedError
    return this.#setup.handle
  }

  get #storeName() {
    if (!this.#setup) throw this.UninitializedError
    return this.#setup.objectStoreName
  }

  async validateOrThrow(
    object: unknown,
  ): Promise<Awaited<StandardSchemaV1.InferOutput<Sch>>> {
    const validate = await this.config.documents["~standard"].validate(object)

    if (validate.issues) {
      throw new Error(
        validate.issues
          .map((issue) => `- ${issue.path}: ${issue.message}`)
          .join("\n"),
      )
    }

    // @ts-expect-error idk why
    return validate.value
  }

  async *list(...query: [] | [IDBKeyRange] | [Index, IDBKeyRange]) {
    const tx = this.#idb.transaction(this.#storeName, "readonly")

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
}

export type AnyTable = Table<any, any, any>

export function table<
  O extends StandardSchemaV1,
  const primaryKey extends string,
  const index extends string = never,
>(config: TableConfig<O, primaryKey, index>) {
  return new Table(config)
}
