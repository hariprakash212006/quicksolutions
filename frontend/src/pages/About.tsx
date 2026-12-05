import React from 'react';
import { motion } from 'framer-motion';
import {
  Camera,
  Droplets,
  BatteryCharging,
  Snowflake,
  Wrench,
  Flame,
  Landmark,
  Target,
  Eye,
} from 'lucide-react';
import { useCMSQuery } from '../hooks/useStoreQueries';

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true },
  transition: { duration: 0.45, delay },
});

interface ServiceItem {
  title: string;
  separator: string;
  description: string;
  icon: React.ReactNode;
  iconBg: string;
}

const services: ServiceItem[] = [
  {
    title: 'CCTV Camera Solutions',
    separator: ' – ',
    description: 'Advanced security systems for homes and businesses, with expert installation and service.',
    icon: <Camera className="w-5 h-5 text-brand-600 dark:text-brand-400" />,
    iconBg: 'bg-brand-50 dark:bg-brand-950/60 border-brand-200/70 dark:border-brand-800/60',
  },
  {
    title: 'RO Water Purifiers',
    separator: ' – ',
    description: 'Sales, installation, and maintenance to ensure you always have access to safe and pure drinking water.',
    icon: <Droplets className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />,
    iconBg: 'bg-cyan-50 dark:bg-cyan-950/60 border-cyan-200/70 dark:border-cyan-800/60',
  },
  {
    title: 'UPS Inverters & Batteries',
    separator: ' – ',
    description: 'Power backup systems to keep your home and office running during outages.',
    icon: <BatteryCharging className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
    iconBg: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200/70 dark:border-emerald-800/60',
  },
  {
    title: 'AC & Refrigerator Repair & Service',
    separator: ' – ',
    description: 'Professional and prompt repair services for your cooling appliances.',
    icon: <Snowflake className="w-5 h-5 text-sky-600 dark:text-sky-400" />,
    iconBg: 'bg-sky-50 dark:bg-sky-950/60 border-sky-200/70 dark:border-sky-800/60',
  },
  {
    title: 'Washing Machine Repair & Service',
    separator: ': ',
    description: 'Professional and prompt repair services for your washing Machine.',
    icon: <Wrench className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
    iconBg: 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200/70 dark:border-indigo-800/60',
  },
  {
    title: 'Water Heater Repair & Service',
    separator: ': ',
    description: 'Professional and prompt repair services for your water heaters.',
    icon: <Flame className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
    iconBg: 'bg-amber-50 dark:bg-amber-950/60 border-amber-200/70 dark:border-amber-800/60',
  },
  {
    title: 'CSC & TN E-Sevai (ஏ-சேவை)',
    separator: ' – ',
    description: 'Authorized center for Common Service Center and Tamil Nadu e-Sevai services, helping citizens access a wide range of government services with ease.',
    icon: <Landmark className="w-5 h-5 text-brand-600 dark:text-brand-400" />,
    iconBg: 'bg-brand-50 dark:bg-brand-950/60 border-brand-200/70 dark:border-brand-800/60',
  },
];

export const About: React.FC = () => {
  const { data: cms } = useCMSQuery();
  const businessName = cms?.businessInfo?.name?.trim() || 'Quick Solutions';

  return (
    <div className="w-full overflow-x-hidden">
      {/* ── Hero / Introduction ── */}
      <section className="relative bg-gradient-to-br from-slate-900 via-slate-900 to-brand-950 text-white py-12 sm:py-20 px-4 overflow-hidden">
        <div className="absolute top-0 right-0 w-72 h-72 rounded-full bg-cyan-500/10 blur-[80px] pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-72 h-72 rounded-full bg-brand-500/10 blur-[80px] pointer-events-none" />

        <div className="max-w-4xl mx-auto text-center space-y-4 sm:space-y-5 relative z-10 flex flex-col items-center">
          <img
            src="/logo/logo.png"
            alt="Quick Solutions"
            className="h-16 sm:h-20 md:h-24 w-auto object-contain drop-shadow-[0_4px_16px_rgba(255,255,255,0.2)] mb-1"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
          <motion.h1
            {...fadeUp()}
            className="text-2xl sm:text-4xl md:text-5xl font-extrabold tracking-tight leading-tight text-white"
          >
            WELCOME TO {businessName.toUpperCase()}
          </motion.h1>
          <motion.p
            {...fadeUp(0.08)}
            className="text-lg sm:text-2xl font-bold gradient-text"
          >
            All Solutions at One Call
          </motion.p>
          <motion.p
            {...fadeUp(0.16)}
            className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-3xl mx-auto"
          >
            At Quick Solutions, we specialize in providing fast, reliable, and affordable solutions for your everyday needs. Whether it's ensuring clean drinking water, securing your home, keeping your appliances running smoothly, or helping you access essential government services – we've got you covered.
          </motion.p>
        </div>
      </section>

      {/* ── Key Services ── */}
      <section className="max-w-7xl mx-auto px-4 py-12 sm:py-16 space-y-8 sm:space-y-10">
        <motion.div {...fadeUp()} className="text-center">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Our Key Services Include:
          </h2>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
          {services.map((service, index) => {
            const isLastCentered = index === services.length - 1;
            return (
              <motion.div
                key={service.title}
                {...fadeUp(index * 0.05)}
                className={
                  isLastCentered
                    ? 'md:col-span-2 lg:col-span-3 md:max-w-lg lg:max-w-md md:mx-auto w-full'
                    : 'w-full'
                }
              >
                <div className="h-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-6 shadow-soft hover:shadow-lg hover:border-brand-200 dark:hover:border-brand-800/80 transition-all duration-200 flex flex-col gap-4">
                  <div
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${service.iconBg}`}
                  >
                    {service.icon}
                  </div>
                  <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed min-w-0 break-words">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {service.title}
                    </span>
                    {service.separator}
                    {service.description}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* ── Mission & Vision ── */}
      <section className="bg-slate-100/70 dark:bg-slate-900/50 border-t border-slate-200/80 dark:border-slate-800 py-12 sm:py-16 px-4">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
          <motion.div
            {...fadeUp()}
            className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-soft space-y-4"
          >
            <div className="w-12 h-12 rounded-xl bg-brand-50 dark:bg-brand-950/60 border border-brand-200/70 dark:border-brand-800/60 flex items-center justify-center">
              <Target className="w-6 h-6 text-brand-600 dark:text-brand-400" />
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              Our mission
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed break-words">
              To deliver fast, reliable, and customer-focused solutions for essential home services and digital access — including RO purifiers, security systems, power backup, appliance repairs, and e-governance support — with a commitment to quality, transparency, and trust.
            </p>
          </motion.div>

          <motion.div
            {...fadeUp(0.08)}
            className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-soft space-y-4"
          >
            <div className="w-12 h-12 rounded-xl bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200/70 dark:border-cyan-800/60 flex items-center justify-center">
              <Eye className="w-6 h-6 text-cyan-600 dark:text-cyan-400" />
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              Our Vision
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed break-words">
              To become the most trusted and accessible service provider in every household and community by offering a complete range of smart, secure, and sustainable solutions that improve daily life and bridge the digital divide.
            </p>
          </motion.div>
        </div>
      </section>
    </div>
  );
};
