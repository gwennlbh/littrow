import { Littrow, Table } from "../src/lib"
import { type } from "arktype"

const db = new Littrow({
  schema: {
    Session: new Table({
      indexes: ["a"],
      documents: type({
        a: "string",
        b: "File",
        c: "Date",
      }),
    }),

    Observation: new Table({
      indexes: ["id", "images[]"],
      documents: type({ id: "string", images: "string[]" }),
    }),
  },
})

await db.open()
db.handle
