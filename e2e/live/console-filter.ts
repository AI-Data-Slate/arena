/**
 * Chrome's own intervention note when a sandboxed (opaque-origin) game frame has an `autofocus`
 * control. The site's `sandbox="allow-scripts allow-pointer-lock"` causes it and the game is
 * unaffected. The match is deliberately exact (English Chrome wording); if Chrome rewords it the
 * live check fails loudly on the unfiltered message, and `tests/console-filter.test.ts` pins the
 * wording this allowlist covers.
 */
const AUTOFOCUS_NOTE =
  /^Blocked autofocusing on a <(?:button|input)> element in a cross-origin subframe\.$/;

export function isIgnorableConsoleError(text: string): boolean {
  return AUTOFOCUS_NOTE.test(text);
}
