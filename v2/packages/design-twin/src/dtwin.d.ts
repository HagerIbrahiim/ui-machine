/** The one part of Design Twin used here. Its own sources need Bun's types, so they are not type checked. */
declare module '@design-twin/dtwin/src/write-out.ts' {
  /** Writes one export into `<outDir>/` (screen, variables, assets, indexes). */
  export function writeAny(outDir: string, reply: object): unknown;
}
