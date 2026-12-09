const JQUERY_SHIM = `
window.$ = window.jQuery = function (arg) {
  if (typeof arg === "function") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", arg);
    } else {
      arg();
    }
    return;
  }
  return {
    load(url) {
      fetch(url)
        .then((r) => r.text())
        .then((html) => {
          const el = typeof arg === "string" ? document.querySelector(arg) : arg;
          if (!el) return;
          el.innerHTML = html;
          el.querySelectorAll("script").forEach((oldScript) => {
            const s = document.createElement("script");
            if (oldScript.src) s.src = oldScript.src;
            else s.textContent = oldScript.textContent;
            oldScript.replaceWith(s);
          });
        });
    },
  };
};
`;

/**
 * Intercept Google CDN jQuery requests so tests run deterministically offline
 * while still loading a-header.html and executing its inline script.
 */
export async function stubJquery(page) {
  await page.route("**/jquery.min.js", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: JQUERY_SHIM,
    })
  );
}
