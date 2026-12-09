// Lighthouse CI configuration for Sparks of Dynasty (docs/TESTING-AND-CI.md Section 6)
module.exports = {
  ci: {
    collect: {
      staticDistDir: "_site",
      numberOfRuns: 3,
      // With staticDistDir, URLs must be full http://localhost/ addresses;
      // LHCI swaps in the port of the server it starts.
      url: [
        "http://localhost/index.html",             // tome animation
        "http://localhost/character-sheet.html",   // ~770 KB of script
        "http://localhost/shops.html",
        "http://localhost/general-store.html",
        "http://localhost/spells-complete.html",
        "http://localhost/fireball.html",          // a typical content page
      ],
      settings: { preset: "desktop" },
    },
    assert: {
      assertions: {
        "categories:performance": ["error", { minScore: 0.85, aggregationMethod: "median" }],
        "categories:accessibility": ["error", { minScore: 0.9, aggregationMethod: "median" }],
        "largest-contentful-paint": ["error", { maxNumericValue: 2500, aggregationMethod: "median" }],
        // Layout shift starts as a warning while header loading via jQuery is still in place.
        "cumulative-layout-shift": ["warn", { maxNumericValue: 0.1, aggregationMethod: "median" }],
        "total-blocking-time": ["error", { maxNumericValue: 300, aggregationMethod: "median" }],
      },
    },
    upload: { target: "temporary-public-storage" },
  },
};
