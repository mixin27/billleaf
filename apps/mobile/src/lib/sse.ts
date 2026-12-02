/**
 * Splits a Server-Sent Events byte stream into messages: feed it text as
 * it arrives, get back each message's `data` (comments and other fields
 * are skipped). Pure, so it's tested without a network.
 */
export function sseParser() {
  let buffer = ""
  return (chunk: string): string[] => {
    buffer += chunk.replace(/\r\n/g, "\n")
    const out: string[] = []
    let i: number
    while ((i = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, i)
      buffer = buffer.slice(i + 2)
      const data = block
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).replace(/^ /, ""))
      if (data.length) out.push(data.join("\n"))
    }
    return out
  }
}
