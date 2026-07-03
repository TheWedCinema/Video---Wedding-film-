import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { motion } from "framer-motion";
import { BadgeCheck, ImagePlus, Loader2, Stamp, Trash2 } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const POSITIONS = [
  "top-left", "top-center", "top-right",
  "center-left", "center", "center-right",
  "bottom-left", "bottom-center", "bottom-right",
];

const FieldLabel = ({ children }) => (
  <p className="font-sans-twc text-[10px] uppercase tracking-[0.28em] text-zinc-500 mb-3">{children}</p>
);

function ToggleRow({ label, sub, checked, onChange, testId }) {
  return (
    <div className="flex items-center justify-between gap-4 border border-white/10 rounded-md p-4 bg-white/[0.02]">
      <div>
        <p className="font-sans-twc text-sm text-[#FDFBF7]">{label}</p>
        {sub && <p className="font-sans-twc text-xs text-zinc-500 mt-1">{sub}</p>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} data-testid={testId} className="data-[state=checked]:bg-[#D4AF37]" />
    </div>
  );
}

function PositionGrid({ value, onChange }) {
  return (
    <div className="grid grid-cols-3 gap-1.5 w-40" data-testid="branding-position-grid">
      {POSITIONS.map((p) => (
        <button
          key={p}
          onClick={() => onChange(p)}
          title={p}
          className={`h-10 rounded-sm border transition ${value === p ? "bg-[#D4AF37] border-[#D4AF37]" : "border-white/15 bg-white/[0.03] hover:border-[#D4AF37]/50"}`}
          data-testid={`branding-pos-${p}`}
        />
      ))}
    </div>
  );
}

export default function BrandingTab() {
  const [branding, setBranding] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const fileRef = useRef(null);

  const refreshPreview = useCallback(async () => {
    setPreviewing(true);
    try {
      const { data } = await axios.get(`${API}/studio/branding/preview?ts=${Date.now()}`, { responseType: "blob" });
      setPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(data); });
    } catch (e) {
      console.error("Preview render failed", e);
    } finally {
      setPreviewing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await axios.get(`${API}/studio/branding`);
        if (cancelled) return;
        setBranding(data);
        refreshPreview();
      } catch (e) {
        console.error("Failed to load branding", e);
        if (!cancelled) setBranding({ error: true });
      }
    })();
    return () => { cancelled = true; };
  }, [refreshPreview]);

  const set = (patch) => setBranding((b) => ({ ...b, ...patch }));

  const save = async () => {
    setSaving(true);
    try {
      const { enabled, position, opacity, scale, apply_photos, apply_video, text_fallback } = branding;
      const { data } = await axios.put(`${API}/studio/branding`, { enabled, position, opacity, scale, apply_photos, apply_video, text_fallback });
      setBranding(data);
      setSavedAt(Date.now());
      refreshPreview();
    } catch (e) {
      console.error("Failed to save branding", e);
    } finally {
      setSaving(false);
    }
  };

  const uploadLogo = (file) => {
    setUploadError(null);
    if (file.size > 2 * 1024 * 1024) { setUploadError("Logo must be under 2 MB."); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const { data } = await axios.post(`${API}/studio/branding/logo`, { logo_b64: reader.result });
        setBranding(data);
        refreshPreview();
      } catch (e) {
        console.error("Logo upload failed", e);
        setUploadError(e.response?.data?.detail || "Upload failed. Use a PNG or JPG.");
      }
    };
    reader.readAsDataURL(file);
  };

  const removeLogo = async () => {
    try {
      const { data } = await axios.delete(`${API}/studio/branding/logo`);
      setBranding(data);
      refreshPreview();
    } catch (e) {
      console.error("Logo delete failed", e);
    }
  };

  if (!branding) return <div className="py-24 text-center text-zinc-500 font-sans-twc text-xs uppercase tracking-[0.3em]" data-testid="branding-loading">Loading brand engine…</div>;
  if (branding.error) return <div className="py-24 text-center text-zinc-500 font-sans-twc text-xs uppercase tracking-[0.3em]" data-testid="branding-error">Unable to load branding settings</div>;

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mt-10 grid lg:grid-cols-2 gap-8" data-testid="branding-tab">
      {/* Controls */}
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <Stamp size={18} className="text-[#D4AF37]" strokeWidth={1.6} />
          <h2 className="font-serif-twc text-3xl text-[#FDFBF7] tracking-tight">Watermark & Brand Logo</h2>
        </div>
        <p className="font-sans-twc text-sm text-zinc-400 leading-relaxed max-w-lg">Burn your studio identity onto every delivered photo — and float it as a channel bug over films. Your brand travels with every share.</p>

        <ToggleRow label="Watermark engine" sub="Master switch for all branding" checked={branding.enabled} onChange={(v) => set({ enabled: v })} testId="branding-enabled-toggle" />

        {/* Logo uploader */}
        <div className="border border-white/10 rounded-md p-5 bg-white/[0.02]">
          <FieldLabel>Studio logo (PNG with transparency recommended)</FieldLabel>
          <div className="flex items-center gap-4">
            <button onClick={() => fileRef.current?.click()} className="w-28 h-20 border border-dashed border-white/20 hover:border-[#D4AF37]/60 rounded-sm flex items-center justify-center transition bg-[repeating-conic-gradient(#18181b_0%_25%,#0d0d0f_0%_50%)] bg-[length:16px_16px]" data-testid="branding-logo-drop">
              {branding.logo
                ? <img src={branding.logo} alt="Studio logo" className="max-w-full max-h-full object-contain p-1" data-testid="branding-logo-img" />
                : <ImagePlus size={20} className="text-zinc-500" />}
            </button>
            <div className="space-y-2">
              <button onClick={() => fileRef.current?.click()} className="block font-sans-twc text-[11px] uppercase tracking-[0.22em] text-[#D4AF37] hover:text-[#F3E5AB] transition" data-testid="branding-logo-upload-btn">
                {branding.has_logo ? "Replace logo" : "Upload logo"}
              </button>
              {branding.has_logo && (
                <button onClick={removeLogo} className="flex items-center gap-1.5 font-sans-twc text-[11px] uppercase tracking-[0.22em] text-zinc-500 hover:text-red-400 transition" data-testid="branding-logo-remove-btn">
                  <Trash2 size={12} /> Remove
                </button>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files[0] && uploadLogo(e.target.files[0])} data-testid="branding-logo-input" />
          </div>
          {uploadError && <p className="font-sans-twc text-xs text-red-400 mt-3" data-testid="branding-upload-error">{uploadError}</p>}
          <div className="mt-4">
            <FieldLabel>Text fallback (used when no logo)</FieldLabel>
            <input
              value={branding.text_fallback}
              onChange={(e) => set({ text_fallback: e.target.value })}
              maxLength={60}
              placeholder="e.g. Lumiere Films"
              className="w-full bg-black border border-white/15 focus:border-[#D4AF37]/60 rounded-sm px-4 py-3 font-sans-twc text-sm text-[#FDFBF7] placeholder:text-zinc-600 outline-none transition"
              data-testid="branding-text-fallback-input"
            />
          </div>
        </div>

        {/* Placement + sliders */}
        <div className="border border-white/10 rounded-md p-5 bg-white/[0.02] grid sm:grid-cols-2 gap-6">
          <div>
            <FieldLabel>Placement</FieldLabel>
            <PositionGrid value={branding.position} onChange={(p) => set({ position: p })} />
          </div>
          <div className="space-y-6">
            <div>
              <FieldLabel>Opacity — {Math.round(branding.opacity * 100)}%</FieldLabel>
              <Slider value={[branding.opacity]} min={0.05} max={1} step={0.05} onValueChange={([v]) => set({ opacity: v })} data-testid="branding-opacity-slider" />
            </div>
            <div>
              <FieldLabel>Size — {Math.round(branding.scale * 100)}% of frame</FieldLabel>
              <Slider value={[branding.scale]} min={0.05} max={0.4} step={0.01} onValueChange={([v]) => set({ scale: v })} data-testid="branding-scale-slider" />
            </div>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <ToggleRow label="Burn on photos" sub="Photo Vault downloads carry it" checked={branding.apply_photos} onChange={(v) => set({ apply_photos: v })} testId="branding-apply-photos-toggle" />
          <ToggleRow label="Channel bug on films" sub="Corner logo while playing" checked={branding.apply_video} onChange={(v) => set({ apply_video: v })} testId="branding-apply-video-toggle" />
        </div>

        <div className="flex items-center gap-4">
          <button onClick={save} disabled={saving} className="bg-[#D4AF37] hover:bg-[#F3E5AB] disabled:opacity-50 text-black font-sans-twc text-xs uppercase tracking-[0.22em] px-8 py-4 rounded-sm transition inline-flex items-center gap-2" data-testid="branding-save-btn">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <BadgeCheck size={14} />} Save & Re-render
          </button>
          {savedAt && !saving && <span className="font-sans-twc text-[11px] uppercase tracking-[0.22em] text-[#D4AF37]" data-testid="branding-saved-note">Saved · preview updated</span>}
        </div>
      </div>

      {/* Live preview */}
      <div>
        <div className="border border-white/10 rounded-md overflow-hidden bg-white/[0.02] sticky top-24">
          <div className="px-5 py-4 border-b border-white/5 flex items-center justify-between">
            <p className="font-sans-twc text-[10px] uppercase tracking-[0.28em] text-zinc-500">Live burn preview — real server render</p>
            {previewing && <Loader2 size={14} className="animate-spin text-[#D4AF37]" />}
          </div>
          {previewUrl
            ? <img src={previewUrl} alt="Watermark preview" className={`w-full transition ${previewing ? "opacity-40" : "opacity-100"}`} data-testid="branding-preview-img" />
            : <div className="aspect-[3/2] flex items-center justify-center text-zinc-600 font-sans-twc text-xs uppercase tracking-[0.28em]" data-testid="branding-preview-empty">Rendering…</div>}
          <p className="px-5 py-4 font-sans-twc text-xs text-zinc-500">This is the exact composite your clients receive — pixels are burned server-side by the delivery engine, not overlaid in the browser.</p>
        </div>
      </div>
    </motion.div>
  );
}
