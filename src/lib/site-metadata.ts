import type { Metadata } from "next";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.stackhatch.io";

const OG_IMAGE = {
  url: "/screenshots/stackhatch-share.png",
  width: 2400,
  height: 1260,
  alt: "StackHatch: Keep your architecture in view. Open source, local-first, no account.",
};

export function shareMetadata(
  title: string,
  description: string
): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: { type: "website", siteName: "StackHatch", title, description, images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [OG_IMAGE.url] },
  };
}
