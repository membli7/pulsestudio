import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCropDimensions,
  buildCssFilter,
  ASPECT_RATIOS,
  FILTER_PRESETS,
  DEFAULT_ADJUSTMENTS,
  SAMPLE_TEMPLATES,
} from '../src/lib/photoEditor.js';

test('calculateCropDimensions returns full dimensions when targetRatio is null or unset', () => {
  const result = calculateCropDimensions(1920, 1080, null);
  assert.deepEqual(result, { x: 0, y: 0, width: 1920, height: 1080 });
});

test('calculateCropDimensions crops wide landscape into 1:1 square centered', () => {
  const result = calculateCropDimensions(1600, 1000, 1);
  assert.equal(result.width, 1000);
  assert.equal(result.height, 1000);
  assert.equal(result.x, 300);
  assert.equal(result.y, 0);
});

test('calculateCropDimensions crops tall portrait into 1:1 square centered', () => {
  const result = calculateCropDimensions(1000, 1600, 1);
  assert.equal(result.width, 1000);
  assert.equal(result.height, 1000);
  assert.equal(result.x, 0);
  assert.equal(result.y, 300);
});

test('calculateCropDimensions crops correctly for 16:9 landscape aspect ratio', () => {
  const result = calculateCropDimensions(1000, 1000, 16 / 9);
  assert.equal(result.width, 1000);
  assert.equal(result.height, 563);
  assert.equal(result.x, 0);
  assert.equal(result.y, 219);
});

test('calculateCropDimensions handles zero or invalid input gracefully', () => {
  const result = calculateCropDimensions(0, 0, 1);
  assert.deepEqual(result, { x: 0, y: 0, width: 0, height: 0 });
});

test('buildCssFilter returns "none" for default unaltered adjustments', () => {
  const filterStr = buildCssFilter(DEFAULT_ADJUSTMENTS);
  assert.equal(filterStr, 'none');
});

test('buildCssFilter combines brightness, contrast and saturation into valid CSS filter string', () => {
  const filterStr = buildCssFilter({
    brightness: 110,
    contrast: 125,
    saturation: 140,
    blur: 2,
    sepia: 15,
    grayscale: 0,
    invert: 0,
    warmth: 20,
  });
  assert.ok(filterStr.includes('brightness(110%)'));
  assert.ok(filterStr.includes('contrast(125%)'));
  assert.ok(filterStr.includes('saturate(140%)'));
  assert.ok(filterStr.includes('blur(2px)'));
  assert.ok(filterStr.includes('sepia('));
});

test('buildCssFilter formats cool negative warmth with hue-rotate', () => {
  const filterStr = buildCssFilter({
    warmth: -30,
  });
  assert.ok(filterStr.includes('hue-rotate(-18deg)'));
});

test('FILTER_PRESETS contains curated social color profiles', () => {
  assert.ok(FILTER_PRESETS.length >= 6);
  const ids = FILTER_PRESETS.map((p) => p.id);
  assert.ok(ids.includes('normal'));
  assert.ok(ids.includes('vivid'));
  assert.ok(ids.includes('warm'));
  assert.ok(ids.includes('cool'));
  assert.ok(ids.includes('monochrome'));
});

test('SAMPLE_TEMPLATES provides ready-to-use SVG data URIs', () => {
  assert.ok(SAMPLE_TEMPLATES.length >= 3);
  for (const tpl of SAMPLE_TEMPLATES) {
    assert.ok(tpl.id);
    assert.ok(tpl.title);
    assert.ok(tpl.url.startsWith('data:image/svg+xml'));
  }
});
