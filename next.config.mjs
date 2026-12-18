/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  images: {
    /* AVIF לפני WebP — דפדפן שתומך מקבל קובץ קטן יותר באותה איכות,
       והשאר נופלים ל-WebP כרגיל. */
    formats: ["image/avif", "image/webp"],
  },
  // Basic security headers (18/12/2026). No Content-Security-Policy on purpose:
  // it could block analytics or embeds, and needs its own check.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
