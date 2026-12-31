/* Free places on a course: shows how many are really left, read from the live offer (never typed), and changes
   the wording by itself when they have gone. Words: "offer" in _home/courses.json. Built by _home/courses.py. */
(function () {
  "use strict";
  var ids = {};
  [].forEach.call(document.querySelectorAll("[data-offer]"), function (x) { ids[x.getAttribute("data-offer")] = 1; });
  Object.keys(ids).forEach(function (id) {
    fetch("https://api.jaemispace.com/v1/offer/" + id, { credentials: "omit", cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (o) {
        if (!o || !o.mode) return;                       // no answer: the page keeps the words without a number
        var n = o.places_left, open = o.mode === "free_places" && n > 0;
        [].forEach.call(document.querySelectorAll('[data-offer="' + id + '"]'), function (x) {
          var when = x.getAttribute("data-when");
          if (when) x.hidden = (when === "open") !== open;
          var gone = x.getAttribute("data-gone-href");
          if (gone && !open) x.setAttribute("href", gone);
          if (open && x.hasAttribute("data-left"))
            x.textContent = (n === 1 && x.getAttribute("data-one") || x.getAttribute("data-left")).replace("{n}", n);
        });
      }).catch(function () {});
  });
})();
