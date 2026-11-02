// Copies base44/functions/*/entry.ts into .build/functions so they can all run inside one
// server process. Two mechanical rewrites, nothing else is changed:
//   Deno.serve(handler)   ->  registered with the server instead of opening its own port
//   'base44:runtime'      ->  server/lib/runtime.ts (secrets.get / waitUntil)
//
// Run: deno task build-functions   (the Docker build does this automatically)

const ROOT = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const SRC = `${ROOT}/base44`;
const OUT = `${ROOT}/.build`;

await Deno.remove(OUT, { recursive: true }).catch(() => {});
await Deno.mkdir(`${OUT}/functions`, { recursive: true });

async function copyDir(from: string, to: string) {
  await Deno.mkdir(to, { recursive: true });
  for await (const e of Deno.readDir(from)) {
    if (e.isDirectory) await copyDir(`${from}/${e.name}`, `${to}/${e.name}`);
    else await Deno.copyFile(`${from}/${e.name}`, `${to}/${e.name}`);
  }
}
/** Rewrites applied to every copied .ts/.js file. `depth` = folders below .build. */
function rewrite(code: string, depth: number): string {
  const up = "../".repeat(depth + 1);
  return code
    .replace(/\bDeno\.serve\s*\(/g, "(globalThis as any).__b44register(import.meta.url, ")
    .replace(/(['"])base44:runtime\1/g, `'${up}server/lib/runtime.ts'`)
    .replace(/(['"])https:\/\/deno\.land\/std@[^'"]*\/encoding\/base64\.ts\1/g, `'${up}server/lib/std-base64.ts'`);
}

await copyDir(`${SRC}/shared`, `${OUT}/shared`).catch(() => {});
for await (const e of Deno.readDir(`${OUT}/shared`)) {
  if (!/\.(ts|js)$/.test(e.name)) continue;
  const p = `${OUT}/shared/${e.name}`;
  await Deno.writeTextFile(p, rewrite(await Deno.readTextFile(p), 1));
}

let n = 0, serve = 0, def = 0;
const problems: string[] = [];
for await (const e of Deno.readDir(`${SRC}/functions`)) {
  if (!e.isDirectory) continue;
  const dir = `${SRC}/functions/${e.name}`;
  const entry = ["entry.ts", "entry.js", "index.ts", "index.js"].find((f) => {
    try { Deno.statSync(`${dir}/${f}`); return true; } catch { return false; }
  });
  if (!entry) { problems.push(`${e.name}: no entry file`); continue; }
  let code = await Deno.readTextFile(`${dir}/${entry}`);
  const hasServe = /\bDeno\.serve\s*\(/.test(code);
  const hasDefault = /export\s+default\s+/.test(code);
  code = rewrite(code, 2);
  await copyDir(dir, `${OUT}/functions/${e.name}`);
  await Deno.writeTextFile(`${OUT}/functions/${e.name}/entry.ts`, code);
  if (entry !== "entry.ts") await Deno.remove(`${OUT}/functions/${e.name}/${entry}`).catch(() => {});
  n++;
  if (hasServe) serve++;
  else if (hasDefault) def++;
  else problems.push(`${e.name}: neither Deno.serve nor export default`);
}

console.log(`built ${n} functions (${serve} Deno.serve, ${def} export default) into ${OUT}/functions`);
if (problems.length) {
  console.warn("problems:\n  " + problems.join("\n  "));
  Deno.exit(1);
}
