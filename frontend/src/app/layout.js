import "./globals.css";
import Script from "next/script";
import { DM_Sans, Cormorant_Garamond } from "next/font/google";
import { AuthProvider } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import ThemeWrapper from "@/components/ThemeWrapper";
import WhatsAppButton from "@/components/WhatsAppButton";
import Navbar from "@/components/NavBar";
import PaywallHost from "@/components/ui/Paywall";
import RefCapture from "@/components/RefCapture";
import VersionWatch from "@/components/ui/VersionWatch";
import MathFit from "@/components/ui/MathFit";

const BASE_URL = "https://stadispace.co.ke";

// Brand type, loaded once and self-hosted by Next (no runtime Google Fonts
// request). DM Sans: interface. Cormorant Garamond: the wordmark and public
// headlines only. Raw variables --font-dm-sans / --font-cormorant; globals.css
// maps them to Tailwind's font-sans / font-display.
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans", display: "swap" });
const cormorant = Cormorant_Garamond({
  subsets: ["latin"], weight: ["600", "700"], variable: "--font-cormorant", display: "swap",
});

export const metadata = {
  metadataBase: new URL(BASE_URL),
  title: {
    default: "StadiSpace | CBE Quizzes, Tutor & Revision for Grades 4-11",
    template: "%s | StadiSpace",
  },
  description:
    "Practise CBE the fun way. Quizzes marked instantly with step-by-step feedback, a tutor for every topic, revision notes, videos, games and coding. Start free.",
  keywords: [
    "CBE Kenya",
    "Kenya online learning",
    "Grade 4 5 6 7 8 9 10 11 quizzes",
    "Kenya primary school quizzes",
    "junior secondary quizzes Kenya",
    "CBE revision Kenya",
    "Kenya curriculum quizzes",
    "StadiSpace",
    "online learning Kenya",
    "school revision Kenya",
  ],
  authors: [{ name: "StadiSpace", url: BASE_URL }],
  creator: "StadiSpace",
  publisher: "StadiSpace",
  category: "Education",
  applicationName: "StadiSpace",

  openGraph: {
    type: "website",
    locale: "en_KE",
    url: BASE_URL,
    siteName: "StadiSpace",
    title: "StadiSpace | CBE Quizzes, Tutor & Revision for Grades 4-11",
    description:
      "Quizzes marked instantly with step-by-step feedback, a tutor for every topic, revision notes, videos, games and coding. Your first 5 quizzes come with everything open, then one free quiz a day.",
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "StadiSpace: CBE practice set by Kenyan teachers",
      },
    ],
  },

  twitter: {
    card: "summary_large_image",
    title: "StadiSpace | CBE Quizzes, Tutor & Revision for Grades 4-11",
    description:
      "Practise CBE the fun way. Quizzes marked instantly with step-by-step feedback, a tutor for every topic, revision notes, videos, games and coding. Start free.",
    images: ["/opengraph-image.png"],
  },

  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },

  alternates: {
    canonical: BASE_URL,
  },
};

// Tells Google the name to show above our search results.
const siteData = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "StadiSpace",
  alternateName: "StadiSpace Kenya",
  url: `${BASE_URL}/`,
  inLanguage: "en-KE",
};

const structuredData = {
  "@context": "https://schema.org",
  "@type": "EducationalOrganization",
  // Stable entity id so Google treats this as ONE distinct node (helps separate
  // us from the unrelated Tanzanian "StadiSpace"/MITZKITS of the same name).
  "@id": `${BASE_URL}/#organization`,
  name: "StadiSpace",
  alternateName: "StadiSpace Kenya",
  url: BASE_URL,
  logo: `${BASE_URL}/icon.png`,
  image: `${BASE_URL}/opengraph-image.png`,
  description:
    "StadiSpace is a Kenyan online learning platform for CBE (Competency Based Education) learners in Grades 4-11, built on the KICD curriculum designs. Learners take quizzes that are marked instantly with step-by-step feedback, including written answers, and can use hints, a tutor for every topic, flash cards, revision notes, books and videos. StadiPlay adds learning games such as trivia, chess and sudoku, and StadiSpace Code teaches coding. Parents can follow progress by learning area, and teachers can create assessment papers with marking schemes. A new learner's first 5 quizzes, taken within 14 days, come with everything open, then there is one free quiz a day. Subscriptions are paid by M-Pesa; current prices are on the subscribe page. StadiSpace is based in Kenya and is not affiliated with any other organisation of the same name.",
  address: {
    "@type": "PostalAddress",
    addressCountry: "KE",
  },
  areaServed: { "@type": "Country", name: "Kenya" },
  foundingLocation: {
    "@type": "Place",
    address: { "@type": "PostalAddress", addressCountry: "KE" },
  },
  educationalLevel: ["Grade 4", "Grade 5", "Grade 6", "Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11"],
  teaches: "Competency Based Education (CBE), Kenya",
  knowsAbout: [
    "CBE Kenya",
    "Kenya primary school revision",
    "Kenya junior secondary quizzes",
    "Grades 4-11 practice quizzes",
  ],
  inLanguage: "en-KE",
  // TODO: add sameAs with the official StadiSpace Kenya social profile URLs -
  // this is the strongest signal that links the brand name to THIS domain.
  // sameAs: ["https://facebook.com/…", "https://instagram.com/…", ...],
};


export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${dmSans.variable} ${cormorant.variable} dark`} data-theme="dark" suppressHydrationWarning>
      <head>
        <link
          rel="stylesheet"
          href="https://cdnjs.cloudflare.com/ajax/libs/mathquill/0.10.1/mathquill.min.css"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify([siteData, structuredData]) }}
        />
      </head>
      <body suppressHydrationWarning>

        <Script
          id="mathjax-config"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              window.MathJax = {
                tex: {
                  inlineMath: [['$', '$'], ['\\\\(', '\\\\)']],
                  displayMath: [['$$', '$$'], ['\\\\[', '\\\\]']]
                }
              };
            `,
          }}
        />

        <Script
          id="mathjax-script"
          src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-mml-chtml.js"
          strategy="afterInteractive"
        />

        <Script
          src="https://ajax.googleapis.com/ajax/libs/jquery/3.6.0/jquery.min.js"
          strategy="beforeInteractive"
        />

        <Script
          src="https://cdnjs.cloudflare.com/ajax/libs/mathquill/0.10.1/mathquill.min.js"
          strategy="afterInteractive"
        />

        <ThemeProvider>
          <ThemeWrapper>
            <AuthProvider>
              <Navbar />
              {children}
              <PaywallHost />
              <RefCapture />
            </AuthProvider>
          </ThemeWrapper>
        </ThemeProvider>
        <WhatsAppButton />
        <VersionWatch />
        <MathFit />
      </body>
    </html>
  );
}
