import type { NextConfig } from "next";

// Portalas visas dinaminis (kiekvienas vartotojas mato pagal savo rolę), todėl išankstinis atvaizdavimas išjungtas.
const nextConfig: NextConfig = {
  cacheComponents: false,
  poweredByHeader: false,
};

export default nextConfig;
