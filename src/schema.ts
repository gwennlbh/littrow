import { StandardSchemaV1 } from "./standardschema"
import { AnyTable, Table } from "./table"

/**
 * A database schema maps table names to tables.
 *
 * The constraint is intentionally structural and shallow (`{ config: unknown }`)
 * rather than `Table<any, any, any>`: contextual typing a `table()` call against
 * `Table<any, any, any>` forces TypeScript to instantiate every conditional type
 * in `Table` (keypaths, IndexExpression, ...) and can hit TS2589.
 *
 * When `S` is inferred from an object literal, `S[K]` is still the concrete
 * `Table<O, PK, Index>` type, so the `Schema*` helper types below continue
 * to work via conditional inference.
 */
export type DatabaseSchema = Record<string, { config: unknown }>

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

export type StoredDocuments<S extends DatabaseSchema> = {
  [K in keyof SchemaSchemas<S>]: StandardSchemaV1.InferInput<
    SchemaSchemas<S>[K]
  >
}

export type OutputDocuments<S extends DatabaseSchema> = {
  [K in keyof SchemaSchemas<S>]: StandardSchemaV1.InferOutput<
    SchemaSchemas<S>[K]
  >
}
