(function () {
  var PREF_KEY = "hk_lang_pref";
  if (localStorage.getItem(PREF_KEY)) return;

  // The whole path, so a page inside a folder (such as /services/...) keeps its folder.
  var path = window.location.pathname.replace(/\/index\.html$/, "/");

  fetch("https://ipapi.co/json/")
    .then(function (r) { return r.json(); })
    .then(function (data) {
      var country = data && data.country_code;
      var target = null;
      if (country === "ES") target = "es";
      else if (country === "FR") target = "fr";
      if (!target) {
        // Remember the answer so the lookup is not repeated on every page.
        if (country) localStorage.setItem(PREF_KEY, "en");
        return;
      }
      localStorage.setItem(PREF_KEY, target);
      // Keep any ?utm=... tags so visit sources are still counted.
      window.location.href = "/" + target + path + window.location.search + window.location.hash;
    })
    .catch(function () { /* geolocation unavailable, stay on English */ });
})();
