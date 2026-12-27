// Progressive-enhancement submit handler for forms posting JSON to our own
// /api/* endpoints (replaces the old @formspree/ajax client-side library).
// Expects: a hidden honeypot input named "_gotcha", and .form-status.ok /
// .form-status.err elements for success/error messaging.
// Spam filter: sends how long the form was open, and shows Cloudflare Turnstile
// when /api/form-config says it is switched on (see server/middleware/spamGuard.js).
document.addEventListener("DOMContentLoaded", function () {
  var forms = document.querySelectorAll("form[data-ajax-form]");
  if (!forms.length) return;
  var opened = Date.now();
  var widgets = new Map();

  function addRobotChecks(siteKey) {
    var script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = function () {
      forms.forEach(function (form) {
        var button = form.querySelector("button[type=submit]");
        if (!button) return;
        var anchor = button.closest(".intake-nav") || button;
        var box = document.createElement("div");
        box.style.margin = "0 0 16px";
        anchor.parentNode.insertBefore(box, anchor);
        widgets.set(form, window.turnstile.render(box, { sitekey: siteKey, theme: "light", size: "flexible" }));
      });
    };
    document.head.appendChild(script);
  }

  fetch("/api/form-config")
    .then(function (res) { return res.json(); })
    .then(function (config) { if (config.turnstileSiteKey) addRobotChecks(config.turnstileSiteKey); })
    .catch(function () {});

  forms.forEach(function (form) {
    var statusOk = form.querySelector(".form-status.ok");
    var statusErr = form.querySelector(".form-status.err");
    var submitBtn = form.querySelector("button[type=submit]");

    form.addEventListener("submit", function (e) {
      e.preventDefault();

      if (statusOk) statusOk.removeAttribute("data-active");
      if (statusErr) {
        statusErr.removeAttribute("data-active");
        statusErr.textContent = "";
      }

      var honeypot = form.querySelector('[name="_gotcha"]');
      if (honeypot && honeypot.value) {
        form.reset();
        if (statusOk) statusOk.setAttribute("data-active", "");
        return;
      }

      // Fields with multiple inputs sharing a name (checkbox groups) collect
      // into an array; everything else stays a plain string.
      var data = {};
      new FormData(form).forEach(function (value, key) {
        if (Object.prototype.hasOwnProperty.call(data, key)) {
          data[key] = [].concat(data[key], value);
        } else {
          data[key] = value;
        }
      });

      data.elapsed = String(Math.round((Date.now() - opened) / 1000));

      if (submitBtn) submitBtn.disabled = true;

      fetch(form.getAttribute("action"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })
        .then(function (res) {
          return res.json().then(function (body) {
            if (!res.ok) throw new Error(body.error || "Something went wrong. Please try again.");
            return body;
          });
        })
        .then(function () {
          form.reset();
          if (statusOk) statusOk.setAttribute("data-active", "");
          if (form.dataset.gaEvent && typeof gtag === "function") gtag("event", form.dataset.gaEvent);
          if (form.dataset.gaEvent && window.posthog && typeof window.posthog.capture === "function") {
            window.posthog.capture(form.dataset.gaEvent, { form_action: form.getAttribute("action"), page_path: window.location.pathname });
          }
        })
        .catch(function (err) {
          if (statusErr) {
            statusErr.textContent = err.message || "Something went wrong. Please try again.";
            statusErr.setAttribute("data-active", "");
          }
        })
        .finally(function () {
          if (submitBtn) submitBtn.disabled = false;
          // Each robot-check pass works once, so get a fresh one for the next try.
          if (widgets.has(form)) window.turnstile.reset(widgets.get(form));
        });
    });
  });
});
