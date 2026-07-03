import { useMemo, useState } from "react";
import { Download, Heart } from "lucide-react";

// Category taxonomy from the client-facing First Looks mockup
const CATEGORIES = ["ALL", "HIGHLIGHT", "HALDI", "SANGEET", "WEDDING", "RECEPTION"];

// Deterministic assignment: rotate categories through the photo array so we always
// get a mix even without server-side classification (until AI face-search wiring lands).
function categoryOf(index) {
  return CATEGORIES[1 + (index % (CATEGORIES.length - 1))];
}

export default function PhotoVault({ photos, wmSrc }) {
  const [filter, setFilter] = useState("ALL");
  const [favorites, setFavorites] = useState(new Set());

  const enriched = useMemo(
    () => photos.map((src, i) => ({ src, display: wmSrc ? wmSrc(src) : src, category: categoryOf(i) })),
    [photos, wmSrc],
  );

  const visible = filter === "ALL" ? enriched : enriched.filter((p) => p.category === filter);

  const counts = useMemo(() => {
    const map = { ALL: enriched.length };
    CATEGORIES.slice(1).forEach((c) => {
      map[c] = enriched.filter((p) => p.category === c).length;
    });
    return map;
  }, [enriched]);

  const toggleFav = (src) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(src)) next.delete(src); else next.add(src);
      return next;
    });
  };

  return (
    <section className="py-12" data-testid="photo-vault">
      <div className="max-w-7xl mx-auto px-6 md:px-12">
        <div className="flex items-end justify-between mb-8 flex-wrap gap-4">
          <div>
            <p className="font-sans-twc text-[11px] uppercase tracking-[0.3em] text-[#D4AF37] mb-3">The Photo Vault</p>
            <h2 className="font-serif-twc text-4xl md:text-5xl text-[#FDFBF7] tracking-tight">High-resolution<br /><span className="italic text-zinc-400">memories.</span></h2>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            {favorites.size > 0 && (
              <span className="inline-flex items-center gap-2 border border-pink-400/30 bg-pink-500/5 text-pink-300 font-sans-twc text-[10px] uppercase tracking-[0.22em] px-3 py-2 rounded-sm" data-testid="vault-favorites-count">
                <Heart size={12} fill="currentColor" /> {favorites.size} loved
              </span>
            )}
            <button className="bg-[#D4AF37] hover:bg-[#F3E5AB] text-black font-sans-twc text-xs uppercase tracking-[0.22em] px-5 py-3 rounded-sm transition inline-flex items-center gap-2" data-testid="vault-download-all">
              <Download size={14} /> Download All
            </button>
          </div>
        </div>

        {/* Category folder tabs (from uploaded First Looks mockup) */}
        <div className="flex gap-2 flex-wrap mb-8" data-testid="vault-categories">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setFilter(c)}
              className={`px-4 py-2 rounded-sm font-sans-twc text-[10px] uppercase tracking-[0.22em] transition ${filter === c ? "bg-[#D4AF37] text-black" : "border border-white/15 text-zinc-400 hover:text-white hover:border-white/25"}`}
              data-testid={`vault-cat-${c.toLowerCase()}`}
            >
              {c} <span className="opacity-60 ml-1">{counts[c]}</span>
            </button>
          ))}
        </div>

        {visible.length === 0 && (
          <p className="font-sans-twc text-zinc-500 text-xs uppercase tracking-[0.28em] py-12 text-center" data-testid="vault-empty">
            No photos in this category yet.
          </p>
        )}

        <div className="columns-2 md:columns-3 lg:columns-4 gap-4 space-y-4">
          {visible.map((p) => (
            <div key={p.src} className="break-inside-avoid overflow-hidden rounded-md group cursor-zoom-in relative" data-testid={`photo-${photos.indexOf(p.src)}`}>
              <img src={p.display} alt="" loading="lazy" className="w-full h-auto transition-transform duration-700 group-hover:scale-105" />
              <div className="absolute inset-x-0 bottom-0 p-3 flex items-center justify-between opacity-0 group-hover:opacity-100 transition bg-gradient-to-t from-black/80 to-transparent">
                <span className="font-sans-twc text-[10px] uppercase tracking-[0.22em] text-[#D4AF37]">/{p.category}</span>
                <button
                  onClick={(e) => { e.preventDefault(); toggleFav(p.src); }}
                  className={`p-1.5 rounded-full transition ${favorites.has(p.src) ? "bg-pink-500/20 text-pink-300" : "bg-black/40 text-zinc-300 hover:text-pink-300"}`}
                  data-testid={`fav-${photos.indexOf(p.src)}`}
                  aria-label="Toggle favorite"
                >
                  <Heart size={13} fill={favorites.has(p.src) ? "currentColor" : "none"} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
