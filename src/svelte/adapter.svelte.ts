import { SvelteMap } from "svelte/reactivity"
import { Indexable } from "../indexes"
import { ReactivityAdapter } from "../reactivity"
import { Table } from "../table"

export class SvelteReactivity implements ReactivityAdapter {
  state = new SvelteMap<Indexable, unknown>()

  all = $derived([...this.state.values()])

  get(key: Indexable) {
    return this.state.get(key)
  }

  write(_table: Table<any, any, any>, key: Indexable, obj: unknown): void {
    this.state.set(key, obj)
  }

  delete(_table: Table<any, any, any>, key: Indexable): void {
    this.state.delete(key)
  }

  async refresh(table: Table<any, any, any>): Promise<void> {
    const objects = new Map<Indexable, unknown>()

    for await (const { primaryKey } of table.listKeys()) {
      const key = primaryKey as Indexable
      const object = await table.getRaw(key as never)
      if (object !== undefined) objects.set(key, object)
    }

    this.state.clear()
    for (const [key, object] of objects) this.state.set(key, object)
  }
}
