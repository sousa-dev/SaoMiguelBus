import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

/**
 * Every sheet in the app dims the screen behind it and closes on a tap outside.
 * Both come from one style. `StyleSheet.absoluteFillObject` is not exported by
 * this version of React Native, so spreading it produced an empty style and a
 * scrim with no size: nothing dimmed, and taps outside the panel fell through
 * to whatever was behind. TypeScript flagged it; the app kept running.
 */
const sheet = readFileSync(join(process.cwd(), 'components/ui/Sheet.tsx'), 'utf8');

describe('sheet scrim', () => {
  it('covers the screen with explicit edges', () => {
    const scrim = sheet.slice(sheet.indexOf('scrim: {'), sheet.indexOf('panel: {'));
    for (const edge of ['top: 0', 'right: 0', 'bottom: 0', 'left: 0']) {
      assert.match(scrim, new RegExp(edge), `the scrim must pin ${edge}`);
    }
    assert.match(scrim, /position: 'absolute'/, 'the scrim must be absolutely positioned');
  });

  it('does not reach for a StyleSheet helper React Native no longer exports', () => {
    assert.doesNotMatch(
      sheet.replace(/\/\*[\s\S]*?\*\//g, ''),
      /absoluteFillObject/,
      'StyleSheet.absoluteFillObject is undefined at runtime — spreading it ' +
        'silently yields an empty style',
    );
  });

  it('closes on a tap outside the panel', () => {
    assert.match(
      sheet,
      /style=\{\[styles\.scrim[\s\S]{0,120}onPress=\{dismissable \? onClose : undefined\}/,
      'the scrim must be the thing that closes a dismissable sheet',
    );
  });
});
