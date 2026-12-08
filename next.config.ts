import type { NextConfig } from "next";

// Portalas visas dinaminis (kiekvienas vartotojas mato pagal savo rolę), todėl išankstinis atvaizdavimas išjungtas.
const nextConfig: NextConfig = {
  cacheComponents: false,
  poweredByHeader: false,
  // Kvitų nuotraukos ir PDF siunčiami per serverio veiksmus.
  experimental: { serverActions: { bodySizeLimit: "15mb" } },
};

export default nextConfig;
