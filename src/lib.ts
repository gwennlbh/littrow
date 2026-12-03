import { StandardSchemaV1 } from "./standardschema"
import { type } from "arktype"
import { keypaths } from "./utils"

type Indexable = string | number | boolean | null | undefined

type IndexExpression<Obj> =
  | keypaths<Obj, Indexable>
  | `${keypaths<Obj, Indexable[]>}[]`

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
  Index extends IndexExpression<StandardSchemaV1.InferInput<Sch>>,
> {
  constructor(
    // public name: Name,
    public config: {
      documents: Sch
      reactivity?: "none" | "svelte"
      indexes: Index[]
    },
  ) {}
}

type DatabaseSchema<
  Names extends string,
  Schemas extends Record<Names, StandardSchemaV1>,
  Indexes extends {
    [Name in Names]: IndexExpression<StandardSchemaV1.InferInput<Schemas[Name]>>
  },
> = {
  [Name in Names]: Table<Schemas[Name], Indexes[Name]>
}

export class Littrow<
  Names extends string,
  Schemas extends Record<Names, StandardSchemaV1>,
  Indexes extends {
    [Name in Names]: IndexExpression<StandardSchemaV1.InferInput<Schemas[Name]>>
  },
  Sch extends DatabaseSchema<Names, Schemas, Indexes>,
> {
  constructor(
    public config: {
      schema: Sch
    },
  ) {}
}

const db = new Littrow({
  schema: {
    Session: new Table({
      indexes: ["a"],
      documents: type({
        a: "string",
        b: "File",
        c: "Date",
      }),
    }),

    Observation: new Table({
      indexes: ["id", "images[]"],
      documents: type({ id: "string", images: "string[]" }),
    }),
  },
})
