// The approved design is the public default.
export function isStitch(path: string) {
  return !/^\/(admin|api)(?:\/|$)/.test(path);
}
