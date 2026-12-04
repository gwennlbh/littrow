import { StandardSchemaV1 } from "./standardschema"
import { accessAtKeypath, keypaths } from "./utils"

export type Indexable = string | number

export type IndexValue<Sch extends StandardSchemaV1, Index extends string> =
  accessAtKeypath<
    StandardSchemaV1.InferInput<Sch>,
    IndexExpressionToKeypath<Index>
  > extends Indexable
    ? accessAtKeypath<
        StandardSchemaV1.InferInput<Sch>,
        IndexExpressionToKeypath<Index>
      >
    : never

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
