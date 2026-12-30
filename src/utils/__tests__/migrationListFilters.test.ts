import { describe, expect, it } from 'vitest';
import { groupFor, PAGE_SIZE, pageForSkip, patchListParams, readListFilters, safeReturnSearch } from '../migrationListFilters';

const read = (qs: string) => readListFilters(new URLSearchParams(qs));

describe('readListFilters', () => {
  it('defaults to no filters', () => {
    expect(read('')).toEqual({ tab: 'migrations', source: 'all', search: '', runnerId: undefined, pairId: undefined, attention: undefined, skip: 0 });
  });

  it('reads every filter', () => {
    const f = read('tab=failed&source=APP_STORE&q=%20jane%20&runner=7&pair=abc&attention=stuck&page=3');
    expect(f).toMatchObject({ tab: 'failed', source: 'APP_STORE', search: 'jane', runnerId: '7', pairId: 'abc', skip: 2 * PAGE_SIZE });
  });

  it.each([
    ['unknown tab', 'tab=bogus', { tab: 'migrations' }],
    ['the old All tab', 'tab=all', { tab: 'migrations' }],
    ['the old Active tab', 'tab=active', { tab: 'migrations' }],
    ['unknown source', 'source=nope', { source: 'all' }],
    ['non-numeric runner', 'runner=abc', { runnerId: undefined }],
    ['negative runner', 'runner=-4', { runnerId: undefined }],
    ['zero runner', 'runner=0', { runnerId: undefined }],
    ['runner with junk', 'runner=7;DROP', { runnerId: undefined }],
    ['page zero', 'page=0', { skip: 0 }],
    ['negative page', 'page=-2', { skip: 0 }],
    ['fractional page', 'page=2.5', { skip: 0 }],
    ['text page', 'page=abc', { skip: 0 }],
    ['unknown attention', 'attention=zzz', { attention: undefined }],
    ['blank pair', 'pair=%20', { pairId: undefined }],
  ])('ignores %s', (_n, qs, expected) => {
    expect(read(qs)).toMatchObject(expected);
  });

  it('caps the search and pair length', () => {
    expect(read(`q=${'a'.repeat(500)}`).search).toHaveLength(100);
    expect(read(`pair=${'b'.repeat(500)}`).pairId).toHaveLength(64);
  });

  it('round-trips special characters in the search', () => {
    const search = 'a&b=c #d é 日本 %';
    const params = patchListParams(new URLSearchParams(), { q: search });
    expect(readListFilters(new URLSearchParams(params.toString())).search).toBe(search);
  });
});

describe('groupFor', () => {
  it('asks for migrations only by default, and keeps partial success out of completed', () => {
    expect(groupFor(read(''))).toBe('migrations');
    expect(groupFor(read('tab=completed'))).toBe('completed_only');
    expect(groupFor(read('tab=draft'))).toBe('draft');
  });

  it('lets an attention filter choose its own statuses unless a tab is picked', () => {
    expect(groupFor(read('attention=stuck'))).toBeUndefined();
    expect(groupFor(read('attention=stuck&tab=running'))).toBe('running');
  });
});

describe('patchListParams', () => {
  it('leaves defaults out of the URL', () => {
    expect(patchListParams(new URLSearchParams('tab=failed'), { tab: 'migrations' }).toString()).toBe('');
  });

  it('keeps unrelated keys such as the date range', () => {
    expect(patchListParams(new URLSearchParams('range=7d&page=4'), { tab: 'failed' }).toString()).toBe('range=7d&tab=failed');
  });

  it('goes back to the first page when a filter changes', () => {
    expect(patchListParams(new URLSearchParams('tab=failed&page=5'), { q: 'x' }).has('page')).toBe(false);
  });

  it('keeps the page when only the page changes', () => {
    expect(patchListParams(new URLSearchParams('tab=failed&page=5'), { page: '6' }).get('page')).toBe('6');
  });

  it('drops page 1, and removes a cleared filter', () => {
    expect(patchListParams(new URLSearchParams('runner=3'), { runner: undefined, page: '1' }).toString()).toBe('');
  });
});

describe('pageForSkip', () => {
  it('maps offsets to 1-based pages', () => {
    expect([0, 20, 40].map(pageForSkip)).toEqual([undefined, '2', '3']);
  });
});

describe('safeReturnSearch', () => {
  it('passes the list filters through', () => {
    expect(safeReturnSearch('?tab=failed&q=jane&range=7d')).toBe('?tab=failed&q=jane&range=7d');
  });

  it('drops keys the list does not own', () => {
    expect(safeReturnSearch('?tab=failed&redirect=https://evil.test&x=1')).toBe('?tab=failed');
  });

  it.each([[undefined], [null], [42], [{}], [''], ['tab=failed'], ['https://evil.test/?tab=failed'], ['//evil.test'], ['?' + 'a'.repeat(700)]])(
    'refuses %p',
    (value) => {
      expect(safeReturnSearch(value)).toBe('');
    },
  );
});
