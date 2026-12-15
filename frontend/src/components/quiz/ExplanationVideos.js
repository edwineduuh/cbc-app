"use client";

/** YouTube videos the teacher linked in a question's explanation. */
export default function ExplanationVideos({ ids }) {
  const list = (Array.isArray(ids) ? ids : []).filter((id) => /^[\w-]{11}$/.test(id));
  if (!list.length) return null;
  return (
    <div style={{ margin: "12px 0" }}>
      <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--text-muted)", marginBottom: 8 }}>
        Watch
      </p>
      {list.map((id) => (
        <iframe
          key={id}
          src={`https://www.youtube-nocookie.com/embed/${id}?rel=0`}
          title="Video explanation"
          loading="lazy"
          allow="encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          style={{ width: "100%", aspectRatio: "16 / 9", border: 0, borderRadius: 10, display: "block", marginBottom: 8 }}
        />
      ))}
    </div>
  );
}
