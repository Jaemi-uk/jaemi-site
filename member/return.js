/* Jaemi Member: cancel navigation is available without signing in. */
(function (host) {
  'use strict';
  const MEMBER = /^\/member(?:\/zh)?\/?$/;
  const COURSE = /^\/education\/(?:zh\/)?life-in-the-uk\/$/;
  function safeTarget(value, base, cancel) {
    if (!value || typeof value !== 'string') return null;
    try {
      const site = new URL(base || 'https://jaemispace.com/');
      const u = new URL(value, site);
      const path = decodeURIComponent(u.pathname);
      const local = /^(localhost|127\.0\.0\.1)$/.test(site.hostname) && u.origin === site.origin;
      if (!(u.origin === 'https://jaemispace.com' || local) || u.username || u.password) return null;
      if (path.startsWith('//') || MEMBER.test(path)) return null;
      // Returning to a locked lesson immediately reopens the sign-in gate.
      // Keep the post-login lesson in `next`, but cancel to its public plan.
      if (cancel && COURSE.test(u.pathname) && /^#lesson-(?:[3-9]|10)$/.test(u.hash)) u.hash = '';
      return u.href;
    } catch (_) { return null; }
  }
  function resolveTarget(search, referrer, base, zh) {
    const q = new URLSearchParams(search || '');
    return safeTarget(q.get('return'), base, true) || safeTarget(referrer, base, true) ||
      safeTarget(q.get('next'), base, true) || new URL(zh ? '/education/zh/' : '/education/', base).href;
  }
  const api = { safeTarget, resolveTarget };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!host || !host.document) return;
  host.JaemiMemberNavigation = Object.freeze(api);
  const d = host.document;
  const selectedLanguage = new URLSearchParams(host.location.search).get('lang');
  const zh = selectedLanguage === 'zh' || (selectedLanguage !== 'en' &&
    (/\/zh\//.test(host.location.pathname) || d.documentElement.lang.startsWith('zh')));
  const href = resolveTarget(host.location.search, d.referrer, host.location.href, zh);
  const previous = safeTarget(d.referrer, host.location.href, true);
  d.querySelectorAll('[data-member-cancel]').forEach(a => {
    a.href = href;
    a.addEventListener('click', e => {
      // Browser Back can preserve the existing page/quiz through the back-forward cache.
      // A new tab, locale hop, direct link or locked lesson uses the explicit safe href.
      const rawPrevious = safeTarget(d.referrer, host.location.href, false);
      const samePage = previous && new URL(previous).pathname === new URL(href).pathname && new URL(previous).search === new URL(href).search;
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && samePage &&
          rawPrevious === previous && host.history.length > 1) {
        e.preventDefault(); host.history.back();
      }
    });
  });
})(typeof window === 'undefined' ? null : window);
