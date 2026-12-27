function parseISOSafe(datestring: string): Date | undefined {
  const date = new Date(datestring)
  if (Number.isNaN(date.valueOf())) return undefined
  return date
}
