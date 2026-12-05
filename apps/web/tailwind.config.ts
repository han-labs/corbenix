import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        vellum: "#F6F1E7",
        ivory: "#FFFDF8",
        parchment: "#EFE8D8",
        "aged-stone": "#D8D1C5",
        "iron-ink": "#23232A",
        "muted-stone": "#5C5A57",
        "castle-slate": "#45454E",
        "heraldic-teal": "#274C5B",
        "wax-crimson": "#9B2C2C",
        "crimson-tint": "#FDF2F2",
        "burnished-gold": "#9A6700",
        "gold-tint": "#FEF9EC",
        verdigris: "#22664D",
        "verdigris-tint": "#EEF7F3",
      },
      fontFamily: {
        serif: ['"Newsreader"', "Georgia", "serif"],
        sans: ['"Inter"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
