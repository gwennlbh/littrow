import { StandardSchemaV1 } from "./standardschema"
import { Table } from "./table"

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
