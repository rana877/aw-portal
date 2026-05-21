/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: "#1B4F9B",
        "blue-brand": {
          DEFAULT: "#1B4F9B",
          light: "#EFF6FF",
          dark: "#1E3A8A",
          hover: "#15407C"
        },
        "green-inflow": {
          DEFAULT: "#22C55E",
          light: "#DCFCE7",
          dark: "#15803D"
        },
        "red-outflow": {
          DEFAULT: "#EF4444",
          light: "#FEE2E2",
          dark: "#B91C1C"
        },
        "gray-summary": {
          DEFAULT: "#64748B",
          light: "#F1F5F9",
          border: "#E2E8F0",
          dark: "#334155"
        }
      }
    },
  },
  plugins: [],
}
