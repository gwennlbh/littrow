import { StandardSchemaV1 } from "./standardschema"
import { type } from "arktype"
import { openDB, type IDBPDatabase } from "idb"
import { accessAtKeypath, keypaths } from "./utils"

type Indexable = string | number | boolean | null | undefined

type IndexExpression<Obj> =
  | keypaths<Obj, Indexable>
  | `${keypaths<Obj, Indexable[]>}[]`

type IndexExpressionToKeypath<E extends string> = E extends `${infer inner}[]`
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

type AnyTable = Table<any, any, any>

export class Littrow<Sch extends Record<string, AnyTable>> {
  constructor(
    public config: {
      schema: Sch
    },
  ) {}

  #handle:
    | undefined
    | IDBPDatabase<{
        [name in keyof Sch]: {
          key: accessAtKeypath<
            Documents<Sch>[name],
            SchemaPrimaryKey<Sch>[name]
          >
          value: Documents<Sch>[name]
          indexes: {
            [Index in SchemaIndexes<Sch>[name]]: accessAtKeypath<
              Documents<Sch>[name],
              Index
            >
          }
        }
      }>

  async open() {
    if (this.#handle) return
    this.#handle = await openDB("database", 1)
  }
}

export type SchemaNames<Sch> = keyof Sch & string

export type SchemaSchemas<Sch> = {
  [K in keyof Sch]: Sch[K] extends Table<infer S, any, any> ? S : never
}

export type SchemaIndexes<Sch> = {
  [K in keyof Sch]: Sch[K] extends Table<any, any, infer I> ? I : never
}

export type SchemaPrimaryKey<Sch> = {
  [K in keyof Sch]: Sch[K] extends Table<any, infer I, any> ? I : never
}

export type Documents<Sch> = {
  [K in keyof SchemaSchemas<Sch>]: StandardSchemaV1.InferInput<
    SchemaSchemas<Sch>[K]
  >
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
