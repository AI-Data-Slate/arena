import { describe, expect, it } from 'vitest';
import { isIgnorableConsoleError } from '../e2e/live/console-filter';

describe('live e2e console allowlist', () => {
  it('ignores only Chrome autofocus note for a button or input', () => {
    expect(
      isIgnorableConsoleError(
        'Blocked autofocusing on a <button> element in a cross-origin subframe.',
      ),
    ).toBe(true);
    expect(
      isIgnorableConsoleError(
        'Blocked autofocusing on a <input> element in a cross-origin subframe.',
      ),
    ).toBe(true);
  });

  it('does not ignore other elements, reworded notes or real errors', () => {
    for (const text of [
      'Blocked autofocusing on a <div> element in a cross-origin subframe.',
      'Blocked autofocusing on a <button> element in a cross-origin subframe',
      'Uncaught TypeError: x is not a function',
      'Failed to load resource: the server responded with a status of 404',
      'xx Blocked autofocusing on a <button> element in a cross-origin subframe.',
    ])
      expect(isIgnorableConsoleError(text), text).toBe(false);
  });
});
