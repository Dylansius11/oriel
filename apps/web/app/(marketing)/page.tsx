import { Footer } from "../../src/components/layout/Footer";
import { Navbar } from "../../src/components/layout/Navbar";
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

export default function LandingPage() {
  const manifest = resolveArtManifest();

  return (
    <SmoothScroll>
      <Preloader />
      <Navbar />
      <main id="main-content" className="relative z-10 bg-paper">
        <Hero manifest={manifest} />
        <Perspective manifest={manifest} />
        <LienStory />
        <PaintedCards manifest={manifest} />
        <Statement manifest={manifest} />
        <Pillars manifest={manifest} />
        <Numbers manifest={manifest} />
        <Proof manifest={manifest} />
        <Keystone manifest={manifest} />
      </main>
      <Footer />
    </SmoothScroll>
  );
}
