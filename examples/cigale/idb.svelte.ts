import { scope, type } from "arktype"
import { Indexable, Littrow, Table, table } from "../../src/lib.js"
import {
  ID,
  MIMEType,
  NamespacedMetadataID,
  NamespacedMetadataOptionID,
  References,
} from "./schemas/common"
import {
  MetadataEnumVariant,
  MetadataInDatabase,
  MetadataValue,
} from "./schemas/metadata.ts"
import { CustomNeuralNetworkSchema } from "./schemas/neural.ts"
import {
  AudioFile as AudioFileSchema,
  ImageFile as ImageFileSchema,
  ImagePreviewFile as ImagePreviewFileSchema,
  Image as ImageSchema,
  Observation as ObservationSchema,
  Sound as SoundSchema,
} from "./schemas/observations.ts"
import { Protocol as ProtocolSchema } from "./schemas/protocols.ts"
import { Session as SessionSchema } from "./schemas/sessions.ts"
import { clamp } from "./utils.ts"
import { SvelteReactivity } from "../../src/svelte/adapter.svelte.ts"

const ImageFile = table({
  indexes: ["id", "sessionId", "remoteId"],
  documents: ImageFileSchema,
})

const ImagePreviewFile = table({
  indexes: ["id", "sessionId", "remoteId"],
  documents: ImagePreviewFileSchema,
})

const AudioFile = table({
  indexes: ["id", "sessionId", "remoteId"],
  reactivity: sessionwise(),
  documents: AudioFileSchema,
})

const MetadataValueFile = table({
  indexes: ["id", "sessionId"],
  documents: type({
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
})

const Image = table({
  indexes: ["id", "addedAt", "sessionId", "fileId"],
  reactivity: sessionwise(),
  documents: ImageSchema,
})

const Sound = table({
  indexes: ["id", "addedAt", "sessionId", "fileId"],
  reactivity: sessionwise(),
  documents: SoundSchema,
})

const Observation = table({
  indexes: ["id", "addedAt", "sessionId", "images[]", "sounds[]"],
  reactivity: sessionwise(),
  documents: ObservationSchema,
})

const Session = table({
  indexes: ["id", "remoteId"],
  reactivity: "svelte",
  documents: SessionSchema,
})

const Metadata = table({ indexes: ["id"], documents: MetadataInDatabase })

const MetadataOption = table({
  indexes: [
    "id",
    "namespacedLabel",
    "namespacedExtraKeys[]",
    "_narrowableIn[]",
  ],
  search: {
    keys: ["label", "synonyms"],
  },
  documents: MetadataEnumVariant.and({
    /** ID of the form namespaced_metadata_id:key */
    id: NamespacedMetadataOptionID,
    /** label, prefixed by namespaced_metadata_id: */
    namespacedLabel: NamespacedMetadataOptionID,
    /** extraKeys, prefixed by namespaced_metadata_id: */
    namespacedExtraKeys: NamespacedMetadataOptionID.array(),
    metadataId: NamespacedMetadataID,
  }),
})

const Protocol = table({
  indexes: ["id"],
  reactivity: "svelte",
  documents: ProtocolSchema,
})

const Settings = table({
  indexes: ["id"],
  reactivity: "svelte",
  documents: type({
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
    language: type.enumerated("fr", "en").default((): "fr" | "en" => {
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
    }),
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
})

const BeamupCorrection = table({
  indexes: ["id"],
  documents: type({
    id: ID,
    client: { version: "string" },
    protocol: Protocol.schema.pick("id", "version", "beamup"),
    metadata: Metadata.schema.pick("id", "type"),
    subject: {
      "image?": Image.schema.pick("id"),
      "observation?": Observation.schema.pick("id"),
      "unknown?": { id: "string" },
      // TODO
      contentHash: "null",
      // contentHash: SHA1Hash.or('null'),
    },
    "file?": ImageFile.schema.pick(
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
})

const Account = table({
  indexes: ["id"],
  reactivity: "svelte",
  documents: type({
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
})

const CustomNeuralNetwork = table({
  indexes: ["id"],
  reactivity: "svelte",
  documents: CustomNeuralNetworkSchema,
})

export const previewingPrNumber: number | null =
  import.meta.env.previewingPrNumber === "null"
    ? null
    : (import.meta.env.previewingPrNumber ?? null)

export const db = new Littrow({
  version: 24,
  databaseName: previewingPrNumber
    ? `previews/pr-${previewingPrNumber}`
    : "database",

  migrations: [], // TODO
  schema: {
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
  },
})

export const tables = db.tables

export type DBIn = typeof db.Stored
export type DBOut = typeof db.Docs

async function refreshTables() {
  for (const table of Object.values(db.tables)) {
  }
}

class SessionDependentReactivity extends SvelteReactivity {
  async refresh(table: Table<any, any, any>) {
    const sessionId = localStorage.getItem("currentSessionId")
    if (!sessionId) {
      this.state.clear()
      return
    }

    this.state.clear()
    for await (const { primaryKey } of table.listKeys("sessionId", sessionId)) {
      const pk = primaryKey as Indexable
      const object = await table.get(pk)
      this.state.set(pk, object)
    }
  }
}

function sessionwise() {
  return new SessionDependentReactivity()
}
