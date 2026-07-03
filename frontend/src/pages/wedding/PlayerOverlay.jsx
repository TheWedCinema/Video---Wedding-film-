import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, X, Settings, Gauge } from "lucide-react";
import { OVERLAY_FADE } from "@/constants/motion";

const QUALITIES = ["Auto / 4K", "2K HD", "1080p", "720p"];
const SPEEDS = [0.5, 1, 1.25, 1.5, 2];

// Channel-bug placement map (mirrors backend 9-point watermark grid)
const BUG_POSITION_CLS = {
  "top-left": "top-20 left-6", "top-center": "top-20 left-1/2 -translate-x-1/2", "top-right": "top-20 right-6",
  "center-left": "top-1/2 -translate-y-1/2 left-6", "center": "top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2", "center-right": "top-1/2 -translate-y-1/2 right-6",
  "bottom-left": "bottom-16 left-6", "bottom-center": "bottom-16 left-1/2 -translate-x-1/2", "bottom-right": "bottom-16 right-6",
};

function ChannelBug({ brand }) {
  if (!brand?.enabled || !brand.apply_video || (!brand.logo && !brand.text_fallback)) return null;
  const pos = BUG_POSITION_CLS[brand.position] || BUG_POSITION_CLS["bottom-right"];
  return (
    <div className={`absolute z-10 pointer-events-none select-none ${pos}`} style={{ opacity: brand.opacity }} data-testid="player-channel-bug">
      {brand.logo
        ? <img src={brand.logo} alt="Studio watermark" className="h-10 md:h-12 w-auto object-contain" />
        : <span className="font-serif-twc text-2xl md:text-3xl text-[#D4AF37] drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">{brand.text_fallback}</span>}
    </div>
  );
}

export default function PlayerOverlay({ src, title, brand, onClose }) {
  const videoRef = useRef(null);
  const [quality, setQuality] = useState(QUALITIES[0]);
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    const handler = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", handler); };
  }, [onClose]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed]);

  return (
    <motion.div
      {...OVERLAY_FADE}
      className="fixed inset-0 z-[80] bg-black"
      data-testid="player-overlay"
    >
      <div className="absolute top-5 left-6 right-6 z-10 flex items-center justify-between">
        <button onClick={onClose} className="text-zinc-300 hover:text-white inline-flex items-center gap-2 font-sans-twc text-xs uppercase tracking-[0.22em]" data-testid="player-close">
          <ArrowLeft size={16} /> Back
        </button>
        <p className="font-sans-twc text-xs uppercase tracking-[0.3em] text-zinc-400" data-testid="player-title">{title}</p>
        <div className="flex items-center gap-4">
          <div className="relative group">
            <button className="text-zinc-300 hover:text-white inline-flex items-center gap-2 font-sans-twc text-xs uppercase tracking-[0.22em]" data-testid="player-speed">
              <Gauge size={14} /> {speed}×
            </button>
            <div className="absolute right-0 top-full mt-2 bg-black/90 backdrop-blur border border-white/10 rounded-sm py-2 opacity-0 group-hover:opacity-100 invisible group-hover:visible transition-all min-w-[140px]">
              {SPEEDS.map((s) => (
                <button key={s} onClick={() => setSpeed(s)} className={`block w-full text-left px-4 py-2 text-xs font-sans-twc uppercase tracking-[0.18em] ${s === speed ? "text-[#D4AF37]" : "text-zinc-300 hover:text-white"}`} data-testid={`speed-${s.toString().replace('.', '-')}x`}>
                  {s}× {s === 0.5 ? "Slow" : s === 1 ? "Normal" : s === 2 ? "Fast" : ""}
                </button>
              ))}
            </div>
          </div>
          <div className="relative group">
            <button className="text-zinc-300 hover:text-white inline-flex items-center gap-2 font-sans-twc text-xs uppercase tracking-[0.22em]" data-testid="player-quality">
              <Settings size={14} /> {quality}
            </button>
            <div className="absolute right-0 top-full mt-2 bg-black/90 backdrop-blur border border-white/10 rounded-sm py-2 opacity-0 group-hover:opacity-100 invisible group-hover:visible transition-all min-w-[140px]">
              {QUALITIES.map((q) => (
                <button key={q} onClick={() => setQuality(q)} className={`block w-full text-left px-4 py-2 text-xs font-sans-twc uppercase tracking-[0.18em] ${q === quality ? "text-[#D4AF37]" : "text-zinc-300 hover:text-white"}`} data-testid={`quality-${q.replace(/[^a-z0-9]/gi, '-').toLowerCase()}`}>
                  {q}
                </button>
              ))}
            </div>
          </div>
          <button onClick={onClose} className="text-zinc-300 hover:text-white" data-testid="player-x"><X size={20} /></button>
        </div>
      </div>
      <video ref={videoRef} src={src} autoPlay controls playsInline className="w-full h-full object-contain bg-black" data-testid="player-video" />
      <ChannelBug brand={brand} />
    </motion.div>
  );
}
