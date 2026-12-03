import { StandardSchemaV1 } from "./standardschema"
import { keypaths } from "./utils"

export type Indexable = string | number | boolean | null | undefined

export type IndexExpression<Obj> =
  | keypaths<Obj, Indexable>
  | `${keypaths<Obj, Indexable[]>}[]`

export type IndexExpressionToKeypath<E extends string> = E extends `${infer inner}[]`
  ? inner
  : E

export type TableIndex<Obj> = {
  name: string
  keyPath: keypaths<Obj, Indexable | Indexable[]>
  primary: boolean
  multiEntry: boolean
  unique: boolean
}

export class Table<
  //   Name extends string,
  Sch extends StandardSchemaV1,
  const PrimaryIndex extends string,
  const Index extends string,
> {
  constructor(
    // public name: Name,
    public config: {
      documents: Sch
      reactivity?: "none" | "svelte"
      indexes: [
        PrimaryIndex & keypaths<StandardSchemaV1.InferInput<Sch>, Indexable>,
        ...(Index[] & IndexExpression<StandardSchemaV1.InferInput<Sch>>[]),
      ]
    },
  ) {}
}

export type AnyTable = Table<any, any, any>
