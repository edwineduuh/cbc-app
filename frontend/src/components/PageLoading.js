/** Shown for a moment while a browser-only page loads its code. */
export default function PageLoading() {
  return (
    <div className="flex items-center justify-center py-24" role="status" aria-label="Loading">
      <div className="w-8 h-8 rounded-full border-2 animate-spin"
        style={{ borderColor: "rgba(32,184,166,0.25)", borderTopColor: "#20B8A6" }} />
    </div>
  );
}
