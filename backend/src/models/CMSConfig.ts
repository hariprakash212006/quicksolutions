import mongoose, { Schema, Document } from 'mongoose';

export interface ICMSConfig extends Document {
  announcementBar?: {
    text: string;
    link?: string;
    active: boolean;
  };
  heroBanners: Array<{
    title: string;
    subtitle: string;
    image: string;
    ctaText: string;
    ctaLink: string;
    warpSettings?: {
      color: string;
      warpStrength: number;
      warpScale: number;
      speed: number;
      pointerInfluence: number;
      pointerStrength: number;
      refraction: number;
      fontSize: string;
    };
  }>;
  promoBanner?: {
    active?: boolean;
    badge: string;
    title: string;
    description: string;
    image: string;
    ctaText: string;
    ctaLink: string;
    couponCode?: string;
    discountTag?: string;
    countdownHours?: number;
    startTime?: Date;
    endTime?: Date;
    features?: string[];
    warpSettings?: {
      color: string;
      warpStrength: number;
      warpScale: number;
      speed: number;
      pointerInfluence: number;
      pointerStrength: number;
      refraction: number;
      fontSize: string;
    };
  };
  dealOfTheDay?: {
    active: boolean;
    badge: string;
    title: string;
    subtitle: string;
    productId?: string;
    productSlug?: string;
    originalPrice: number;
    dealPrice: number;
    discountPercentage: number;
    image: string;
    startTime?: Date;
    endTime?: Date;
    ctaText: string;
    ctaLink: string;
  };
  trustPoints: Array<{
    icon: string;
    title: string;
    description: string;
  }>;
  faqs: Array<{
    question: string;
    answer: string;
    category: string;
  }>;
  businessInfo: {
    name: string;
    domain: string;
    phone: string;
    email: string;
    whatsapp: string;
    address: string;
    gstin?: string;
    footerText?: string;
    businessHours?: string;
    mapEmbedUrl?: string;
    legalJurisdiction?: string;
    socialLinks?: {
      instagram?: string;
      youtube?: string;
      facebook?: string;
      twitter?: string;
    };
  };
  shippingConfig?: {
    allProductsFreeShipping: boolean;
    freeShippingThreshold: number;
    defaultShippingFee: number;
    enabled: boolean;
  };
}

const CMSConfigSchema: Schema = new Schema(
  {
    announcementBar: {
      text: { type: String, default: "Free Express Delivery on Orders Over 12,000 across India!" },
      link: { type: String, default: "/shop" },
      active: { type: Boolean, default: true },
    },
    heroBanners: [
      {
        title: { type: String, required: true },
        subtitle: { type: String, required: true },
        image: { type: String, required: true },
        ctaText: { type: String, default: "Shop Now" },
        ctaLink: { type: String, default: "/shop" },
        warpSettings: {
          color: { type: String, default: "#ffffff" },
          warpStrength: { type: Number, default: 0.08 },
          warpScale: { type: Number, default: 1.7 },
          speed: { type: Number, default: 0.55 },
          pointerInfluence: { type: Number, default: 0.42 },
          pointerStrength: { type: Number, default: 0.38 },
          refraction: { type: Number, default: 0.018 },
          fontSize: { type: String, default: "clamp(2rem, 8vw, 4.5rem)" },
        }
      },
    ],
    promoBanner: {
      active: { type: Boolean, default: true },
      badge: { type: String, default: "FLASH SALE • LIMITED TIME" },
      title: { type: String, default: "Mega Savings on CCTV Security Systems & Alkaline RO Purifiers" },
      description: { type: String, default: "Get complete security cabling, DVR setup & 14-stage RO installation at your doorstep with certified technicians." },
      image: { type: String, default: "https://images.unsplash.com/photo-1557597774-9d273605dfa9?w=1000&auto=format&fit=crop&q=80" },
      ctaText: { type: String, default: "Shop Promotional Deals" },
      ctaLink: { type: String, default: "/shop" },
      couponCode: { type: String, default: "QUICK500" },
      discountTag: { type: String, default: "FLAT ₹500 OFF" },
      countdownHours: { type: Number, default: 24 },
      startTime: { type: Date },
      endTime: { type: Date },
      features: { type: [String], default: ["Free Onsite Inspection", "Same-Day Dispatch Across India", "2 Years Official Warranty"] },
      warpSettings: {
        color: { type: String, default: "#ffffff" },
        warpStrength: { type: Number, default: 0.06 },
        warpScale: { type: Number, default: 1.5 },
        speed: { type: Number, default: 0.4 },
        pointerInfluence: { type: Number, default: 0.3 },
        pointerStrength: { type: Number, default: 0.2 },
        refraction: { type: Number, default: 0.015 },
        fontSize: { type: String, default: "clamp(1.8rem, 6vw, 3.5rem)" },
      }
    },
    dealOfTheDay: {
      active: { type: Boolean, default: true },
      badge: { type: String, default: 'Deal of the Day' },
      title: { type: String, default: 'CP Plus 4MP Smart Wi-Fi PTZ Camera' },
      subtitle: { type: String, default: '360° Vision, Color Night Vision, Two-Way Audio. Secure your home instantly with AI motion tracking.' },
      productId: { type: Schema.Types.ObjectId, ref: 'Product' },
      productSlug: { type: String, default: '' },
      originalPrice: { type: Number, default: 4999 },
      dealPrice: { type: Number, default: 2499 },
      discountPercentage: { type: Number, default: 50 },
      image: { type: String, default: 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&q=80&w=600' },
      startTime: { type: Date },
      endTime: { type: Date },
      ctaText: { type: String, default: 'Grab the Deal' },
      ctaLink: { type: String, default: '/shop' },
    },
    trustPoints: [
      {
        icon: { type: String, required: true },
        title: { type: String, required: true },
        description: { type: String, required: true },
      },
    ],
    faqs: [
      {
        question: { type: String, required: true },
        answer: { type: String, required: true },
        category: { type: String, default: 'General' },
      },
    ],
    businessInfo: {
      name: { type: String, default: 'Quick Solutions' },
      domain: { type: String, default: 'quicksolutionsforu.in' },
      phone: { type: String, default: '+91 70103 32353' },
      email: { type: String, default: 'support@quicksolutionsforu.in' },
      whatsapp: { type: String, default: '+91 70103 32353' },
      address: { type: String, default: '310B, AA Builders Complex, Sivakasi Main Road, Malli, Srivilliputtur (TK), Virudhunagar (Dist) - 626141' },
      gstin: { type: String, default: '' },
      footerText: { type: String, default: 'Quick Solutions is India’s authorized dealer & distributor of Hikvision, CP Plus, Dahua CCTV cameras & Copper RO Water Purifiers.' },
      businessHours: { type: String, default: 'Mon–Sat: 9:30 AM – 8:00 PM' },
      mapEmbedUrl: { type: String, default: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3935.1613487583536!2d77.68465577483896!3d9.494692190586417!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3b06dd1b3ebde03b%3A0xf45058f84b7b03f3!2sQUICK%20SOLUTIONS!5e0!3m2!1sen!2sin!4v1791686901663!5m2!1sen!2sin' },
      legalJurisdiction: { type: String, default: 'Virudhunagar, Tamil Nadu, India' },
      socialLinks: {
        instagram: { type: String, default: '' },
        youtube: { type: String, default: '' },
        facebook: { type: String, default: '' },
        twitter: { type: String, default: '' },
      },
    },
    shippingConfig: {
      allProductsFreeShipping: { type: Boolean, default: false },
      freeShippingThreshold: { type: Number, default: 2000 },
      defaultShippingFee: { type: Number, default: 99 },
      enabled: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

export default mongoose.model<ICMSConfig>('CMSConfig', CMSConfigSchema);

