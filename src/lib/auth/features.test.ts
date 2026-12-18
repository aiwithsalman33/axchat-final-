import { describe, expect, it } from 'vitest';

import { FEATURES, featureForPath, hasFeature, parseFeatures } from './features';

describe('member features', () => {
  it('parseFeatures keeps known keys in order, collapses "everything" to null', () => {
    expect(parseFeatures(null)).toBeNull();
    expect(parseFeatures(['deals', 'inbox', 'deals'])).toEqual(['inbox', 'deals']);
    expect(parseFeatures([])).toEqual([]);
    expect(parseFeatures([...FEATURES])).toBeNull();
    expect(parseFeatures(['inbox', 'billing'])).toBeUndefined();
    expect(parseFeatures('inbox')).toBeUndefined();
    expect(parseFeatures(undefined)).toBeUndefined();
  });

  it('hasFeature: owners and "null" see everything, others only their list', () => {
    expect(hasFeature('owner', [], 'inbox')).toBe(true);
    expect(hasFeature('agent', null, 'flows')).toBe(true);
    expect(hasFeature('agent', ['inbox'], 'inbox')).toBe(true);
    expect(hasFeature('agent', ['inbox'], 'deals')).toBe(false);
    expect(hasFeature('admin', [], 'contacts')).toBe(false);
  });

  it('featureForPath maps pages (and their sub-pages) to features', () => {
    expect(featureForPath('/inbox')).toBe('inbox');
    expect(featureForPath('/pipelines/123')).toBe('deals');
    expect(featureForPath('/broadcasts/new')).toBe('broadcasts');
    expect(featureForPath('/flowsx')).toBeNull();
    expect(featureForPath('/dashboard')).toBeNull();
    expect(featureForPath('/settings')).toBeNull();
  });
});
