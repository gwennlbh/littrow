import { IDBPTransaction } from "idb"
import { nanoid } from "nanoid"
import { DatabaseSchema } from "./schema"
import { SchemaToIDB, SchemaToIDBType } from "./littrow"

export class LittrowTransaction<
  S extends DatabaseSchema,
  Tables extends TransactionTableNames<S>,
  Mode extends IDBTransactionMode = "readwrite",
> {
  #postHooks: Array<() => Promise<void>> = []

  #tx:
    | IDBPTransaction<
        SchemaToIDBType<S>,
        TransactionTableNames<S> & Tables,
        Mode
      >
    | undefined

  id = nanoid(8)

  constructor(
    public tables: Tables,
    public mode: Mode,
    public options: TransactionOptions<S>,
  ) {}

  async open(
    db: SchemaToIDB<S>,
    executor: TransactionExecutor<S, Tables, Mode>,
  ): Promise<void> {
    return this.run<Tables>(db, undefined, executor)
  }

  async run<T extends TransactionTableNames<S> & Tables>(
    db: SchemaToIDB<S>,
    existing: LittrowTransaction<S, T, Mode> | undefined,
    executor: TransactionExecutor<S, T, Mode>,
  ): Promise<void> {
    const parent =
      existing ?? (this as unknown as LittrowTransaction<S, T, Mode>)
    await parent.init(db)

    console.debug(`txn execute ${parent.id}`)
    await executor(parent, {
      abortSignal: parent.options.abortSignal,
      afterwards: (actions) => {
        parent.#postHooks.push(actions)
      },
    })

    if (!existing) {
      console.debug(`txn finish ${parent.id}`)

      for (const hook of this.#postHooks.toReversed()) {
        await hook()
      }

      for (const table of this.tables) {
        await this.options.refresh(table)
      }
    }
  }

  async init(db: SchemaToIDB<S>): Promise<void> {
    if (!this.#tx) {
      console.debug(`txn init ${this.id}`)
      this.#tx = db.transaction(
        this.tables,
        this.mode,
      ) as unknown as IDBPTransaction<
        SchemaToIDBType<S>,
        TransactionTableNames<S> & Tables,
        Mode
      >
    }
  }

  /** Should only be used WITHIN a transaction executor, otherwise it'll throw */
  get tx() {
    if (!this.#tx)
      throw new Error(`Dont use DBTransaction.tx outside of a executor`)
    return this.#tx
  }

  objectStore<T extends Tables[number]>(name: T) {
    if (!this.#tx)
      throw new Error(
        `Dont use DBTransaction.objectStore() outside of a executor`,
      )

    return this.tx.objectStore(name)
  }
}

type TransactionOptions<S extends DatabaseSchema> = {
  refresh: (table: TransactionTableNames<S>[number]) => Promise<void>
  handle: SchemaToIDB<S>
  abortSignal?: AbortSignal | undefined
}

type TransactionExecutorTools = {
  abortSignal: AbortSignal | undefined
  /**
   * Register actions to run after the transaction completes. Especially useful if you don't know whether you are re-using a parent transaction or not. Hooks registered last are run first
   */
  afterwards: (actions: () => Promise<void>) => void
}

export type TransactionExecutor<
  S extends DatabaseSchema,
  Tables extends TransactionTableNames<S>,
  Mode extends IDBTransactionMode,
> = (
  tx: LittrowTransaction<S, Tables, Mode>,
  tools: TransactionExecutorTools,
) => Promise<void>

export type TransactionTableNames<S extends DatabaseSchema> = Array<
  Parameters<SchemaToIDB<S>["transaction"]>[0][number]
>
