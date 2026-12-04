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

export class Table<
  Sch extends StandardSchemaV1,
  const PrimaryIndex extends string,
  const Index extends string = never,
> {
  #handle: IDBPDatabase | undefined

  constructor(
    // public name: Name,
    public config: TableConfig<Sch, PrimaryIndex, Index>,
  ) {}

  withDatabaseHandle(handle: IDBPDatabase) {
    const instance = new Table(this.config)
    instance.#handle = handle
    return instance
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
