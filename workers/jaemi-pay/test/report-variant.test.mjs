import test from "node:test";
import assert from "node:assert/strict";
import { sameEnglish } from "../src/examiner.js";
// Jamie 23 Dec: the report "corrected" grammatical English ("talking with my friends").
test("accepted variants are not mistakes", () => {
  assert.equal(sameEnglish("because I was talking with my friends", "because I was talking to my friends"), true);
  assert.equal(sameEnglish("We go there on the weekend.", "We go there at the weekend."), true);
  assert.equal(sameEnglish("I like it.", "I like it"), true);
});
test("real corrections stay", () => {
  assert.equal(sameEnglish("I live here since March", "I've lived here since March"), false);
  assert.equal(sameEnglish("I go to London last year", "I went to London last year"), false);
});
