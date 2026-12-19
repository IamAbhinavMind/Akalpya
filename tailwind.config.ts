import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        paper: "var(--color-paper)",
        surface: "var(--color-surface)",
        well: "var(--color-well)",
        ink: "var(--color-ink)",
        "ink-muted": "var(--color-ink-muted)",
        hairline: "var(--color-hairline)",
        "red-pen": "var(--color-red-pen)",
        approved: "var(--color-approved)",
        warn: "var(--color-warn)",
      },
      fontFamily: {
        serif: ["var(--font-newsreader)", "Georgia", "serif"],
        sans: ["var(--font-instrument-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-ibm-plex-mono)", "ui-monospace", "monospace"],
        mark: ["var(--font-caveat)", "cursive"],
      },
      borderRadius: {
        sm: "2px",
        DEFAULT: "3px",
        md: "4px",
      },
      boxShadow: {
        dialog: "0 12px 32px rgba(27, 26, 23, 0.14)",
      },
    },
  },
  plugins: [],
};

export default config;
