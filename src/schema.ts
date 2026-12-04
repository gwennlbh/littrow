import { StandardSchemaV1 } from "./standardschema"
import { AnyTable, Table } from "./table"

export type DatabaseSchema = Record<string, AnyTable>

export type TableNames<S extends DatabaseSchema> = keyof S & string

export type SchemaSchemas<S extends DatabaseSchema> = {
  [K in keyof S]: S[K] extends Table<infer O, any, any> ? O : never
}

export type SchemaIndexes<S extends DatabaseSchema> = {
  [K in keyof S]: S[K] extends Table<any, infer PK, infer FK> ? PK | FK : never
}

export type SchemaPrimaryKey<S extends DatabaseSchema> = {
  [K in keyof S]: S[K] extends Table<any, infer PK, any> ? PK : never
}

export type SchemaExtraIndexes<S extends DatabaseSchema> = {
  [K in keyof S]: S[K] extends Table<any, any, infer FK> ? FK : never
}

export type Documents<S extends DatabaseSchema> = {
  [K in keyof SchemaSchemas<S>]: StandardSchemaV1.InferInput<
    SchemaSchemas<S>[K]
  >
}
