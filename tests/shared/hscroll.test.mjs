import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  HSCROLL_MIN_THUMB,
  HSCROLL_TRACK_PAD,
  MAX_MEASURE_COLUMNS,
  applyWheelHorizontal,
  clampScrollOffset,
  contentWidth,
  maxScrollOffset,
  maxVisualLength,
  offsetFromThumbDrag,
  offsetFromTrackClick,
  thumbMetrics,
  visualLength,
  wheelHorizontalDelta,
} from "../../mods/awsome-changes/hscroll.js";

describe("hscroll visualLength and maxVisualLength", () => {
  it("measures ASCII, tabs, and wide codepoints", () => {
    assert.equal(visualLength(""), 0);
    assert.equal(visualLength("hello"), 5);
    assert.equal(visualLength("\tfoo", 4), 7);
    assert.equal(visualLength("a\tbc", 4), 6);
    assert.equal(visualLength("\u4e2d\u6587abc"), 7);
  });

  it("caps visualLength at MAX_MEASURE_COLUMNS", () => {
    assert.equal(visualLength("x".repeat(MAX_MEASURE_COLUMNS + 500)), MAX_MEASURE_COLUMNS);
  });

  it("computes maxVisualLength across lines", () => {
    assert.equal(maxVisualLength([]), 0);
    assert.equal(maxVisualLength(["short", "a\tmuch longer line", "\u4e2d\u6587"]), 20);
  });
});

describe("hscroll offset and wheel helpers", () => {
  it("computes contentWidth, maxScrollOffset, and clamps offsets", () => {
    assert.equal(contentWidth(100, 8, 24), 824);
    assert.equal(maxScrollOffset(824, 500), 324);
    assert.equal(maxScrollOffset(400, 500), 0);
    assert.equal(clampScrollOffset(-20, 300), 0);
    assert.equal(clampScrollOffset(500, 300), 300);
    assert.equal(clampScrollOffset(120, 300), 120);
  });

  it("extracts horizontal delta and applies wheel scroll with clamping", () => {
    assert.equal(wheelHorizontalDelta({ delta: { x: -30, y: 10 }, modifiers: {} }), -30);
    assert.equal(wheelHorizontalDelta({ delta: { x: 0, y: -40 }, modifiers: { shift: true } }), -40);
    assert.equal(wheelHorizontalDelta({ delta: { x: 0, y: -40 }, modifiers: { shift: false } }), 0);

    assert.equal(applyWheelHorizontal(0, -50, 200), 50);
    assert.equal(applyWheelHorizontal(180, -50, 200), 200);
    assert.equal(applyWheelHorizontal(20, 50, 200), 0);
  });
});

describe("hscroll thumbMetrics, drag, and track click", () => {
  it("returns null when content fits inside viewport", () => {
    assert.equal(thumbMetrics({ offset: 0, contentW: 400, viewportW: 500, trackW: 500 }), null);
    assert.equal(thumbMetrics({ offset: 0, contentW: 500, viewportW: 500, trackW: 500 }), null);
    assert.equal(thumbMetrics({ offset: 0, contentW: 600, viewportW: 0, trackW: 500 }), null);
  });

  it("computes thumb geometry and clamps minimum thumb width", () => {
    const m = thumbMetrics({ offset: 0, contentW: 10000, viewportW: 200, trackW: 208 });
    assert.ok(m);
    assert.equal(m.innerW, 208 - HSCROLL_TRACK_PAD * 2);
    assert.equal(m.thumbW, HSCROLL_MIN_THUMB);
    assert.equal(m.thumbX, 0);
    assert.equal(m.maxOffset, 9800);

    const end = thumbMetrics({ offset: 9800, contentW: 10000, viewportW: 200, trackW: 208 });
    assert.equal(end.thumbX, end.maxThumbX);
  });

  it("maps thumb drag and track click proportionally to scroll offset", () => {
    const m = thumbMetrics({ offset: 0, contentW: 1000, viewportW: 500, trackW: 508 });
    assert.ok(m);
    assert.equal(offsetFromThumbDrag(0, m.maxThumbX, m.maxThumbX, m.maxOffset), m.maxOffset);
    assert.equal(offsetFromThumbDrag(200, -1000, m.maxThumbX, m.maxOffset), 0);
    assert.equal(offsetFromTrackClick(0, m), 0);
    assert.equal(offsetFromTrackClick(508, m), m.maxOffset);
    const mid = offsetFromTrackClick(254, m);
    assert.ok(mid > 200 && mid < 300);
  });
});
