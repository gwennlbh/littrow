import { StandardSchemaV1 } from "./standardschema"
import { keypaths, MaybePromise } from "./utils"

export type SearchConfig<Sch extends StandardSchemaV1> = {
  /** Keys to index */
  keys: keypaths<
    /** Prevent using the search feature if the document needs to store a _search property itself */
    StandardSchemaV1.InferInput<Sch> extends { __littrow_search: unknown }
      ? never
      : StandardSchemaV1.InferInput<Sch>,
    string | number | string[] | number[]
  >[]

  /** Normalize search queries and search strings. For example, lowercase them */
  normalize?(string: string): MaybePromise<string>
}
