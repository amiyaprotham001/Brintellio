import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FeaturesPage } from "@/components/marketing/features-page";
import { AboutPage, ContactPage, LegalStructurePage } from "@/components/marketing/information-pages";
import { PricingPage } from "@/components/marketing/pricing-page";

const sections = {
  features: {
    title: "Features",
    description: "Explore Brintellio's intended discovery, research and knowledge workflows and their current readiness.",
  },
  pricing: {
    title: "Pricing Status",
    description: "Brintellio has no published plans, prices, billing frequency, usage limits, or feature entitlements yet.",
  },
  about: {
    title: "About Brintellio",
    description: "The purpose and current development status of Brintellio, an information, research, and knowledge intelligence platform.",
  },
  contact: {
    title: "Contact",
    description: "Brintellio contact delivery is not connected. The contact form preview validates locally and does not send messages.",
  },
  privacy: {
    title: "Privacy Policy Status",
    description: "Brintellio's approved privacy policy is not yet available.",
    robots: { index: false, follow: true },
  },
  terms: {
    title: "Terms of Service Status",
    description: "Brintellio's approved terms of service are not yet available.",
    robots: { index: false, follow: true },
  },
} as const;

type PublicSection = keyof typeof sections;

export function generateStaticParams() {
  return Object.keys(sections).map((section) => ({ section }));
}

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  const page = Object.hasOwn(sections, section) ? sections[section as PublicSection] : undefined;
  return page
    ? { ...page, openGraph: { title: `${page.title} | Brintellio`, description: page.description, type: "website" } }
    : { title: "Not found", description: "This Brintellio page could not be found." };
}

export default async function PublicSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!Object.hasOwn(sections, section)) notFound();

  if (section === "features") return <FeaturesPage />;
  if (section === "pricing") return <PricingPage />;
  if (section === "about") return <AboutPage />;
  if (section === "contact") return <ContactPage />;
  if (section === "privacy" || section === "terms") return <LegalStructurePage kind={section} />;

  notFound();
}
