const test = require("node:test");
const assert = require("node:assert/strict");
const { defaults, validate, ascending, maxOptions, maxLength } = require("../public/estimates");

test("sorts hours, workdays and weeks by duration, keeping ties stable", () => {
  const options = ["?", "1w", "2d", "12h", "1,5d", "1d", "30m", "2h", "90min", "10h"];
  assert.deepEqual(options.sort(ascending),
    ["30m", "90min", "2h", "1d", "10h", "12h", "1,5d", "2d", "1w", "?"]);
  assert.deepEqual([...defaults].sort(ascending), defaults);
});

test("sorts story points numerically, with labels at the end", () => {
  assert.deepEqual(["13", "5", "0", "?", "1.5", "2"].sort(ascending),
    ["0", "1.5", "2", "5", "13", "?"]);
});

test("accepts distinct estimates and rejects invalid lists", () => {
  assert.equal(validate(defaults), null);
  assert.equal(validate(["1h", "?", "☕"]), null);
  assert.equal(validate(["1h", "1H"]), "duplicate");
  for (const invalid of [null, "abc", [], ["1"], ["a", 2], ["1", ""], [" ", "1"],
    ["a", "a "], ["1", "b\nc"], ["a", "x".repeat(maxLength + 1)],
    Array.from({ length: maxOptions + 1 }, (_, i) => String(i))]) {
    assert.ok(validate(invalid));
  }
});
