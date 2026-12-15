/* eslint-disable @next/next/no-img-element */
/** The one logo + name laid across the middle of a page. Put it in a box that fills the page. */
export function WatermarkMark() {
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18, opacity: 0.06, transform: "rotate(-30deg)", flexShrink: 0 }}>
        <img src="/brand/symbol.svg" alt="" style={{ width: 92, height: 92 }} />
        <span style={{ fontSize: 80, fontWeight: 800, color: "#111827", letterSpacing: "-0.02em" }}>StadiSpace</span>
      </div>
    </div>
  );
}

/**
 * StadiSpace branding that appears only on paper: one faint slanted
 * logo + name across every page, and the footer with domain,
 * learner products, phone numbers and QR. Drop it inside any page
 * that people print.
 */
export default function PrintBranding() {
  return (
    <>
      <style>{`
        .ss-print { display: none; }
        @media print {
          .ss-print { display: block; }
          .ss-print-wm { position: fixed; inset: 0; overflow: hidden; pointer-events: none; z-index: 0; }
          .ss-print-foot { position: fixed; left: 0; right: 0; bottom: 0; background: #fff; z-index: 2; }
          body { padding-bottom: 28mm !important; }
        }
      `}</style>
      <div className="ss-print ss-print-wm" aria-hidden="true">
        <WatermarkMark />
      </div>
      <footer className="ss-print ss-print-foot">
        <div style={{ display: "flex", alignItems: "center", gap: 12, borderTop: "1px solid #d1d5db",
                      padding: "6px 12mm 6mm", fontSize: 10, lineHeight: 1.45, color: "#4b5563" }}>
          <img src="/brand/symbol.svg" alt="" style={{ width: 30, height: 30, flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <b style={{ color: "#111827" }}>StadiSpace · <span style={{ color: "#047857" }}>stadispace.co.ke</span></b><br />
            For learners: CBE practice quizzes marked instantly · Interactive lessons · Trivia &amp; flash cards · Books &amp; videos<br />
            Grades 4 - 11 · Call or WhatsApp 0704 699683 / 0717 946 924
          </div>
          <span style={{ fontSize: 9.5, fontWeight: 600, textAlign: "right", color: "#374151" }}>Scan to<br />practise</span>
          <img src="/brand/qr-stadispace.svg" alt="QR code to stadispace.co.ke" style={{ width: 52, height: 52 }} />
        </div>
      </footer>
    </>
  );
}
