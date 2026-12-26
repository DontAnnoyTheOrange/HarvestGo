import { readFileSync } from 'node:fs';

function pngDataUri(assetUrl: URL): string {
  return `data:image/png;base64,${readFileSync(assetUrl).toString('base64')}`;
}

// Each path is written out in full on purpose. Next.js (Turbopack) resolved a path built from a
// variable to the same file every time, so the signature was loaded as the DA logo.
export const DEPARTMENT_OF_AGRICULTURE_LOGO_DATA_URI = pngDataUri(new URL('./assets/da-logo.png', import.meta.url));
export const RACHELL_R_ANACAN_SIGNATURE_DATA_URI = pngDataUri(new URL('./assets/general-manager-signature.png', import.meta.url));
