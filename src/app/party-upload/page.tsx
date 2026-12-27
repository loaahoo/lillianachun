import type { Metadata } from "next";
import Link from "next/link";
import PhotoUpload from "@/components/PhotoUpload";
import { LauaeFrond, MaileLei, PikakeStrand } from "@/components/TropicalDecor";
import { EVENT } from "@/lib/event";

export const metadata: Metadata = {
  title: `Party Photos | ${EVENT.title}`,
  description:
    "Share your photos and videos from Nanna's 100th birthday party.",
};

export default function PartyUploadPage() {
  return (
    <section className="relative bg-lauhala py-16 sm:py-20">
      <LauaeFrond className="pointer-events-none absolute -right-6 top-10 h-20 w-40 -scale-x-100 text-palm/15" />
      <div className="relative mx-auto max-w-4xl px-4">
        <p className="text-center font-script text-3xl text-hibiscus">
          Mahalo for celebrating with us
        </p>
        <h1 className="mt-1 text-center font-display text-4xl font-semibold text-lagoon-deep sm:text-5xl">
          Share Your Party Photos &amp; Videos
        </h1>
        <PikakeStrand className="mt-4 text-lagoon" />
        <p className="mx-auto mt-3 max-w-xl text-center leading-relaxed text-ink/70">
          Thank you for joining us for Nanna&apos;s 100th birthday party! If
          you took photos or videos today, we&apos;d love to see them. Upload
          them here and, after a quick review by the family, they&apos;ll be
          added to the family gallery for everyone to enjoy.
        </p>
        <div className="mt-9">
          <PhotoUpload source="party" />
        </div>
        <p className="mt-8 text-center text-ink/70">
          Want to see what everyone has shared so far?{" "}
          <Link
            href="/gallery"
            className="font-bold text-ocean-deep underline decoration-hibiscus decoration-2 underline-offset-4 hover:text-hibiscus"
          >
            View the gallery
          </Link>
        </p>
      </div>
      <MaileLei withPikake className="mt-14 text-palm/45" />
    </section>
  );
}
