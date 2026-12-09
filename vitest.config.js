import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    environmentOptions: {
      jsdom: {
        url: "http://localhost/",   // localStorage needs a real origin
        pretendToBeVisual: true,    // provides requestAnimationFrame (tome.js, spells-list.js)
      },
    },
    coverage: {
      provider: "v8",
      include: ["Webpages/*.js"],
      exclude: ["Webpages/*-data.js"],  // data, not code
    },
  },
});
