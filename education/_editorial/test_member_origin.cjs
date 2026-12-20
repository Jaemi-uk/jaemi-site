/* Run the actual pre-auth rememberMemberOrigin code with fictional anchors only. */
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const full=fs.readFileSync(__dirname+'/../../member/account.js','utf8');
const source=full.slice(full.indexOf('const here ='),full.indexOf('const esc ='));
assert(source.includes('function rememberMemberOrigin'));
function anchor(href,marked){return{href,hasAttribute(k){return k==='data-member-current'&&marked}}}
let cases=0;
for(const base of['https://jaemispace.com/education/topics/career-change/find-jobs-official-portals/?view=cards#section-5','https://jaemispace.com/education/zh/topics/driving/theory-test/?mode=practice#section-5','https://jaemispace.com/education/zh/topics/?q=work#results']){
 const location={href:base,hash:new URL(base).hash,origin:new URL(base).origin};
 const canonical=base.split('?')[0].split('#')[0];
 const marked=anchor('/member/?next='+encodeURIComponent(canonical)+'&return='+encodeURIComponent(canonical)+'#login',true);
 const explicit=anchor('/member/?next='+encodeURIComponent('https://jaemispace.com/education/life-in-the-uk/')+'&return='+encodeURIComponent('https://jaemispace.com/education/'),false);
 const hostile=anchor('https://evil.example/member/?next=unsafe',true);
 const other=anchor('/contact/',true),listeners={};
 const ctx={URL,encodeURIComponent,location,document:{querySelectorAll(){return[marked,explicit,hostile,other]},addEventListener(n,f){listeners[n]=f}}};
 vm.runInNewContext(source,ctx);
 function check(){const u=new URL(marked.href);assert.equal(u.searchParams.get('next'),location.href);assert.equal(u.searchParams.get('return'),location.href);assert.equal(u.hash,'#login');cases++}
 check();
 location.href=base.replace(/#.*$/,'#section-9');location.hash='#section-9';
 listeners.click({target:{closest(){return marked}}});check();
 location.href=base.replace(/#.*$/,'#section-12');location.hash='#section-12';
 listeners.contextmenu({target:{closest(){return marked}}});check();
 assert.equal(new URL(explicit.href).searchParams.get('next'),'https://jaemispace.com/education/life-in-the-uk/');
 assert.equal(new URL(explicit.href).searchParams.get('return'),'https://jaemispace.com/education/');
 assert.equal(hostile.href,'https://evil.example/member/?next=unsafe');assert.equal(other.href,'/contact/');cases+=4;
}
console.log('ACTUAL MEMBER ORIGIN PASS: '+cases+' fictional cases; query/locale/live hash/load/click/contextmenu; explicit-course and hostile targets unchanged; no auth');
