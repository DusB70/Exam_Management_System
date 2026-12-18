import './landing.css';
import CampusIntro from './CampusIntro';
import Navbar from './Navbar';
import Hero from './Hero';
import Features from './Features';
import HowItWorks from './HowItWorks';
import FAQ from './FAQ';
import Footer from './Footer';

export default function LandingPage() {
  return (
    <main className="ems-home min-h-screen bg-slate-50 text-slate-900 transition-colors duration-300 dark:bg-[#080808] dark:text-white">
      <CampusIntro />
      <Navbar />
      <Hero />
      <HowItWorks />
      <Features />
      <FAQ />
      <Footer />
    </main>
  );
}
