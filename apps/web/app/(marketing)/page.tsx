import { Footer } from "../../src/components/layout/Footer";
import { Navbar } from "../../src/components/layout/Navbar";
import { ReadingProgress } from "../../src/components/layout/ReadingProgress";
import { SmoothScroll } from "../../src/components/motion/SmoothScroll";
import { Hero } from "../../src/components/sections/landing/Hero";
import { Keystone } from "../../src/components/sections/landing/Keystone";
import { LienStory } from "../../src/components/sections/landing/LienStory";
import { Numbers } from "../../src/components/sections/landing/Numbers";
import { PaintedCards } from "../../src/components/sections/landing/PaintedCards";
import { Perspective } from "../../src/components/sections/landing/Perspective";
import { Pillars } from "../../src/components/sections/landing/Pillars";
import { Preloader } from "../../src/components/sections/landing/Preloader";
import { Proof } from "../../src/components/sections/landing/Proof";
import { Statement } from "../../src/components/sections/landing/Statement";
import { resolveArtManifest } from "../../src/lib/art-resolve";
import { resolveVideoManifest } from "../../src/lib/video-resolve";

export default function LandingPage() {
  const manifest = resolveArtManifest();
  const videoManifest = resolveVideoManifest();

  return (
    <SmoothScroll>
      <Preloader />
      <ReadingProgress />
      <Navbar manifest={manifest} />
      <main
        id="main-content"
        className="relative z-10 bg-paper shadow-[0_24px_60px_rgba(18,16,14,0.34)]"
      >
        <Hero manifest={manifest} />
        <Perspective manifest={manifest} />
        <LienStory manifest={manifest} />
        <PaintedCards manifest={manifest} />
        <Statement manifest={manifest} />
        <Pillars manifest={manifest} />
        <Numbers manifest={manifest} videoManifest={videoManifest} />
        <Proof manifest={manifest} videoManifest={videoManifest} />
        <Keystone manifest={manifest} />
      </main>
      <Footer videoManifest={videoManifest} />
    </SmoothScroll>
  );
}
