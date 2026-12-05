import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        vellum: "#F4EFE3",
        ivory: "#FCF9F2",
        parchment: "#ECE4D3",
        "aged-stone": "#D6CBB8",
        "aged-bronze": "#B8A88C",
        "iron-ink": "#23232A",
        "muted-stone": "#57534E",
        "castle-slate": "#3A3A44",
        "castle-deep": "#2D2D35",
        "sidebar-ink": "#F4F0E8",
        "sidebar-muted": "#D3CBC0",
        "antique-gold": "#C49B55",
        "sidebar-gold": "#E0BA73",
        "burnished-gold": "#A67C37",
        "gold-ink": "#855814",
        "gold-tint": "#FEF9EC",
        "heraldic-teal": "#274C5B",
        "wax-crimson": "#8E2A2A",
        "crimson-tint": "#FDF2F2",
        verdigris: "#255E49",
        "verdigris-tint": "#EEF7F3",
      },
      boxShadow: {
        manuscript: "0 1px 2px rgba(35, 35, 42, 0.05), 0 8px 24px -12px rgba(58, 58, 68, 0.12)",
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
