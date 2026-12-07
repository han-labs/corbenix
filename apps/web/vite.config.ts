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
        "favicon.ico",
        "corbenic-login-bg.jpg",
        "logo-corbenix-official.jpg",
        "corbenix-castle-mark.png",
        "apple-touch-icon.png",
        "favicon-32x32.png",
      ],
      manifest: {
        name: "Corbenix - Personal Work Sanctuary",
        short_name: "Corbenix",
        description: "Corbenix - Personal Work Sanctuary by Huynh Gia Han",
        theme_color: "#334633",
        background_color: "#EFE6D2",
        display: "standalone",
        start_url: "/",
        icons: [
          {
            src: "/pwa-192x192.png?v=2",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/pwa-512x512.png?v=2",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
          {
            src: "/logo-corbenix-official.jpg?v=2",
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
