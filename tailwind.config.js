/** @type {import('tailwindcss').Config} */
import tailwindcssAnimate from "tailwindcss-animate";

export default {
  // The app switches theme by putting "dark" on <html> (top-bar toggle), not by the
  // OS setting, so dark: styles must follow that class.
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  safelist: [
    "py-1.5", "py-2.5", "py-4",
    { pattern: /bg-(red|green|blue|yellow|orange|purple|slate|cyan)-(\d+)(\/\d+)?/ },
    { pattern: /text-(red|green|blue|yellow|orange|purple|slate|cyan)-(\d+)/ },
    { pattern: /border-(red|green|blue|yellow|orange|purple|slate|cyan)-(\d+)(\/\d+)?/ },
    { pattern: /border-l-(red|green|blue|yellow|orange|purple|slate|cyan)-(\d+)/ },
    { pattern: /bg-(red|green|blue|yellow|orange|purple|slate|cyan)-500\/(10|15|20|30)/ },
    { pattern: /border-(red|green|blue|yellow|orange|purple|slate|cyan)-500\/(20|30)/ },
    { pattern: /text-(red|green|blue|yellow|orange|purple|slate|cyan)-600/ },
  ],
  theme: {
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
      },
      fontFamily: {
        inter: ["var(--font-inter)"],
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [tailwindcssAnimate],
};