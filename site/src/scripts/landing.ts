import { inView, stagger } from "motion";

const root = document.documentElement;
const reduce = matchMedia("(prefers-reduced-motion: reduce)");

// Theme toggle: same key and attribute as Starlight, so the choice carries into the docs.
document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const next = root.dataset.theme === "light" ? "dark" : "light";
    root.dataset.theme = next;
    try {
      localStorage.setItem("starlight-theme", next);
    } catch {
      /* storage blocked: the choice lasts for this page only */
    }
  });
});

// Copy buttons.
document.querySelectorAll<HTMLButtonElement>("[data-copy]").forEach((btn) => {
  const label = btn.querySelector("span");
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(btn.dataset.copy ?? "");
      if (label) label.textContent = "Copied";
    } catch {
      if (label) label.textContent = "Press Ctrl+C";
    }
    setTimeout(() => label && (label.textContent = "Copy"), 1800);
  });
});

// Reveals: CSS handles the motion, inView decides when. Siblings stagger by 60ms.
if (!reduce.matches) {
  document.querySelectorAll<HTMLElement>("[data-stagger]").forEach((group) => {
    const kids = [...group.querySelectorAll<HTMLElement>(".rv")];
    const delay = stagger(0.06);
    kids.forEach((el, i) => el.style.setProperty("--d", `${delay(i, kids.length)}s`));
  });
  document.querySelectorAll<HTMLElement>(".rv").forEach((el) => {
    inView(el, () => {
      el.classList.add("in");
    });
  });
} else {
  document.querySelectorAll(".rv").forEach((el) => el.classList.add("in"));
}

// Hero video: one clip per theme, only the visible one plays. Pause button, paused for reduced motion, paused when offscreen.
const videos = [...document.querySelectorAll<HTMLVideoElement>("[data-hero-video]")];
const toggle = document.querySelector<HTMLButtonElement>("[data-hero-toggle]");
if (videos.length && toggle) {
  const root = document.documentElement;
  const current = () => videos.find((v) => v.classList.contains(root.dataset.theme === "light" ? "l" : "d")) ?? videos[0];
  let userPaused = reduce.matches;
  let onscreen = true;
  const sync = () => {
    const paused = current().paused;
    toggle.classList.toggle("paused", paused);
    toggle.setAttribute("aria-label", paused ? "Play video" : "Pause video");
  };
  const apply = () => {
    const active = current();
    for (const v of videos) {
      if (v !== active || userPaused || !onscreen) v.pause();
      else void v.play().catch(() => {});
    }
    sync();
  };
  if (userPaused) for (const v of videos) v.removeAttribute("autoplay");
  toggle.addEventListener("click", () => {
    userPaused = !current().paused;
    apply();
  });
  for (const v of videos) {
    v.addEventListener("play", sync);
    v.addEventListener("pause", sync);
  }
  new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  new IntersectionObserver((entries) => {
    onscreen = entries.some((e) => e.isIntersecting);
    apply();
  }).observe(videos[0].parentElement as Element);
  apply();
}

// Layout map and gallery highlight each other.
const zones = [...document.querySelectorAll<SVGElement>("a.zone[data-mods]")];
const cards = [...document.querySelectorAll<HTMLElement>(".card[data-mod]")];
const clear = () => {
  zones.forEach((z) => z.classList.remove("on"));
  cards.forEach((c) => c.classList.remove("on"));
};
const lightZone = (z: SVGElement) => {
  clear();
  z.classList.add("on");
  const ids = (z.dataset.mods ?? "").split(" ");
  cards.filter((c) => ids.includes(c.dataset.mod ?? "")).forEach((c) => c.classList.add("on"));
};
zones.forEach((z) => {
  z.addEventListener("mouseenter", () => lightZone(z));
  z.addEventListener("focus", () => lightZone(z));
  z.addEventListener("mouseleave", clear);
  z.addEventListener("blur", clear);
});
cards.forEach((c) => {
  const light = () => {
    clear();
    c.classList.add("on");
    zones.filter((z) => (z.dataset.mods ?? "").split(" ").includes(c.dataset.mod ?? "")).forEach((z) => z.classList.add("on"));
  };
  c.addEventListener("mouseenter", light);
  c.addEventListener("focusin", light);
  c.addEventListener("mouseleave", clear);
  c.addEventListener("focusout", clear);
});
