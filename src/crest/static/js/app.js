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

document.addEventListener("alpine:init", () => {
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

  // Countdown with a wave that crests at the midpoint. Keeps the screen awake while running.
  // Time comes from a deadline, so a throttled background tab can't make it drift.
  Alpine.data("waveTimer", (seconds) => ({
    total: seconds,
    left: seconds,
    running: false,
    started: false,
    deadline: 0,
    lock: null,
    timer: null,
    get progress() { return 1 - this.left / this.total; },
    get pastCrest() { return this.progress >= 0.5; },
    get label() {
      const m = Math.floor(this.left / 60), s = this.left % 60;
      return `${m}:${String(s).padStart(2, "0")}`;
    },
    init() {
      this.onVisible = () => { if (this.running && document.visibilityState === "visible") { this.tick(); this.keepAwake(); } };
      document.addEventListener("visibilitychange", this.onVisible);
    },
    tick() {
      this.left = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000));
      if (this.left === 0) this.finish();
    },
    async keepAwake() {
      try {
        const lock = await navigator.wakeLock?.request("screen");
        if (!this.running) { lock?.release(); return; }
        this.lock?.release();
        this.lock = lock;
      } catch { /* unsupported or refused */ }
    },
    start() {
      if (this.running || this.left === 0) return;
      this.running = true;
      this.deadline = Date.now() + this.left * 1000;
      this.timer = setInterval(() => this.tick(), 250);
      if (!this.started) {
        this.started = true;
        this.$dispatch("crest:timer-started", { seconds: this.total });
      }
      this.keepAwake();
    },
    pause() {
      this.running = false;
      clearInterval(this.timer);
      this.lock?.release(); this.lock = null;
    },
    finish() {
      this.pause();
      navigator.vibrate?.(200);
      this.$dispatch("crest:timer-completed", { seconds: this.total });
    },
    destroy() { this.pause(); document.removeEventListener("visibilitychange", this.onVisible); },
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
