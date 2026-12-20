const assert = require('node:assert/strict');
const {safeTarget, resolveTarget} = require('../../member/return.js');
const base = 'https://jaemispace.com/member/';
const article = 'https://jaemispace.com/education/topics/settling-in-the-uk/evisa/#steps';
const lesson = 'https://jaemispace.com/education/life-in-the-uk/#lesson-3';
assert.equal(safeTarget(article,base,true),article);
assert.equal(safeTarget(lesson,base,false),lesson);
assert.equal(safeTarget(lesson,base,true),'https://jaemispace.com/education/life-in-the-uk/');
assert.equal(resolveTarget('?return='+encodeURIComponent(article)+'&next='+encodeURIComponent(lesson),'',base,false),article);
assert.equal(resolveTarget('?next='+encodeURIComponent(lesson),'',base,false),'https://jaemispace.com/education/life-in-the-uk/');
assert.equal(resolveTarget('?next='+encodeURIComponent(lesson),article,base,false),article);
assert.equal(resolveTarget('?return=https%3A%2F%2Fevil.example%2F&next='+encodeURIComponent(article),'',base,false),article);
for (const u of ['https://evil.example/','//evil.example/','javascript:alert(1)','https://jaemispace.com.evil.example/','https://user:pass@jaemispace.com/education/','https://jaemispace.com/member/','https://jaemispace.com/member/zh/']) assert.equal(safeTarget(u,base,true),null,u);
assert.equal(resolveTarget('','','https://jaemispace.com/member/zh/',true),'https://jaemispace.com/education/zh/');
assert.equal(safeTarget('https://jaemispace.com/robots/guides/best-first-robot/',base,true),'https://jaemispace.com/robots/guides/best-first-robot/');
assert.equal(safeTarget('https://jaemispace.com/member/privacy/',base,true),'https://jaemispace.com/member/privacy/');

assert.equal(safeTarget("https://jaemispace.com/%6dember/", "https://jaemispace.com/", true), null);
console.log('MEMBER RETURN OK: article/deep-link, source vs next, locked-lesson loop, locale fallback, other Jaemi sections, unsafe URLs');

require("./test_generated_member_return.cjs");
