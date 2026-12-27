import { type } from "arktype"
import { Littrow, table } from "../src/lib"

const db = new Littrow({
  version: 1,
  migrations: [],
  schema: {
    Session: table({
      indexes: ["a"],
      documents: type({
        a: "string",
        b: "File",
        c: "Date",
      }),
    }),

    Observation: table({
      indexes: ["id", "images[]"],
      documents: type({ id: "string", images: "string[]" }),
    }),
  },
})

await db.open()
db.handle
