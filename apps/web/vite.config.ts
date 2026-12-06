import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      workbox: {
        navigateFallbackDenylist: [/^\/api/, /^\/manifest\.webmanifest$/],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
      includeAssets: [
        "logo-corbenix-official.jpg",
        "corbenix-castle-mark.png",
        "apple-touch-icon.png",
        "favicon-32x32.png",
      ],
      manifest: {
        name: "Corbenix — Honest Chief of Staff",
        short_name: "Corbenix",
        description:
          "Honest Chief of Staff & Async Agent Control Tower by Huynh Gia Han",
        theme_color: "#45454E",
        background_color: "#F6F1E7",
        display: "standalone",
        start_url: "/",
        icons: [
          {
            src: "/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
          {
            src: "/logo-corbenix-official.jpg",
            sizes: "1024x1024",
            type: "image/jpeg",
          },
        ],
      },
    }),
  ],
  server: {
    host: "0.0.0.0",
    port: 5173,
  },
  test: {
    environment: "jsdom",
    globals: true,
  },
});
