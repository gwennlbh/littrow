export function entries<T extends Record<string, any>>(
  obj: T,
): Array<[keyof T & (string | number), T[keyof T]]> {
  return Object.entries(obj)
}

export function keys<T extends Record<string, unknown>>(
  obj: T,
): (keyof T & string)[] {
  return Object.keys(obj)
}

export function fromEntries<K extends string | number, V>(
  entries: Iterable<[K, V]>,
): Record<K, V> {
  // @ts-expect-error typescripts native type is not strong enough
  return Object.fromEntries(entries)
}

export type satisfy<base, t extends base> = t

/**
 * Returns key paths to object leaves that match the given filter type
 */
export type keypaths<T, filter> =
  _keypaths<filterObject<T, filter>> extends never
    ? never
    : _keypaths<filterObject<T, filter>> extends `.${infer inner}`
      ? inner
      : never

// Source - https://stackoverflow.com/a/77978572
// Posted by jcalz
// Retrieved 2026-12-03, License - CC BY-SA 4.0
type _keypaths<T> = T extends never
  ? never
  : T extends Record<string | number, unknown>
    ? {
        // [K in (string | number) & keyof T]: `${
        //   | `.${K}`
        //   | (`${K}` extends `${number}`
        //       ? `[${K}]`
        //       : never)}${"" | _keypaths<T[K]>}`
        [K in (string | number) & keyof T]: T[K] extends unknown[]
          ? never
          : `.${K}${"" | _keypaths<T[K]>}`
      }[(string | number) & keyof T]
    : never

export type filterObject<T, F> = T extends F
  ? T
  : T extends Record<string | number, unknown>
    ? { [K in keyof T]: filterObject<T[K], F> }[keyof T] extends never
      ? never
      : {
          [Kf in {
            [K in keyof T]: filterObject<T[K], F> extends never ? never : K
          }[keyof T]]: filterObject<T[Kf], F>
        }
    : never

export type accessAtKeypath<obj, path extends string> = path extends ""
  ? obj
  : obj extends Record<path, unknown>
    ? obj[path]
    : path extends `${infer current}.${infer rest}`
      ? obj extends Record<current, unknown>
        ? accessAtKeypath<obj[current], rest>
        : never
      : never

export function accessProperty<O, P extends keypaths<O, any>>(
  object: O,
  keypath: P,
): accessAtKeypath<O, P> {
  // @ts-expect-error
  if (!keypath.includes(".")) return object[keypath]

  const [root, ...rest] = keypath.split(".")

  // @ts-expect-error
  return accessProperty(object[root], rest.join("."))
}

export function changeProperty<O, P extends keypaths<O, any>, V>(
  object: O,
  keypath: P,
  newValue: V,
) {
  if (!keypath.includes(".")) {
    // @ts-expect-error
    object[keypath] = newValue
  }

  const [root, ...rest] = keypath.split(".")

  // @ts-expect-error
  return changeProperty(object[root], rest.join("."), newValue)
}

export type MaybePromise<T> = T | Promise<T>
