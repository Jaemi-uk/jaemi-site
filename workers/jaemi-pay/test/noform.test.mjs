// Jaemi 30 Dec 19:22: the examiner never asks about the Topic Form itself ("Why did you put 'the hardest part' on your form?").
import { test } from "node:test";
import assert from "node:assert/strict";
import { turnProblem } from "../src/examiner.js";
const b = { phase: 1, topic: "My job as a care worker", points: ["How I started", "The hardest part"], next: "What's the hardest part?" };
const hist = [{ r: "e", t: "Can you tell me how you started?" }, { r: "c", t: "I started three years ago." }];
for (const own of ["Why did you put 'the hardest part' on your form?", "You've written 'a normal day' on your form. Tell me more.", "I see you wrote 'hardest part'. What do you mean?"])
  test("form question is sent back: " + own, () => assert.match(turnProblem({ open: "o1", own, line: "none", action: "follow_up" }, b, hist, false, "I started three years ago."), /Topic Form/));
test("a content question is fine", () => assert.equal(turnProblem({ open: "o1", own: "What do you enjoy most about your job?", line: "none", action: "follow_up" }, b, hist, false, "I started three years ago."), ""));
