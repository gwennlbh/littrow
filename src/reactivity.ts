import { Indexable } from "./indexes"
import { SvelteReactivity } from "./svelte/adapter.svelte"
import { Table } from "./table"

export interface ReactivityAdapter {
  write(table: Table<any, any, any>, key: Indexable, obj: unknown): void
  delete(table: Table<any, any, any>, key: Indexable): void
  refresh(table: Table<any, any, any>): Promise<void>

  /**
   * Reactive references to all tracked objects.
   * Provides no guarantees on the order or stability of the order.
   */
  all: unknown[]

  /**
   * Get a reactive reference to a tracked object by its key
   */
  get(key: Indexable): unknown | undefined
}

export const BUILTIN_REACTIVITY_ADAPTERS = {
  svelte: SvelteReactivity,
} as const

export type BuiltinReactivityAdapter = keyof typeof BUILTIN_REACTIVITY_ADAPTERS

export class NoopAdapter implements ReactivityAdapter {
  write() {}
  delete() {}
  async refresh() {}

  all = []

  get() {}
}
