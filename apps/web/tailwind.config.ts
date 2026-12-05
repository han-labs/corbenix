import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        vellum: "#EFE6D2",
        ivory: "#FAF6EC",
        parchment: "#E5DAC2",
        "aged-stone": "#C9B99B",
        "iron-ink": "#2C261F",
        "muted-stone": "#645A4D",
        "forest-moss": "#334633",
        "forest-deep": "#273627",
        "forest-ink": "#2B3A2B",
        "sidebar-ink": "#F5F0E3",
        "sidebar-muted": "#CBD4C6",
        olive: "#8FA368",
        "olive-tint": "#EBF0DF",
        "olive-ink": "#3E5224",
        plum: "#887499",
        "plum-tint": "#EFEBF4",
        "plum-ink": "#4E3D5E",
        ochre: "#C28446",
        "ochre-tint": "#F8EEE2",
        "ochre-ink": "#854D1A",
        "slate-blue": "#6C8396",
        "slate-tint": "#EAEFF4",
        "slate-ink": "#384F63",
        "wax-crimson": "#A64B4B",
        "crimson-tint": "#F9ECEC",
        "crimson-ink": "#842E2E",
      },
      boxShadow: {
        codex: "0 2px 6px rgba(56, 48, 36, 0.06)",
      },
      fontFamily: {
        serif: ['"Newsreader"', "Georgia", "serif"],
        sans: ['"Inter"', "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
