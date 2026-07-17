// Lives here, not index.ts, to break the index<->replay import cycle:
// replay.ts needs ENGINE_VERSION and index.ts re-exports replay.ts.
export const ENGINE_VERSION = "0.0.6";
