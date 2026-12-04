// what3words addresses: stored as "word.word.word" (lower case, no slashes), shown as "///word.word.word".
/** Tidy what someone typed or pasted ("///Filled.Count.Soap", "https://w3w.co/filled.count.soap") into "filled.count.soap". */
export function normaliseW3w(v) {
  const s = String(v || "").trim().toLowerCase()
    .replace(/^https?:\/\/(www\.)?(w3w\.co|what3words\.com)\//, "")
    .replace(/^\/+/, "").replace(/[\s。｡]+/g, ".").replace(/\.+/g, ".").replace(/^\.|\.$/g, "");
  return s;
}
export const isW3w = (v) => /^\p{L}+\.\p{L}+\.\p{L}+$/u.test(normaliseW3w(v));
