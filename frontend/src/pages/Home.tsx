import React, { useState, useEffect, useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import {
  ShieldCheck, ArrowRight, Camera, Droplets, HardDrive, Wrench, Sun,
  Truck, Headphones, Award, Star, Users, ThumbsUp, MessageCircle, Play,
  Tag, Copy, Check, Clock, Sparkles, Zap, CheckCircle2
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ProductCard } from '../components/product/ProductCard';
import { DealOfTheDay } from '../components/home/DealOfTheDay';
import {
  HeroSkeleton,
  CategoryGridSkeleton,
  ProductCardSkeleton,
  SlowLoadingNotice,
  StoreErrorState,
  StoreEmptyState,
} from '../components/common/StoreLoadingExperience';
import {
  useCMSQuery,
  useCategoriesTreeQuery,
  useHomeProductsQuery,
  useProgressiveLoadingState,
} from '../hooks/useStoreQueries';
import { extractImageUrl, getImageUrl } from '../utils/imageUrl';
import {
  calculateCountdown,
  evaluateDealWindow,
  getAuthoritativeNowMs,
  notifyDealsUpdated,
  type CountdownBreakdown,
} from '../utils/dealUtils';

/* ─────────────── Animated Counter ─────────────── */
const Counter: React.FC<{ to: number; suffix?: string }> = ({ to, suffix = '' }) => {
  const [count, setCount] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          let start = 0;
          const step = Math.ceil(to / 60);
          const timer = setInterval(() => {
            start += step;
            if (start >= to) { setCount(to); clearInterval(timer); }
            else setCount(start);
          }, 20);
          observer.disconnect();
        }
      },
      { threshold: 0.5 }
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [to]);
  return <span ref={ref}>{count.toLocaleString('en-IN')}{suffix}</span>;
};

/* ─────────────── Brands Marquee ─────────────── */
  const brands = ['CP Plus', 'Hikvision', 'Dahua', 'Aqua Fresh', 'Seagate', 'Kent', 'Tata Solar', 'Luminous', 'Waaree'];
const BrandsMarquee: React.FC = () => (
  <div className="relative overflow-hidden py-10 border-y border-slate-200/50 dark:border-slate-800/50 bg-slate-50 dark:bg-slate-900/20 select-none">
    <div className="flex items-center gap-24 animate-marquee whitespace-nowrap">
      {[...brands, ...brands, ...brands].map((b, i) => (
        <span
          key={i}
          className="text-xl md:text-2xl font-black tracking-[0.2em] uppercase text-slate-300 dark:text-slate-700/50 hover:text-brand-500 dark:hover:text-brand-400 transition-colors cursor-default"
        >
          {b}
        </span>
      ))}
    </div>
    <div className="pointer-events-none absolute inset-y-0 left-0 w-32 bg-gradient-to-r from-slate-50 dark:from-slate-900 to-transparent" />
    <div className="pointer-events-none absolute inset-y-0 right-0 w-32 bg-gradient-to-l from-slate-50 dark:from-slate-900 to-transparent" />
  </div>
);

/* ─────────────── Real-Time Interactive Promo Banner ─────────────── */
interface PromoBannerProps {
  banner: {
    active?: boolean;
    badge?: string;
    title?: string;
    description?: string;
    image?: string;
    ctaText?: string;
    ctaLink?: string;
    couponCode?: string;
    discountTag?: string;
    startTime?: string | Date;
    endTime?: string | Date;
    features?: string[];
  };
  phone?: string;
}

const RealtimePromoBanner: React.FC<PromoBannerProps> = ({ banner, phone }) => {
  const [copied, setCopied] = useState(false);
  const [timeLeft, setTimeLeft] = useState<CountdownBreakdown>({
    totalMs: 0,
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
    expired: true,
  });
  const [isBannerLive, setIsBannerLive] = useState(false);

  useEffect(() => {
    let wasActive = false;

    const tick = () => {
      const nowMs = getAuthoritativeNowMs();
      const evalResult = evaluateDealWindow(banner, nowMs);

      if (!evalResult.isActive || evalResult.endMs === null) {
        setIsBannerLive(false);
        setTimeLeft({ totalMs: 0, days: 0, hours: 0, minutes: 0, seconds: 0, expired: true });
        if (wasActive) {
          wasActive = false;
          notifyDealsUpdated();
        }
        return evalResult.status === 'upcoming';
      }

      wasActive = true;
      setIsBannerLive(true);
      const next = calculateCountdown(evalResult.endMs, nowMs);
      setTimeLeft(next);
      if (next.expired) {
        setIsBannerLive(false);
        wasActive = false;
        notifyDealsUpdated();
        return false;
      }
      return true;
    };

    const shouldContinue = tick();
    if (!shouldContinue) return;

    const timer = setInterval(() => {
      const keepGoing = tick();
      if (!keepGoing) {
        clearInterval(timer);
      }
    }, 1000);

    const handleVisibilityRecalc = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityRecalc);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityRecalc);
    };
  }, [banner]);

  if (!isBannerLive || timeLeft.expired) return null;

  const couponCode = banner.couponCode || 'QUICK500';
  const discountTag = banner.discountTag || 'FLAT ₹500 OFF';
  const whatsappNumber = (phone || '').replace(/\D/g, '');

  const handleCopy = () => {
    navigator.clipboard.writeText(couponCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const pad = (n: number) => n.toString().padStart(2, '0');

  const features = banner.features && banner.features.length > 0
    ? banner.features
    : [
        'Free Doorstep Site Inspection',
        'Same-Day Insured Dispatch Across India',
        '2-Year Official Brand Warranty',
        'Cash On Delivery (COD) Available',
      ];

  return (
    <section className="max-w-7xl mx-auto px-4 pb-16">
      <div className="relative rounded-3xl lg:rounded-[2.5rem] overflow-hidden bg-gradient-to-br from-slate-950 via-brand-950 to-slate-900 text-white shadow-2xl border border-brand-500/30">
        {/* Ambient background glows */}
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-brand-500/20 rounded-full blur-[100px] pointer-events-none" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-cyan-500/20 rounded-full blur-[100px] pointer-events-none" />
        
        {/* Subtle patterned overlay */}
        <div className="absolute inset-0 bg-[radial-gradient(#ffffff0a_1px,transparent_1px)] [background-size:16px_16px] pointer-events-none" />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 p-6 sm:p-10 lg:p-14 items-center">
          
          {/* Left Column: Offer Details & Actions */}
          <div className="lg:col-span-7 space-y-6">
            
            {/* Live Status Badge */}
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brand-500/20 border border-brand-400/40 text-brand-300 text-xs font-black tracking-wider uppercase">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                </span>
                {banner.badge || 'FLASH DEAL • LIMITED TIME'}
              </span>

              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-300 text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5" />
                {discountTag}
              </span>
            </div>

            {/* Title & Description */}
            <div className="space-y-3">
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-[1.15] text-white">
                {banner.title || 'Mega Surveillance & Water Purification Savings'}
              </h2>
              <p className="text-slate-300 text-sm sm:text-base leading-relaxed font-normal max-w-xl">
                {banner.description || 'Upgrade your security and family health today. Get complete 4-channel HD CCTV setups and Copper Alkaline RO purifiers with free certified installation.'}
              </p>
            </div>

            {/* Real-time Interactive Coupon Box */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-md space-y-3 max-w-xl">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
                <span className="flex items-center gap-1.5 text-brand-300">
                  <Tag className="w-4 h-4 text-brand-400" /> Exclusive Online Coupon
                </span>
                <span className="text-[11px] text-emerald-400 font-bold">Apply at Checkout</span>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-black/40 p-2.5 rounded-xl border border-white/10">
                <div className="flex items-center gap-3 px-2">
                  <div className="font-mono text-lg sm:text-xl font-black text-amber-300 tracking-wider">
                    {couponCode}
                  </div>
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    Active Code
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleCopy}
                  className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-md ${
                    copied
                      ? 'bg-emerald-500 text-white'
                      : 'bg-white hover:bg-slate-100 text-slate-900 active:scale-95'
                  }`}
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy Code
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Real-Time Live Countdown */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
                <Clock className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                <span>Offer Expires Today In:</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 font-mono text-white">
                {timeLeft.days > 0 && (
                  <>
                    <div className="bg-black/50 border border-white/10 px-2.5 sm:px-3 py-1.5 rounded-xl text-center min-w-[52px] sm:min-w-[58px]">
                      <span className="text-lg font-black text-white">{pad(timeLeft.days)}</span>
                      <p className="text-[9px] uppercase font-sans text-slate-400">Days</p>
                    </div>
                    <span className="font-bold text-slate-500 text-lg">:</span>
                  </>
                )}
                <div className="bg-black/50 border border-white/10 px-2.5 sm:px-3 py-1.5 rounded-xl text-center min-w-[52px] sm:min-w-[58px]">
                  <span className="text-lg font-black text-white">{pad(timeLeft.hours)}</span>
                  <p className="text-[9px] uppercase font-sans text-slate-400">Hours</p>
                </div>
                <span className="font-bold text-slate-500 text-lg">:</span>
                <div className="bg-black/50 border border-white/10 px-2.5 sm:px-3 py-1.5 rounded-xl text-center min-w-[52px] sm:min-w-[58px]">
                  <span className="text-lg font-black text-white">{pad(timeLeft.minutes)}</span>
                  <p className="text-[9px] uppercase font-sans text-slate-400">Mins</p>
                </div>
                <span className="font-bold text-slate-500 text-lg">:</span>
                <div className="bg-black/50 border border-white/10 px-2.5 sm:px-3 py-1.5 rounded-xl text-center min-w-[52px] sm:min-w-[58px]">
                  <span className="text-lg font-black text-amber-400">{pad(timeLeft.seconds)}</span>
                  <p className="text-[9px] uppercase font-sans text-slate-400">Secs</p>
                </div>
              </div>
            </div>

            {/* CTAs */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
              <Link
                to={banner.ctaLink || '/shop'}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-gradient-to-r from-brand-500 to-brand-600 hover:from-brand-400 hover:to-brand-500 text-white font-extrabold px-6 sm:px-7 py-3.5 rounded-xl shadow-lg transition transform hover:-translate-y-0.5 active:translate-y-0 text-sm text-center"
              >
                {banner.ctaText || 'Shop Promotional Deals'}
                <ArrowRight className="w-4 h-4" />
              </Link>

              <a
                href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Hi Quick Solutions! I saw the promo offer on your website with code ${couponCode}. Can you share details and a quotation?`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-3.5 rounded-xl shadow transition text-sm text-center"
              >
                <MessageCircle className="w-4 h-4 fill-white" />
                WhatsApp Enquiry
              </a>
            </div>

          </div>

          {/* Right Column: Visual Product Showcase & Guarantee Card */}
          <div className="lg:col-span-5">
            <div className="relative rounded-3xl overflow-hidden bg-gradient-to-b from-white/10 to-white/5 border border-white/15 p-6 backdrop-blur-xl space-y-5 shadow-2xl">
              
              {/* Image Preview with Discount Ribbon */}
              <div className="relative rounded-2xl overflow-hidden aspect-[4/3] bg-slate-900 border border-white/10 group">
                <img
                  src={getImageUrl(banner.image) || 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?w=800&auto=format&fit=crop&q=80'}
                  alt={banner.title || 'Promo Offer'}
                  className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                  loading="lazy"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?w=800&auto=format&fit=crop&q=80';
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent opacity-80" />
                
                {/* Float Discount Badge */}
                <div className="absolute top-3 right-3 bg-red-600 text-white font-black text-xs px-3 py-1.5 rounded-full shadow-lg flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5 fill-white" />
                  LIMITED COMBO
                </div>

                <div className="absolute bottom-3 left-3 right-3">
                  <p className="text-white font-bold text-sm leading-tight drop-shadow">
                    Doorstep Installation & Warranty Included
                  </p>
                </div>
              </div>

              {/* Value Propositions Checklist */}
              <div className="space-y-2.5 pt-1">
                {features.map((feat, idx) => (
                  <div key={idx} className="flex items-center gap-2.5 text-xs text-slate-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                    <span>{feat}</span>
                  </div>
                ))}
              </div>

              {/* Verified Trust Strip */}
              <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs text-slate-300">
                <div className="flex items-center gap-1.5">
                  <div className="flex text-amber-400">
                    {'★'.repeat(5)}
                  </div>
                  <span className="font-bold text-white">4.9 / 5</span>
                </div>
                <span className="text-[11px] text-slate-400 font-medium">1,500+ Happy Customers</span>
              </div>

            </div>
          </div>

        </div>
      </div>
    </section>
  );
};

/* ═══════════════════════════════════════════════ */
export const Home: React.FC = () => {
  const cmsQuery = useCMSQuery();
  const categoriesQuery = useCategoriesTreeQuery();
  const featuredQuery = useHomeProductsQuery('featured');
  const bestSellersQuery = useHomeProductsQuery('bestSeller');

  const cms = cmsQuery.data ?? null;
  const dbCategories = categoriesQuery.data?.tree ?? [];
  const featuredProducts = featuredQuery.data ?? [];
  const bestSellers = bestSellersQuery.data ?? [];

  const cmsState = useProgressiveLoadingState({
    isPending: cmsQuery.isPending,
    isFetching: cmsQuery.isFetching,
    isError: cmsQuery.isError,
    hasData: Boolean(cms),
    failureCount: cmsQuery.failureCount,
  });

  const categoriesState = useProgressiveLoadingState({
    isPending: categoriesQuery.isPending,
    isFetching: categoriesQuery.isFetching,
    isError: categoriesQuery.isError,
    hasData: Boolean(categoriesQuery.data),
    failureCount: categoriesQuery.failureCount,
  });

  const featuredState = useProgressiveLoadingState({
    isPending: featuredQuery.isPending,
    isFetching: featuredQuery.isFetching,
    isError: featuredQuery.isError,
    hasData: Boolean(featuredQuery.data),
    failureCount: featuredQuery.failureCount,
  });

  const bestSellersState = useProgressiveLoadingState({
    isPending: bestSellersQuery.isPending,
    isFetching: bestSellersQuery.isFetching,
    isError: bestSellersQuery.isError,
    hasData: Boolean(bestSellersQuery.data),
    failureCount: bestSellersQuery.failureCount,
  });

  const isGlobalBackendDown =
    cmsState.isFatalError &&
    categoriesState.isFatalError &&
    featuredState.isFatalError &&
    bestSellersState.isFatalError;

  const isAnyRetrying =
    cmsQuery.isFetching ||
    categoriesQuery.isFetching ||
    featuredQuery.isFetching ||
    bestSellersQuery.isFetching;

  const handleRetryStore = () => {
    cmsQuery.refetch();
    categoriesQuery.refetch();
    featuredQuery.refetch();
    bestSellersQuery.refetch();
  };

  const { scrollY } = useScroll();
  const heroY = useTransform(scrollY, [0, 500], [0, 150]);
  const heroOpacity = useTransform(scrollY, [0, 300], [1, 0]);

  const heroBanner = cms?.heroBanners?.[0] || {
    title: 'Next-Gen Security & Pure RO Systems',
    subtitle: 'Protect your family and business with 5MP Full-Color Night Vision Cameras & 14-Stage Copper RO Purifiers. Original manufacturer warranty with certified doorstep installation.',
    image: '',
    ctaText: 'Explore Collection',
    ctaLink: '/shop',
  };

  const whatsappDigits = (cms?.businessInfo?.whatsapp || cms?.businessInfo?.phone || '').replace(/\D/g, '');

  const getCategoryMeta = (slug: string, idx: number) => {
    const accents = ['bg-cyan-500', 'bg-blue-500', 'bg-purple-500', 'bg-yellow-500', 'bg-emerald-500', 'bg-amber-500'];
    const accent = accents[idx % accents.length];
    if (slug.includes('cctv') || slug.includes('camera')) {
      return { icon: <Camera className="w-8 h-8" />, sub: 'Browse Cameras', accent: 'bg-cyan-500', defaultImg: 'https://images.unsplash.com/photo-1582139329536-e7284fece509?w=800&auto=format&fit=crop&q=80' };
    }
    if (slug.includes('ro') || slug.includes('water')) {
      return { icon: <Droplets className="w-8 h-8" />, sub: 'Browse Purifiers', accent: 'bg-blue-500', defaultImg: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=800&auto=format&fit=crop&q=80' };
    }
    if (slug.includes('biometric') || slug.includes('access')) {
      return { icon: <ShieldCheck className="w-8 h-8" />, sub: 'Access Systems', accent: 'bg-purple-500', defaultImg: 'https://images.unsplash.com/photo-1558002038-1055907df827?w=800&auto=format&fit=crop&q=80' };
    }
    if (slug.includes('ups') || slug.includes('inverter') || slug.includes('solar')) {
      return { icon: <Sun className="w-8 h-8" />, sub: 'Power Backup', accent: 'bg-yellow-500', defaultImg: 'https://images.unsplash.com/photo-1559302504-64aae6ca6b6d?w=800&auto=format&fit=crop&q=80' };
    }
    if (slug.includes('batter')) {
      return { icon: <Zap className="w-8 h-8" />, sub: 'Tubular & SMF', accent: 'bg-emerald-500', defaultImg: 'https://images.unsplash.com/photo-1509391366360-2e959784a276?w=800&auto=format&fit=crop&q=80' };
    }
    if (slug.includes('dvr') || slug.includes('nvr')) {
      return { icon: <HardDrive className="w-8 h-8" />, sub: 'Browse Recorders', accent: 'bg-purple-500', defaultImg: 'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=800&auto=format&fit=crop&q=80' };
    }
    return { icon: <Wrench className="w-8 h-8" />, sub: 'Explore Products', accent, defaultImg: 'https://images.unsplash.com/photo-1582139329536-e7284fece509?w=800&auto=format&fit=crop&q=80' };
  };

  const categories = (dbCategories || []).map((c, idx) => {
    const meta = getCategoryMeta(c.slug, idx);
    const img = extractImageUrl(c.image);
    return {
      slug: c.slug,
      to: `/shop/${c.slug}`,
      label: c.name,
      image: img || meta.defaultImg,
      icon: meta.icon,
      sub: c.children?.length ? `${c.children.length} Categories` : meta.sub,
      accent: meta.accent,
    };
  });

  return (
    <div className="space-y-24 pb-24">

      {/* ── Cinematic Hero ── */}
      {cmsState.isActivelyLoading ? (
        <HeroSkeleton stage={cmsState.stage} />
      ) : (
        <section className="relative min-h-[520px] sm:h-[85vh] sm:min-h-[600px] py-14 sm:py-0 flex items-center justify-center overflow-hidden bg-slate-900">
          <motion.div style={{ y: heroY, opacity: heroOpacity }} className="absolute inset-0 z-0">
            {heroBanner.image ? (
              <img
                src={getImageUrl(heroBanner.image)}
                loading="eager"
                alt={heroBanner.title || 'Hero Background'}
                className="w-full h-full object-cover opacity-70"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-slate-900 via-slate-900 to-brand-950" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/60 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-900/80 via-transparent to-transparent" />
          </motion.div>

          <div className="max-w-7xl mx-auto px-4 w-full relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              className="lg:col-span-7 space-y-8"
            >
              <div className="inline-flex items-center gap-3 glass-dark px-4 py-2 rounded-full border-brand-500/30">
                <img
                  src="/logo/logo.png"
                  alt="Quick Solutions"
                  className="w-6 h-6 object-contain drop-shadow-sm"
                />
                <span className="flex h-2 w-2 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-brand-500"></span>
                </span>
                <span className="text-xs font-bold tracking-widest text-slate-300 uppercase">Trusted By 500+ Businesses</span>
              </div>

              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.1] text-white">
                {heroBanner.title}
              </h1>

              <p className="text-sm sm:text-lg md:text-xl text-slate-300 leading-relaxed max-w-2xl font-light">
                {heroBanner.subtitle}
              </p>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 pt-3 sm:pt-4">
                <Link
                  to={heroBanner.ctaLink || '/shop'}
                  className="group relative bg-white text-slate-900 font-bold px-6 sm:px-8 py-3.5 sm:py-4 rounded-full overflow-hidden transition-transform hover:scale-105 active:scale-95 shadow-premium text-center flex items-center justify-center"
                >
                  <div className="absolute inset-0 bg-slate-100 transform translate-y-full group-hover:translate-y-0 transition-transform duration-300 ease-out" />
                  <span className="relative flex items-center gap-2">
                    {heroBanner.ctaText || 'Explore Collection'}
                    <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                  </span>
                </Link>
                {whatsappDigits && (
                  <a
                    href={`https://wa.me/${whatsappDigits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2.5 sm:gap-3 bg-slate-800/80 hover:bg-slate-700/80 text-white font-bold px-6 sm:px-8 py-3.5 sm:py-4 rounded-full transition-all border border-slate-700 backdrop-blur-md hover:border-emerald-500 hover:text-emerald-400 text-center"
                  >
                    <MessageCircle className="w-5 h-5" /> Expert Advice
                  </a>
                )}
              </div>
            </motion.div>

            {/* Hero Right Brand Showcase (Desktop) */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.1, ease: 'easeOut' }}
              className="hidden lg:flex lg:col-span-5 justify-center items-center"
            >
              <div className="relative group w-full max-w-md p-8 rounded-3xl bg-slate-900/60 backdrop-blur-2xl border border-white/10 shadow-2xl overflow-hidden text-center flex flex-col items-center space-y-6">
                {/* Ambient Glow */}
                <div className="absolute -top-20 -right-20 w-48 h-48 bg-brand-500/20 rounded-full blur-3xl pointer-events-none group-hover:bg-brand-500/30 transition-all duration-500" />
                <div className="absolute -bottom-20 -left-20 w-48 h-48 bg-cyan-500/20 rounded-full blur-3xl pointer-events-none" />

                <div className="relative">
                  <img
                    src="/logo/logo.png"
                    alt="Quick Solutions - All Solutions At One Call"
                    className="w-36 h-36 object-contain drop-shadow-[0_10px_25px_rgba(255,255,255,0.18)] transition-transform duration-500 group-hover:scale-105"
                  />
                </div>

                <div className="space-y-2">
                  <h3 className="text-2xl font-black text-white tracking-tight">
                    {cms?.businessInfo?.name || 'Quick Solutions'}
                  </h3>
                  <p className="text-xs font-bold text-brand-400 uppercase tracking-widest">
                    All Solutions At One Call
                  </p>
                  <p className="text-sm text-slate-300 leading-relaxed max-w-xs">
                    Authorized CCTV surveillance, solar panel systems & RO water purifiers with certified doorstep installation.
                  </p>
                </div>

                <div className="w-full pt-4 border-t border-white/10 grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-2xl bg-white/5 border border-white/5">
                    <div className="text-base font-black text-white">100%</div>
                    <div className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Original</div>
                  </div>
                  <div className="p-2.5 rounded-2xl bg-white/5 border border-white/5">
                    <div className="text-base font-black text-brand-400">Doorstep</div>
                    <div className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Install</div>
                  </div>
                  <div className="p-2.5 rounded-2xl bg-white/5 border border-white/5">
                    <div className="text-base font-black text-emerald-400">24/7</div>
                    <div className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Support</div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>
      )}

      {/* ── Premium Trust Strip ── */}
      <section className="max-w-7xl mx-auto px-4 -mt-10 sm:-mt-16 relative z-20">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-3xl overflow-hidden shadow-premium">
          {[
            { icon: <Award className="w-5 h-5 sm:w-6 sm:h-6 text-brand-500" />, title: "Genuine", sub: "100% Auth" },
            { icon: <Wrench className="w-5 h-5 sm:w-6 sm:h-6 text-brand-500" />, title: "Install", sub: "Pro Setup" },
            { icon: <Truck className="w-5 h-5 sm:w-6 sm:h-6 text-brand-500" />, title: "Delivery", sub: "Fast Ship" },
            { icon: <Headphones className="w-5 h-5 sm:w-6 sm:h-6 text-brand-500" />, title: "Support", sub: "24/7 Care" },
          ].map((item, i) => (
            <motion.div
              key={item.title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.1 + (i * 0.1) }}
              className="flex flex-col sm:flex-row items-center text-center sm:text-left gap-2 sm:gap-4 p-4 sm:p-6 lg:p-8 bg-white dark:bg-slate-900 group cursor-default hover:bg-brand-50/50 dark:hover:bg-slate-800/50 transition-colors"
            >
              <div className="p-2.5 sm:p-3 bg-brand-50 dark:bg-slate-800 rounded-xl sm:rounded-2xl shrink-0 group-hover:scale-110 group-hover:rotate-3 transition-transform duration-300">
                {item.icon}
              </div>
              <div>
                <h4 className="text-[11px] sm:text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">{item.title}</h4>
                <p className="text-[9px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-widest mt-0.5 sm:mt-1">{item.sub}</p>
              </div>
            </motion.div>
          ))}
        </div>

      </section>

      {isGlobalBackendDown ? (
        <section className="max-w-3xl mx-auto px-4">
          <StoreErrorState onRetry={handleRetryStore} isRetrying={isAnyRetrying} />
        </section>
      ) : (
        <>
          {/* ── Category Grid ── */}
          <section className="max-w-7xl mx-auto px-4">
            <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
              <div className="space-y-2">
                <span className="section-label">Collections</span>
                <h2 className="text-3xl md:text-5xl font-black text-slate-900 dark:text-white tracking-tight">Shop By Category</h2>
              </div>
              <Link to="/shop" className="text-sm font-bold text-brand-600 dark:text-brand-400 hover:text-brand-500 transition-colors flex items-center gap-2 group uppercase tracking-widest">
                View All <ArrowRight className="w-4 h-4 group-hover:translate-x-2 transition-transform" />
              </Link>
            </div>

            {categoriesState.isActivelyLoading ? (
              <div className="space-y-4">
                <SlowLoadingNotice stage={categoriesState.stage} className="max-w-fit" />
                <CategoryGridSkeleton />
              </div>
            ) : categoriesState.isFatalError ? (
              <StoreErrorState
                compact
                onRetry={() => categoriesQuery.refetch()}
                isRetrying={categoriesQuery.isFetching}
              />
            ) : categories.length === 0 ? (
              <StoreEmptyState
                title="No categories found."
                description="Browse the full catalog to see available items."
              />
            ) : (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.25 }}
                className="flex overflow-x-auto touch-scroll snap-x snap-mandatory flex-nowrap pb-6 gap-4 md:grid md:grid-cols-3 lg:grid-cols-6 md:gap-4 lg:gap-5 md:pb-0 scrollbar-hide -mx-4 px-4 md:mx-0 md:px-0"
              >
                {categories.map((cat, i) => (
                  <motion.div
                    key={cat.to}
                    className="snap-center shrink-0 w-[75vw] sm:w-[40vw] md:w-auto"
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, margin: "-50px" }}
                    transition={{ delay: i * 0.05, duration: 0.35 }}
                  >
                    <Link
                      to={cat.to}
                      className="group relative h-48 sm:h-64 md:h-72 rounded-2xl sm:rounded-3xl overflow-hidden flex flex-col justify-end bg-slate-900 text-white shadow-soft hover:shadow-premium transition-all duration-500 block"
                    >
                      <img
                        src={getImageUrl(cat.image)}
                        alt={cat.label}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          e.currentTarget.src = 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?w=800&auto=format&fit=crop&q=80';
                        }}
                        className="absolute inset-0 w-full h-full object-cover opacity-70 group-hover:opacity-40 group-hover:scale-110 transition-all duration-700 ease-out"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/40 to-transparent" />

                      <div className="relative z-10 p-4 sm:p-8 transform translate-y-0 sm:translate-y-4 group-hover:translate-y-0 transition-transform duration-500">
                        <div className={`mb-2 sm:mb-4 w-8 h-8 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl ${cat.accent} flex items-center justify-center text-white shadow-lg`}>
                          <div className="scale-75 sm:scale-100">{cat.icon}</div>
                        </div>
                        <h3 className="font-black text-sm sm:text-2xl leading-tight mb-1 sm:mb-2">{cat.label}</h3>
                        <span className="text-[10px] sm:text-xs font-bold text-slate-300 uppercase tracking-widest flex items-center gap-1 sm:gap-2 sm:opacity-0 group-hover:opacity-100 transition-opacity duration-300 sm:delay-100">
                          {cat.sub} <ArrowRight className="w-2 h-2 sm:w-3 sm:h-3" />
                        </span>
                      </div>
                    </Link>
                  </motion.div>
                ))}
              </motion.div>
            )}
          </section>

          {/* ── Featured Products ── */}
          <section className="bg-slate-100/50 dark:bg-slate-900/20 py-24 border-y border-slate-200/50 dark:border-slate-800/50">
            <div className="max-w-7xl mx-auto px-4">
              <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-4">
                <div className="space-y-2">
                  <span className="section-label bg-brand-600 text-white border-brand-500 dark:bg-brand-600">Featured</span>
                  <h2 className="text-3xl md:text-5xl font-black text-slate-900 dark:text-white tracking-tight">Premium Selection</h2>
                </div>
                <Link to="/shop?featured=true" className="text-sm font-bold text-brand-600 dark:text-brand-400 hover:text-brand-500 transition-colors flex items-center gap-2 group uppercase tracking-widest">
                  Explore All <ArrowRight className="w-4 h-4 group-hover:translate-x-2 transition-transform" />
                </Link>
              </div>

              {featuredState.isActivelyLoading ? (
                <div className="space-y-5" aria-busy="true">
                  <SlowLoadingNotice stage={featuredState.stage} className="max-w-fit" />
                  <div className="flex overflow-x-auto snap-x snap-mandatory flex-nowrap pb-6 gap-4 lg:grid lg:grid-cols-4 sm:gap-6 lg:gap-8 lg:pb-0 scrollbar-hide -mx-4 px-4 lg:mx-0 lg:px-0">
                    {[1, 2, 3, 4].map((i) => (
                      <ProductCardSkeleton key={i} horizontalScrollItem />
                    ))}
                  </div>
                </div>
              ) : featuredState.isFatalError ? (
                <StoreErrorState
                  compact
                  onRetry={() => featuredQuery.refetch()}
                  isRetrying={featuredQuery.isFetching}
                />
              ) : featuredProducts.length === 0 ? (
                <StoreEmptyState title="No products found." />
              ) : (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.25 }}
                  className="flex overflow-x-auto snap-x snap-mandatory flex-nowrap pb-6 gap-4 lg:grid lg:grid-cols-4 sm:gap-6 lg:gap-8 lg:pb-0 scrollbar-hide -mx-4 px-4 lg:mx-0 lg:px-0"
                >
                  {featuredProducts.map((product, i) => (
                    <motion.div
                      key={product._id}
                      className="snap-center shrink-0 w-[75vw] sm:w-[40vw] lg:w-auto"
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, margin: "-50px" }}
                      transition={{ delay: i * 0.05, duration: 0.35 }}
                    >
                      <ProductCard product={product} />
                    </motion.div>
                  ))}
                </motion.div>
              )}
            </div>
          </section>
        </>
      )}

      <DealOfTheDay />

      {/* ── Social Proof / Stats ── */}
      <section className="max-w-7xl mx-auto px-4">
        <div className="relative rounded-[3rem] overflow-hidden bg-slate-900 text-white p-12 md:p-20 shadow-premium">
          <div className="absolute top-0 right-0 w-[800px] h-[800px] rounded-full bg-brand-500/20 blur-[120px] pointer-events-none transform translate-x-1/3 -translate-y-1/3" />
          <div className="absolute bottom-0 left-0 w-[600px] h-[600px] rounded-full bg-cyan-500/20 blur-[100px] pointer-events-none transform -translate-x-1/3 translate-y-1/3" />
          
          <div className="relative z-10 flex flex-col lg:flex-row items-center gap-16">
            <div className="lg:w-1/2 space-y-6">
                <span className="section-label bg-white/10 text-white border-white/20">Our Legacy</span>
                <h2 className="text-4xl md:text-5xl font-black leading-tight">Setting the Standard in Security & Purification</h2>
                <p className="text-slate-400 text-lg leading-relaxed font-light">With over half a decade of excellence, we deliver uncompromising quality, genuine manufacturer warranties, and professional installation that our clients trust.</p>
                
                <div className="pt-6">
                  {cms?.businessInfo?.socialLinks?.youtube ? (
                    <a
                      href={cms.businessInfo.socialLinks.youtube}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-3 bg-white text-slate-900 font-bold px-8 py-4 rounded-full transition-transform hover:scale-105"
                    >
                      <Play className="w-5 h-5 fill-slate-900" /> Watch Our Story
                    </a>
                  ) : (
                    <Link
                      to="/about"
                      className="inline-flex items-center gap-3 bg-white text-slate-900 font-bold px-8 py-4 rounded-full transition-transform hover:scale-105"
                    >
                      <Play className="w-5 h-5 fill-slate-900" /> Our Story
                    </Link>
                  )}
                </div>
            </div>

            <div className="lg:w-1/2 grid grid-cols-2 gap-8 w-full">
              {[
                  { icon: <Users className="w-8 h-8 text-brand-400" />, value: 1500, suffix: '+', label: 'Clients Served' },
                  { icon: <Star className="w-8 h-8 text-amber-400" />, value: 99, suffix: '%', label: 'Satisfaction' },
                  { icon: <ShieldCheck className="w-8 h-8 text-emerald-400" />, value: 5, suffix: ' Yrs', label: 'Warranty' },
                  { icon: <ThumbsUp className="w-8 h-8 text-cyan-400" />, value: 5000, suffix: '+', label: 'Installations' },
              ].map((s, i) => (
                <motion.div 
                    key={s.label}
                    initial={{ opacity: 0, scale: 0.9 }}
                    whileInView={{ opacity: 1, scale: 1 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.1 }}
                    className="glass-dark p-6 rounded-3xl border-white/5"
                >
                  <div className="mb-4">{s.icon}</div>
                  <p className="text-4xl md:text-5xl font-black text-white mb-2 tracking-tighter">
                    <Counter to={s.value} suffix={s.suffix} />
                  </p>
                  <p className="text-sm text-slate-400 font-bold uppercase tracking-widest">{s.label}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Real-Time Interactive Promo Banner ── */}
      {cms?.promoBanner && cms.promoBanner.active !== false && (
        <RealtimePromoBanner banner={cms.promoBanner} phone={cms?.businessInfo?.whatsapp || cms?.businessInfo?.phone} />
      )}

      {/* ── Best Sellers ── */}
      {!isGlobalBackendDown && (
        <section className="max-w-7xl mx-auto px-4 pb-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-4">
            <div className="space-y-2">
              <span className="section-label">Top Rated</span>
              <h2 className="text-3xl md:text-5xl font-black text-slate-900 dark:text-white tracking-tight">Best Sellers</h2>
            </div>
            <Link to="/shop?bestSeller=true" className="text-sm font-bold text-brand-600 dark:text-brand-400 hover:text-brand-500 transition-colors flex items-center gap-2 group uppercase tracking-widest">
              View All <ArrowRight className="w-4 h-4 group-hover:translate-x-2 transition-transform" />
            </Link>
          </div>

          {bestSellersState.isActivelyLoading ? (
            <div className="space-y-5" aria-busy="true">
              <SlowLoadingNotice stage={bestSellersState.stage} className="max-w-fit" />
              <div className="flex overflow-x-auto snap-x snap-mandatory flex-nowrap pb-6 gap-4 lg:grid lg:grid-cols-4 sm:gap-6 lg:gap-8 lg:pb-0 scrollbar-hide -mx-4 px-4 lg:mx-0 lg:px-0">
                {[1, 2, 3, 4].map((i) => (
                  <ProductCardSkeleton key={i} horizontalScrollItem />
                ))}
              </div>
            </div>
          ) : bestSellersState.isFatalError ? (
            <StoreErrorState
              compact
              onRetry={() => bestSellersQuery.refetch()}
              isRetrying={bestSellersQuery.isFetching}
            />
          ) : bestSellers.length === 0 ? (
            <StoreEmptyState title="No products found." />
          ) : (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.25 }}
              className="flex overflow-x-auto snap-x snap-mandatory flex-nowrap pb-6 gap-4 lg:grid lg:grid-cols-4 sm:gap-6 lg:gap-8 lg:pb-0 scrollbar-hide -mx-4 px-4 lg:mx-0 lg:px-0"
            >
              {bestSellers.map((product, i) => (
                <motion.div
                  key={product._id}
                  className="snap-center shrink-0 w-[75vw] sm:w-[40vw] lg:w-auto"
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-50px" }}
                  transition={{ delay: i * 0.05, duration: 0.35 }}
                >
                  <ProductCard product={product} />
                </motion.div>
              ))}
            </motion.div>
          )}
        </section>
      )}

      {/* ── Brands Marquee ── */}
      <BrandsMarquee />

      {/* ── Floating WhatsApp Button (Desktop) ── */}
      {whatsappDigits && (
        <a
          href={`https://wa.me/${whatsappDigits}`}
          target="_blank"
          rel="noopener noreferrer"
          className="hidden md:flex fixed bottom-6 right-6 z-[90] items-center justify-center w-14 h-14 bg-emerald-500 hover:bg-emerald-400 text-white rounded-full shadow-premium transition-transform hover:scale-110 active:scale-95 group"
          title="Chat on WhatsApp"
        >
          <MessageCircle className="w-7 h-7 relative z-10 group-hover:scale-110 transition-transform" />
        </a>
      )}
    </div>
  );
};


















