import test from "node:test";
import assert from "node:assert/strict";
import { dedupeSay, composeSay, OPEN } from "../src/lines.js";

test("no sentence twice in one turn (Jaemi 24 Dec)", () => {
  assert.equal(dedupeSay("Sorry, I didn't quite follow that. Sorry, I didn't quite follow that. What have you learned in your job as a care worker?"), "Sorry, I didn't quite follow that. What have you learned in your job as a care worker?");
  assert.equal(dedupeSay("Thank you. Thank you."), "Thank you.");
  assert.equal(dedupeSay("Thank you. Thank you for that. Where do you work?"), "Thank you for that. Where do you work?");
  assert.equal(dedupeSay("Thank you. Thank you for telling me. That's the end of the test."), "Thank you for telling me. That's the end of the test.");
  assert.equal(dedupeSay("OK. OK. What do you do?"), "OK. What do you do?");
  assert.equal(dedupeSay("I see. I see you like cooking. Why?"), "I see you like cooking. Why?");
  assert.equal(dedupeSay("That sounds lovely. That's great. Why?"), "That sounds lovely. That's great. Why?");
  assert.equal(dedupeSay("Why? Why is that?"), "Why? Why is that?");
});

test("composeSay: every opener + the same words in 'own' never doubles", () => {
  for (const [id, text] of Object.entries(OPEN)) {
    const r = composeSay({ open: id, own: text + " Where do you work?", line: "none", action: "follow_up" }, { next: "" }, []);
    const once = r.say.split(text).length - 1;
    assert.ok(once <= 1, id + ": " + r.say);
  }
});

test("composeSay: the same opener isn't used again within three turns", () => {
  const hist = [{ r: "e", t: "Thank you. What do you do?" }, { r: "c", t: "I'm a nurse." }, { r: "e", t: "Lovely. Where?" }, { r: "c", t: "Leeds." }];
  const r = composeSay({ open: "o4", own: "", line: "planned", action: "next_question" }, { next: "How long have you lived there?" }, hist);
  assert.equal(r.say, "How long have you lived there?");
});

test("different sentences that start the same way are kept (Jamie 04:02)", () => {
  for (const t of ["I live in London. I live with my family.", "I like music. I like football too.", "I don't. I don't know the town.", "You do? You do.", "Why? Why is that?"]) assert.equal(dedupeSay(t), t);
  assert.equal(dedupeSay("Thank you. Thank you for that. Where do you work?"), "Thank you for that. Where do you work?");
  assert.equal(dedupeSay("Sorry, I didn't quite follow that. Sorry, I didn't quite follow that. What do you do?"), "Sorry, I didn't quite follow that. What do you do?");
});

test("numbers, decimals and times are kept as facts (Jamie 06:04)", () => {
  for (const t of ["I have 2 children. I have 3 children.", "Does it take 10 minutes? Does it take 15 minutes?", "I lived here in 2020. I lived here in 2023.", "It starts at 9:30. It starts at 10:30.", "It costs 2.50 pounds. It costs 3.50 pounds."]) assert.equal(dedupeSay(t), t);
  assert.equal(dedupeSay("I have 2 children. I have 2 children. How about you?"), "I have 2 children. How about you?");
  assert.equal(dedupeSay("It starts at 9:30. It starts at 9:30."), "It starts at 9:30.");
});

test("currency signs are kept as facts (Jamie 24 Dec 09:01)", () => {
  assert.equal(dedupeSay("I pay £20. I pay $20."), "I pay £20. I pay $20.");
  assert.equal(dedupeSay("It costs €5. It costs £5."), "It costs €5. It costs £5.");
  assert.equal(dedupeSay("It costs £5. It costs £5."), "It costs £5.");
});

test("a repeat with no space between sentences is still caught", () => {
  assert.equal(dedupeSay("Thank you.Thank you. What do you do?"), "Thank you. What do you do?");
  assert.equal(dedupeSay("I live in the U.K. and I like it."), "I live in the U.K. and I like it.");
  assert.equal(dedupeSay("It costs 2.50 a day."), "It costs 2.50 a day.");
});
