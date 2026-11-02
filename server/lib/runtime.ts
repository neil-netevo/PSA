// Stand-in for Base44's `base44:runtime` module used by a few backend functions.

export const secrets = {
  get(name: string): string | undefined {
    return Deno.env.get(name) ?? undefined;
  },
  has(name: string): boolean {
    return Deno.env.get(name) !== undefined;
  },
};

/** Run work after the response has been sent. Errors are logged, never thrown. */
export function waitUntil(p: Promise<unknown>): void {
  Promise.resolve(p).catch((e) => console.error("waitUntil task failed:", e));
}

export default { secrets, waitUntil };
