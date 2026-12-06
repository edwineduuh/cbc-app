import Link from "next/link";
import Logo from "@/components/brand/Logo";

export const UPDATED = "6 December 2026";
export const CALL = { href: "tel:+254704699683", label: "0704 699683" };
export const WHATSAPP = { href: "https://wa.me/254717946924", label: "0717 946924" };

const LINKS = [
  ["/terms", "Terms of use"],
  ["/privacy", "Privacy policy"],
  ["/refunds", "Payments & refunds"],
];

/** Shared frame for the legal pages: logo, title, readable body, links to the others. */
export default function LegalPage({ title, intro, current, children }) {
  return (
    <div className="min-h-screen px-4 py-8 sm:py-12" style={{ background: "var(--bg)", color: "#E6EDF5" }}>
      <div className="max-w-2xl mx-auto">
        <Link href="/" aria-label="StadiSpace home" className="inline-block mb-8"><Logo size={22} /></Link>
        <h1 className="text-3xl sm:text-4xl font-bold mb-2" style={{ color: "#F5F7FA" }}>{title}</h1>
        <p className="text-sm mb-6" style={{ color: "#A9B9CC" }}>Last updated {UPDATED}</p>
        {intro && <p className="mb-8 leading-relaxed">{intro}</p>}
        <div className="legal space-y-8 leading-relaxed">{children}</div>

        <nav className="mt-12 pt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm" style={{ borderTop: "1px solid rgba(255,255,255,0.1)" }}>
          {LINKS.filter(([href]) => href !== current).map(([href, label]) => (
            <Link key={href} href={href} style={{ color: "#20B8A6" }}>{label}</Link>
          ))}
          <Link href="/" style={{ color: "#20B8A6" }}>Home</Link>
        </nav>
      </div>
      <style>{`
        .legal h2 { font-size: 1.15rem; font-weight: 700; color: #F5F7FA; margin-bottom: .5rem; }
        .legal p + p, .legal p + ul, .legal ul + p { margin-top: .6rem; }
        .legal ul { list-style: disc; padding-left: 1.25rem; }
        .legal li + li { margin-top: .35rem; }
        .legal a { color: #20B8A6; text-decoration: underline; }
        .legal strong { color: #F5F7FA; }
      `}</style>
    </div>
  );
}

/** "Call 0704 699683 or WhatsApp 0717 946924" */
export function Contact({ cap = false }) {
  return (
    <>
      {cap ? "Call" : "call"} <a href={CALL.href}>{CALL.label}</a> or WhatsApp <a href={WHATSAPP.href}>{WHATSAPP.label}</a>
    </>
  );
}
