import { scope, type, type Type } from "arktype"

import {
  HTTPRequest,
  ID,
  ImageDimensions,
  MIMEType,
  NamespacedMetadataID,
  NamespacedMetadataOptionID,
  Probability,
  References,
} from "./schemas/common.ts"
import {
  EXIFField,
  MetadataEnumVariant,
  MetadataError,
  MetadataInDatabase,
  MetadataMergeMethod,
  MetadataType as MetadataTypeSchema,
  MetadataValue,
  MetadataValues,
} from "./schemas/metadata.ts"
import {
  CustomNeuralNetworkSchema,
  ModelDetectionOutputShapes,
  ModelInput,
  ModelInputAudio,
  ModelInputImage,
  ModelOutputClassification,
} from "./schemas/neural.ts"
import {
  AudioFile as AudioFileSchema,
  ImageFile as ImageFileSchema,
  ImagePreviewFile as ImagePreviewFileSchema,
  Image as ImageSchema,
  Observation as ObservationSchema,
  Sound as SoundSchema,
} from "./schemas/observations.ts"
import {
  ExportsFilepathTemplateObservation,
  Protocol as ProtocolSchema,
} from "./schemas/protocols.ts"
import { Session as SessionSchema } from "./schemas/sessions.ts"
import { normalizeSearchStrings } from "./search.ts"
import { clamp, ensureArray } from "./utils.ts"

export function generateId(table: string): string {
  return (
    table.slice(0, 1).toLowerCase() + Math.random().toString(36).slice(2, 9)
  )
}

if (import.meta.vitest) {
  const { test, expect } = import.meta.vitest
  test("generateId", () => {
    const id1 = generateId("Protocol")
    const id2 = generateId("Image")
    const id3 = generateId("Observation")

    expect(id1.charAt(0)).toBe("p")
    expect(id2.charAt(0)).toBe("i")
    expect(id3.charAt(0)).toBe("o")

    expect(id1.length).toBe(8) // 1 + 7 random chars
    expect(id2.length).toBe(8)
    expect(id3.length).toBe(8)

    // Should be different each time
    expect(generateId("Protocol")).not.toBe(generateId("Protocol"))

    // Should only contain lowercase letters and digits (base36)
    expect(/^[a-z0-9]+$/.test(id1)).toBe(true)
    expect(/^[a-z0-9]+$/.test(id2)).toBe(true)
  })
}

const ImageFile = table(["id", "sessionId", "remoteId"], ImageFileSchema)

const ImagePreviewFile = table(
  ["id", "sessionId", "remoteId"],
  ImagePreviewFileSchema,
)

const AudioFile = table(["id", "sessionId", "remoteId"], AudioFileSchema)

const MetadataValueFile = table(
  ["id", "sessionId"],
  type({
    id: ID,
    sessionId: ID,
    // File-in-IndexedDB is not supported on Safari
    // see https://stackoverflow.com/a/46331687/9943464
    // bug confirmed via Playwright testing
    // file: 'File',
    // @deprecated use #lib//storage/backend.ts:binaryStorage instead
    bytes: 'ArrayBuffer | "migrated"',
    filename: "string",
    contentType: MIMEType,
    size: ["number", "@", "in bytes"],
    lastModifiedAt: "string.date.iso",
    // TODO: add metadataId and index by it.
    // will be useful in e.g. listing metadata value files for upload in EcoSignal
  }),
)

const Image = table(["id", "addedAt", "sessionId", "fileId"], ImageSchema)

const Sound = table(["id", "addedAt", "sessionId", "fileId"], SoundSchema)

const Observation = table(
  ["id", "addedAt", "sessionId", "images[]", "sounds[]"],
  ObservationSchema,
)

const Session = table(["id", "remoteId"], SessionSchema)

const Metadata = table("id", MetadataInDatabase)

const MetadataOption = table(
  [
    "id",
    "kobocollectId",
    "namespacedLabel",
    "namespacedExtraKeys[]",
    "_narrowableIn[]",
    "_search[]",
  ],
  MetadataEnumVariant.and({
    /** ID of the form namespaced_metadata_id:key */
    id: NamespacedMetadataOptionID,
    /** label, prefixed by namespaced_metadata_id: */
    namespacedLabel: NamespacedMetadataOptionID,
    /** extraKeys, prefixed by namespaced_metadata_id: */
    namespacedExtraKeys: NamespacedMetadataOptionID.array(),
    metadataId: NamespacedMetadataID,
    /** For search purposes: to search for something, we get all keys of that index and do a fuzzy search on them */
    _search: ["string[]", "=", () => []],
  }),
  {
    searchIndex({ label, synonyms }) {
      return [label, ...(synonyms ?? [])]
    },
  },
)

const Protocol = table("id", ProtocolSchema)

const Settings = table(
  "id",
  type({
    id: '"defaults" | "user"',
    protocols: References,
    submitIssuesVia: '"form" | "github" = "form"',
    cropperSidebarCollapsed: "boolean = false",
    timerSounds: "boolean = true",
    /** Use the crash-safe AAC format for audio recording instead of M4A */
    audioCaptureUseAAC: "boolean = true",
    beamupPreferences: scope({ ID })
      .type({
        "[ID]": {
          enable: "boolean",
          email: "string.email | null",
        },
      })
      .default(() => ({})),
    sessionsDirectory: type({
      platform: type.enumerated("local", "kobotoolbox", "ecosignal"),
      account: "string | undefined",
      protocol: "string | undefined",
      filters: {
        search: "string",
        by: type.enumerated("me", "everyone"),
        "at?": {
          start: "string.date.iso.parse",
          end: "string.date.iso.parse",
        },
      },
    }).default(() => ({
      platform: "local",
      account: undefined,
      protocol: undefined,
      filters: {
        search: "",
        by: "me",
      },
    })),
    enableWebGPU: "boolean = false",
    theme: type.enumerated("dark", "light", "auto"),
    gridSize: type.number.pipe((n) => clamp(n, 0.5, 2)),
    notifications: "boolean | null = null",
    language: type.enumerated("fr", "en").default(
      (): "fr" | "en" => {
        // TODO(2025-10-04): remove paraglide migration after a while

        try {
          const fromParaglide = localStorage.getItem("PARAGLIDE_LOCALE")

          if (fromParaglide === "fr" || fromParaglide === "en") {
            localStorage.removeItem("PARAGLIDE_LOCALE")
            return fromParaglide
          }
        } catch (e) {
          // ReferenceError => localStorage not defined => not in browser => isok
          if (!(e instanceof ReferenceError))
            console.warn("Error migrating from PARAGLIDE_LOCALE ", e)
        }

        try {
          return "fr"
        } catch (e) {
          console.warn("Error getting navigator.language, defaulting to fr", e)
          return "fr"
        }
      },
    ),
    showInputHints: "boolean",
    debugMode: "boolean = false",
    cropAutoNext: "boolean = false",
    // TODO: revert back to smart default (before https://github.com/cigaleapp/cigale/commit/81af290cb3b50f6d62ec5274b109958b84f769fb)
    // for now this causes too many OOM crashes...
    parallelism: "number = 1",
    gallerySort: type({
      direction: type.enumerated("asc", "desc"),
      key: type.enumerated("filename", "date"),
    })
      .configure({ deprecated: true })
      .default(() => ({
        direction: "asc",
        key: "date",
      })),
    autoUpdateProtocols: type("Record<string, boolean>").default(() => ({})),
  }),
)

const BeamupCorrection = table(
  ["id"],
  type({
    id: ID,
    client: { version: "string" },
    protocol: Protocol.pick("id", "version", "beamup"),
    metadata: Metadata.pick("id", "type"),
    subject: {
      "image?": Image.pick("id"),
      "observation?": Observation.pick("id"),
      "unknown?": { id: "string" },
      // TODO
      contentHash: "null",
      // contentHash: SHA1Hash.or('null'),
    },
    "file?": ImageFile.pick(
      "id",
      /* TODO  'contentHash', */ "filename",
      "contentType",
      "dimensions",
    ),
    before: MetadataValue,
    after: MetadataValue,
    occurredAt: "string.date.iso.parse",
    email: "string.email | null",
  }),
)

const Account = table(
  "id",
  type({
    id: "string",
    username: "string",
    displayName: "string",
    avatarURL: "string.url.parse | undefined",
    profileURL: "string.url.parse | undefined",
    addedAt: ["string.date.iso.parse", "=", () => new Date().toISOString()],
  }).and(
    type.or(
      {
        type: '"kobotoolbox"',
        token: "string",
      },
      {
        type: '"ecosignal"',
        password: "string",
        domain: "string.url",
        userId: "number.integer",
        color: "string",
      },
    ),
  ),
)

const CustomNeuralNetwork = table(["id"], CustomNeuralNetworkSchema)

export const Schemas = {
  ID,
  ExportsFilepathTemplateObservation,
  Probability,
  MetadataValues,
  MetadataValue,
  MetadataError,
  Image,
  ModelInput,
  ModelInputImage,
  ModelInputAudio,
  ModelOutputEnum: ModelOutputClassification,
  ModelDetectionOutputShapes,
  Observation,
  Session,
  MetadataTypeSchema,
  MetadataMergeMethod,
  MetadataEnumVariant,
  Metadata,
  Protocol,
  Settings,
  EXIFField,
  HTTPRequest,
  Account,
  CustomNeuralNetwork,
  BeamupCorrection,
  AudioFile,
  Sound,
}

export const NO_REACTIVE_STATE_TABLES = [
  "ImageFile",
  "ImagePreviewFile",
  "MetadataOption",
  "MetadataValueFile",
  "BeamupCorrection",
] as const

const SESSION_DEPENDENT_TABLES = [
  "ImageFile",
  "ImagePreviewFile",
  "AudioFile",
  "MetadataValueFile",
  "Image",
  "Sound",
  "Observation",
] as const

export const BINARY_CONTENT_TABLES = [
  "ImageFile",
  "ImagePreviewFile",
  "AudioFile",
  "MetadataValueFile",
  "CustomNeuralNetwork",
] as const

export function isReactiveTable(
  name: keyof typeof Tables,
): name is Exclude<
  keyof typeof Tables,
  (typeof NO_REACTIVE_STATE_TABLES)[number]
> {
  return !(NO_REACTIVE_STATE_TABLES as readonly string[]).includes(name)
}

export function isSessionDependentReactiveTable(
  name: keyof typeof Tables,
): name is Extract<
  keyof typeof Tables,
  (typeof SESSION_DEPENDENT_TABLES)[number]
> &
  Exclude<keyof typeof Tables, (typeof NO_REACTIVE_STATE_TABLES)[number]> {
  return (
    isReactiveTable(name) &&
    (SESSION_DEPENDENT_TABLES as readonly string[]).includes(name)
  )
}

export const Tables = {
  Image,
  Sound,
  ImageFile,
  ImagePreviewFile,
  AudioFile,
  MetadataValueFile,
  Observation,
  Session,
  Metadata,
  MetadataOption,
  Protocol,
  Settings,
  Account,
  CustomNeuralNetwork,
  BeamupCorrection,
}

/**
 * keyPaths expanded to an array.
 * Every element is an index to be created.
 * Indexes are dot-joined paths to keys in the objects.
 * First index is given as the keyPath argument when creating the object store instead.
 * Indexes with '[]' at the end are multivariate indexes, meaning they index arrays of values instead of single values.
 */
function table<S extends Type>(
  keyPaths: string | string[],
  schema: S,
  options?: {
    /** Undefined means empty array, string means single-element array. Function to compute a value for a _search column */
    searchIndex?: (
      object: S["inferIn"],
    ) => undefined | string | Array<string | undefined | null>
  },
) {
  const expandedKeyPaths = Array.isArray(keyPaths)
    ? keyPaths.map((keyPath) => keyPath)
    : [keyPaths]

  return schema.configure({
    table: {
      indexes: expandedKeyPaths,
      searchIndex(object: S["inferIn"]) {
        if (!options?.searchIndex) return []
        const result = options.searchIndex(object)
        if (!result) return []

        return ensureArray(result)
          .map((s) => normalizeSearchStrings(s ?? ""))
          .filter((v) => Boolean(v))
      },
    },
  })
}

/**
 * Returns a comparator to sort objects by their id property
 * If both IDs are numeric, they are compared numerically even if they are strings
 */
export const idComparator = (
  a: string | number | { id: string | number },
  b: string | number | { id: string | number },
): number => {
  if (typeof a === "object" && "id" in a)
    return idComparator(a.id, b as unknown as { id: string | number })
  if (typeof b === "object" && "id" in b)
    return idComparator(a as unknown as { id: string | number }, b.id)

  a = a as string | number
  b = b as string | number

  if (typeof a === "number" && typeof b === "number") return a - b

  if (typeof a === "number") return -1
  if (typeof b === "number") return 1

  if (/^\d+$/.test(a) && /^\d+$/.test(b)) return Number(a) - Number(b)
  return a.localeCompare(b)
}

export type DBIn = {
  [table in keyof typeof Tables]: (typeof Tables)[table]["inferIn"]
}

export type ID = typeof ID.infer

export type Probability = typeof Probability.infer

export type MetadataValue = typeof MetadataValue.infer

export type MetadataValues = typeof MetadataValues.infer

export type MetadataError = typeof MetadataError.infer

export type Image = typeof Image.infer

export type Observation = typeof Observation.infer

export type Session = typeof Session.infer

export type MetadataType = typeof MetadataTypeSchema.infer

export type MetadataMergeMethod = typeof MetadataMergeMethod.infer

export type MetadataEnumVariant = typeof MetadataEnumVariant.infer

export type Metadata = typeof Metadata.infer

export type Protocol = typeof Protocol.infer

export type ModelInput = typeof ModelInput.infer

export type ModelDetectionOutputShapes = typeof ModelDetectionOutputShapes.infer

export type Settings = typeof Settings.infer

export type HTTPRequest = typeof HTTPRequest.infer

export type EXIFField = typeof EXIFField.infer

export type ImageFile = typeof ImageFile.infer

export type ImagePreviewFile = typeof ImagePreviewFile.infer

export type Dimensions = typeof ImageDimensions.infer

export type DimensionsInput = typeof ImageDimensions.inferIn

export type MetadataValueFile = typeof MetadataValueFile.infer

export type Account = typeof Account.infer

export type BeamupCorrection = typeof BeamupCorrection.infer

export type Sound = typeof Sound.infer

export type AudioFile = typeof AudioFile.infer
