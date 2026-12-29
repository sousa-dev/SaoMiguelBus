import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { buildKnownPlaces } from '@/lib/known-place';
import { foldStopName } from '@/lib/stop-match';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const screen = read('app/(tabs)/transit/index.tsx');
const card = read('features/transit/components/DidYouMean.tsx');

describe('known places', () => {
  const known = buildKnownPlaces([{ name: 'Lagoa (Alminhas)' }, { name: 'Achadinha' }]);

  it('knows each stop and its village, whatever the case or accents', () => {
    for (const name of ['Lagoa (Alminhas)', 'lagoa', 'ACHADINHA']) {
      assert.ok(known.has(foldStopName(name)), name);
    }
  });

  it('does not know a name still being typed', () => {
    for (const name of ['', 'lag', 'lagoal', 'achad']) {
      assert.ok(!known.has(foldStopName(name)), name);
    }
  });
});

// Source-text checks, like the other screen guards: there is no renderer here.
describe('typing after a search', () => {
  it('goes through the handlers that stop half-typed names from searching', () => {
    assert.match(screen, /onOriginChange=\{editOrigin\}/);
    assert.match(screen, /onDestinationChange=\{editDestination\}/);
    for (const side of ['origin', 'destination']) {
      assert.match(
        screen,
        new RegExp(
          `if \\(value !== ${side} && !knownPlaces\\.has\\(foldStopName\\(value\\)\\)\\) \\{\\s*setSearchEnabled\\(false\\)`,
        ),
      );
    }
  });
});

describe('DidYouMean', () => {
  it('replaces the empty message and searches like any other pick', () => {
    assert.match(screen, /suggestions \? \(\s*<DidYouMean[\s\S]*?onPick=\{applySearch\}/);
    assert.match(screen, /const suggestions = showEmptyResults \? search\.suggestions : undefined;/);
  });

  it('replaces only the side the name belongs to', () => {
    assert.match(card, /onPick\(name, destination\)/);
    assert.match(card, /onPick\(origin, name\)/);
  });

  it('carries the suggestions from the API to the screen', () => {
    assert.match(read('lib/api.ts'), /data\.suggestions \? \{ suggestions: data\.suggestions \}/);
    assert.match(read('features/transit/hooks/useOfflineSearch.ts'), /suggestions: rawQuery\.data\?\.suggestions/);
  });
});
