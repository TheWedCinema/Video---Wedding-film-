import { useEffect, useState } from "react";
import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

/**
 * Public studio branding for a wedding slug (logo, position, opacity,
 * apply_photos / apply_video flags). Returns null while loading or when
 * branding is disabled/absent.
 */
export default function useStudioBranding(slug) {
  const [brand, setBrand] = useState(null);

  useEffect(() => {
    if (!slug) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await axios.get(`${API}/weddings/${slug}/branding`);
        if (!cancelled && data.enabled) setBrand(data);
      } catch (e) {
        console.error("Failed to load studio branding", e);
      }
    })();
    return () => { cancelled = true; };
  }, [slug]);

  return brand;
}
