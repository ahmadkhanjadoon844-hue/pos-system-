import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Meridian POS",
    short_name: "Meridian",
    description: "Point of sale for online and offline retail.",
    start_url: "/pos",
    display: "standalone",
    background_color: "#f5f7fb",
    theme_color: "#0b1220",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
