import { AnimatePresence, motion, useReducedMotion, useScroll } from 'motion/react';
import { Suspense, lazy } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { Footer, Nav } from '@/components/layout/Shell';
import { CursorSpotlight } from '@/components/layout/Atmosphere';
import { CommandPalette } from '@/components/ui/CommandPalette';
import { brandRail, pageTransition } from '@/motion/presets';

const HomePage = lazy(() => import('@/pages/HomePage').then((module) => ({ default: module.HomePage })));
const LivePage = lazy(() => import('@/pages/LivePage').then((module) => ({ default: module.LivePage })));
const PredictionsPage = lazy(() =>
  import('@/pages/PredictionsPage').then((module) => ({ default: module.PredictionsPage }))
);
const RacesPage = lazy(() => import('@/pages/RacesPage').then((module) => ({ default: module.RacesPage })));
const ResultsPage = lazy(() => import('@/pages/ResultsPage').then((module) => ({ default: module.ResultsPage })));
const DriversPage = lazy(() => import('@/pages/DriversPage').then((module) => ({ default: module.DriversPage })));
const TeamsPage = lazy(() => import('@/pages/TeamsPage').then((module) => ({ default: module.TeamsPage })));
const NotFoundPage = lazy(() =>
  import('@/pages/NotFoundPage').then((module) => ({ default: module.NotFoundPage }))
);

function PageFallback() {
  return (
    <div className="shell pt-32">
      <div className="h-3 w-40 animate-pulse bg-line" />
      <div className="mt-6 h-16 w-3/4 max-w-2xl animate-pulse bg-line/60" />
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        <div className="h-40 animate-pulse border border-line bg-white/[0.02]" />
        <div className="h-40 animate-pulse border border-line bg-white/[0.02]" />
      </div>
    </div>
  );
}

/** Brand rail: a dual-tone shutter sweep across the top on every route change. */
function BrandRail() {
  const location = useLocation();
  const reduce = useReducedMotion();
  if (reduce) return null;
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        className="pointer-events-none fixed inset-x-0 top-0 z-[65] h-[2px] origin-left bg-accent"
        variants={brandRail}
        initial="initial"
        animate="animate"
        exit="exit"
        aria-hidden
      />
    </AnimatePresence>
  );
}

/** Persistent top hairline tracking global scroll progress. */
function ScrollProgressSpine() {
  const { scrollYProgress } = useScroll();
  const reduce = useReducedMotion();
  if (reduce) return null;
  return (
    <motion.div
      className="pointer-events-none fixed inset-x-0 top-0 z-[64] h-[2px] origin-left bg-accent/80"
      style={{ scaleX: scrollYProgress }}
      aria-hidden
    />
  );
}

export function App() {
  const location = useLocation();

  return (
    <div className="relative min-h-screen bg-ink">
      <div className="cinema-vignette" aria-hidden />
      <CursorSpotlight />
      <ScrollProgressSpine />
      <BrandRail />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:border focus:border-accent focus:bg-ink focus:px-4 focus:py-2 focus:text-chalk"
      >
        Skip to content
      </a>
      <Nav />
      <CommandPalette />
      <main id="main">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={location.pathname}
            variants={pageTransition}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            <Suspense fallback={<PageFallback />}>
              <Routes location={location}>
                <Route path="/" element={<HomePage />} />
                <Route path="/live" element={<LivePage />} />
                <Route path="/predictions" element={<PredictionsPage />} />
                <Route path="/races" element={<RacesPage />} />
                <Route path="/results" element={<ResultsPage />} />
                <Route path="/drivers" element={<DriversPage />} />
                <Route path="/teams" element={<TeamsPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </main>
      <Footer />
    </div>
  );
}

export default App;
