/* eslint-disable @typescript-eslint/no-require-imports -- Standalone CommonJS test harness. */
const assert = require("node:assert/strict");
const { loader, MemoryStorage } = require("./check-storage-regressions.cjs");

const window = Object.assign(new EventTarget(), { localStorage: new MemoryStorage() });
const browserRecords = window.localStorage;
const load = loader({ "@/lib/browser-records": {
  browserRecords,
  browserRecordKeys: () => [...browserRecords.data.keys()],
} }, { window, Event });
const reviews = load("@/lib/period-reviews");

assert.deepEqual(reviews.periodRange("weekly", "2026-12-20"), { start: "2026-12-14", end: "2026-12-20" });
assert.deepEqual(reviews.periodRange("weekly", "2027-01-01"), { start: "2026-12-28", end: "2027-01-03" });
assert.deepEqual(reviews.periodRange("monthly", "2028-02-15"), { start: "2028-02-01", end: "2028-02-29" });
assert.equal(reviews.periodRange("monthly", "2026-02-30"), null);
reviews.savePeriodReview("weekly", "2026-12-20", "第一版", ["photo"]);
reviews.savePeriodReview("weekly", "2026-12-15", "修改后", ["photo"]);
reviews.savePeriodReview("monthly", "2026-12-20", "月总结", []);
assert.equal(reviews.listPeriodReviews("weekly").length, 1);
assert.equal(reviews.findPeriodReview("weekly", "2026-12-14").content, "修改后");
assert.equal(reviews.listPeriodReviews("monthly").length, 1);
reviews.deletePeriodReview("weekly", "2026-12-14");
assert.equal(reviews.listPeriodReviews("weekly").length, 0);
assert.equal(reviews.listPeriodReviews("monthly").length, 1);
console.log("PASS period reviews: boundaries, editing, history and deletion");
