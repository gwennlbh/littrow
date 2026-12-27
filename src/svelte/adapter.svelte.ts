import { SvelteMap } from "svelte/reactivity"
import { Indexable, IndexValue } from "../indexes"
import { ReactivityAdapter } from "../reactivity"
import { StandardSchemaV1 } from "../standardschema"
import { Stored, Table } from "../table"

export class SvelteState<
  O extends StandardSchemaV1,
  primaryKey extends string,
  index extends string,
> implements ReactivityAdapter<O, primaryKey, index> {
  state = new SvelteMap<Indexable, Stored<O>>()

  write(
    _table: Table<O, primaryKey, index>,
    key: Indexable,
    obj: Stored<O>,
  ): void {
    this.state.set(key, obj)
  }

  delete(_table: Table<O, primaryKey, index>, key: Indexable): void {
    this.state.delete(key)
  }

  async refresh(table: Table<O, primaryKey, index>): Promise<void> {
    for await (const { primaryKey } of table.listKeys()) {
      const pk = primaryKey as IndexValue<O, primaryKey>
      const object = await table.getRaw(pk)
      if (object === undefined) continue
      this.state.set(pk, object)
    }
  }
}
