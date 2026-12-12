import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FeaturesPage } from "@/components/marketing/features-page";
import { AboutPage, ContactPage, LegalStructurePage } from "@/components/marketing/information-pages";
import { PricingPage } from "@/components/marketing/pricing-page";

const sections = {
  features: {
    title: "Features",
    description: "Explore Brintellio's connected product blueprint for discovery, research, documents, listening, verification, and personal knowledge.",
  },
  pricing: {
    title: "Pricing",
    description: "Brintellio has no published plans, prices, billing frequency, usage limits, or feature entitlements yet.",
  },
  about: {
    title: "About Brintellio",
    description: "The purpose and current development status of Brintellio, an information, research, and knowledge intelligence platform.",
  },
  contact: {
    title: "Contact",
    description: "Contact form preview and the integrations required before Brintellio can receive messages.",
  },
  privacy: {
    title: "Privacy Policy",
    description: "Privacy policy structure only. Approved policy wording and operational details are pending review.",
  },
  terms: {
    title: "Terms of Service",
    description: "Terms of service structure only. Approved legal wording is pending review.",
  },
} as const;

type PublicSection = keyof typeof sections;

export function generateStaticParams() {
  return Object.keys(sections).map((section) => ({ section }));
}

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  const page = sections[section as PublicSection];
  return page ?? { title: "Not found", description: "This Brintellio page could not be found." };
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
