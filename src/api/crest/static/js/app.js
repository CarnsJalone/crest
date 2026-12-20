// crest client behaviour: Alpine components (local UI state only; the server owns data).
const SPIN_MS = 1500;
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// With no saved choice, follow the OS theme live (the head script set the initial one).
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
  if (localStorage.getItem("crest-theme")) return;
  document.documentElement.dataset.theme = e.matches ? "dark" : "light";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = e.matches ? "#0b1a26" : "#f4f9fa";
});

// Fire-and-forget analytics event to the JSON API (the browser is just another API client).
window.crestEvent = (sid, type, refs, payload) => {
  if (!sid) return;
  fetch(`/api/v1/sessions/${sid}/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, ...(refs || {}), payload: payload || null }),
    keepalive: true,
  }).catch(() => {});
};

// After a boosted navigation keyboard/screen-reader focus would be lost on <body>: move it to
// the new page's heading so the change is announced.
document.addEventListener("htmx:afterSettle", () => {
  const h1 = document.querySelector("main h1");
  if (!h1) return;
  h1.setAttribute("tabindex", "-1");
  h1.focus({ preventScroll: true });
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

document.addEventListener("alpine:init", () => {
  // The principles deck: one card at a time; each card actually seen is logged once.
  // Inside a closed <dialog> nothing is seen until it opens.
  Alpine.data("principlesDeck", (ids, sid) => ({
    i: 0,
    logged: new Set(),
    init() {
      const dialog = this.$el.closest("dialog");
      if (!dialog) return this.seen();
      if (dialog.open) this.seen();
      this.watch = new MutationObserver(() => dialog.open && this.seen());
      this.watch.observe(dialog, { attributes: true, attributeFilter: ["open"] });
    },
    destroy() { this.watch?.disconnect(); },
    seen() {
      const id = ids[this.i];
      if (!id || this.logged.has(id)) return;
      this.logged.add(id);
      crestEvent(sid, "principle_viewed", { principle_id: id });
    },
    next() { this.i = (this.i + 1) % ids.length; this.seen(); },
  }));

  // Theme follows the OS until the user picks one; the choice lives in localStorage.
  Alpine.data("themeToggle", () => ({
    dark: document.documentElement.dataset.theme === "dark",
    toggle() {
      this.dark = !this.dark;
      const theme = this.dark ? "dark" : "light";
      document.documentElement.dataset.theme = theme;
      localStorage.setItem("crest-theme", theme);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
    },
  }));

  // Types a line out once; the full text reserves its space so nothing shifts (CLS).
  Alpine.data("typed", (text) => ({
    shown: "",
    init() {
      if (reduceMotion()) { this.shown = text; return; }
      let i = 0;
      const tick = () => { this.shown = text.slice(0, ++i); if (i < text.length) setTimeout(tick, 38); };
      setTimeout(tick, 250);
    },
  }));

  // "I can't decide": a short shuffle that slows and lands on one option.
  Alpine.data("randomizer", (items) => ({
    items,
    active: null,
    picked: null,
    spinning: false,
    spin() {
      if (this.spinning || !this.items.length) return;
      const target = Math.floor(Math.random() * this.items.length);
      const land = () => {
        this.active = target; this.picked = this.items[target]; this.spinning = false;
        navigator.vibrate?.(30);
        this.$dispatch("crest:picked", { id: this.picked.id, candidates: this.items.length });
      };
      if (reduceMotion()) return land();
      // ~1.5s whatever the list size: a fixed run of steps that ends on the target, easing out.
      this.spinning = true;
      const n = this.items.length;
      const steps = 12 + ((target - 12) % n + n) % n;
      // Ease-out weights, scaled so the whole spin lasts SPIN_MS however many steps it takes.
      const weights = Array.from({ length: steps }, (_, i) => 1 + 3.5 * (i / steps) ** 2);
      const unit = SPIN_MS / weights.reduce((a, b) => a + b, 0);
      let step = 0;
      const tick = () => {
        this.active = step % n;
        if (step === steps) return land();
        setTimeout(tick, weights[step++] * unit);
      };
      tick();
    },
  }));
});
