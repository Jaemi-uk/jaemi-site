import test from "node:test";
import assert from "node:assert/strict";
import { mockComplete } from "../src/index.js";
const h = (n1, n2) => [...Array(n1)].map(() => ({ r: "c", p: 1, t: "I like it" })).concat([...Array(n2)].map(() => ({ r: "c", p: 2, t: "Yes, because" })), [{ r: "e", p: 1, t: "Hello" }]);
test("complete mock: 6+ answers, 2+ in Conversation, not quit, not marked incomplete, 9 minutes by default", () => {
  assert.equal(mockComplete({}, { history: h(4, 2) }), false, "9 minutes by default");
  assert.equal(mockComplete({}, { history: h(4, 2), secs: 560 }), true);
  assert.equal(mockComplete({}, { history: h(4, 2), secs: 560, reading: true }), false, "reading practice is not a spoken mock");
  assert.equal(mockComplete({}, { history: h(4, 2), secs: 560, silent_lines: 1 }), false, "a silent examiner question: not a full mock");
  assert.equal(mockComplete({}, { history: h(4, 2), secs: 560, silent_lines: 0, reading: false }), true);
  assert.equal(mockComplete({}, { history: h(1, 0) }), false, "one answer is not a mock");
  assert.equal(mockComplete({}, { history: h(6, 1) }), false, "needs the Conversation phase");
  assert.equal(mockComplete({}, { history: h(4, 2), early: true }), false, "quit");
  assert.equal(mockComplete({}, { history: h(4, 2), complete: false }), false, "page says incomplete");
  assert.equal(mockComplete({ MOCK_MIN_SECS: "300" }, { history: h(4, 2), secs: 120 }), false);
  assert.equal(mockComplete({ MOCK_MIN_SECS: "300" }, { history: h(4, 2), secs: 400 }), true);
  assert.equal(mockComplete({ MOCK_MIN_SECS: "0" }, { history: h(4, 2) }), true, "0 = off");
});
