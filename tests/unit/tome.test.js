import { describe, it, expect, beforeEach, vi } from "vitest";

function setupTomeDom({ reducedMotion, top = 0, offsetHeight = 2000 }) {
  document.body.innerHTML = "<div id='tome'><div class='tome-cover'></div></div>";
  const tome = document.getElementById("tome");
  Object.defineProperty(tome, "offsetHeight", { value: offsetHeight, configurable: true });
  let currentTop = top;
  tome.getBoundingClientRect = () => ({ top: currentTop });
  window.matchMedia = vi.fn().mockReturnValue({ matches: reducedMotion });
  return {
    tome,
    setTop(nextTop) {
      currentTop = nextTop;
    },
  };
}

beforeEach(() => {
  vi.resetModules();
});

describe("tome.js", () => {
  it("adds is-static and skips live scroll state when prefers-reduced-motion is enabled", async () => {
    const { tome } = setupTomeDom({ reducedMotion: true });
    await import("../../Webpages/tome.js");

    expect(tome.classList.contains("is-static")).toBe(true);
    expect(tome.classList.contains("is-live")).toBe(false);
    expect(tome.style.getPropertyValue("--open")).toBe("");
  });

  it("opens the tome (--open = 1, is-open) when scrolled to the end", async () => {
    const { tome, setTop } = setupTomeDom({ reducedMotion: false, top: 0, offsetHeight: 2000 });
    await import("../../Webpages/tome.js");

    expect(tome.classList.contains("is-live")).toBe(true);
    expect(tome.classList.contains("is-open")).toBe(false);
    expect(parseFloat(tome.style.getPropertyValue("--open"))).toBe(0);

    // Scroll to the end: total = 2000 - window.innerHeight
    const total = 2000 - window.innerHeight;
    setTop(-total);
    window.dispatchEvent(new Event("scroll"));

    await new Promise((resolve) => window.requestAnimationFrame(resolve));

    expect(parseFloat(tome.style.getPropertyValue("--open"))).toBe(1);
    expect(tome.classList.contains("is-open")).toBe(true);
    expect(tome.querySelector(".tome-cover").getAttribute("aria-hidden")).toBe("true");
  });
});
