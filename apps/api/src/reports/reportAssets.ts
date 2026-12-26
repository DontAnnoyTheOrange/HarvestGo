import { readFileSync } from 'node:fs';

function pngDataUri(assetName: string): string {
  const bytes = readFileSync(new URL(`./assets/${assetName}`, import.meta.url));
  return `data:image/png;base64,${bytes.toString('base64')}`;
}

export const DEPARTMENT_OF_AGRICULTURE_LOGO_DATA_URI = pngDataUri('da-logo.png');
export const RACHELL_R_ANACAN_SIGNATURE_DATA_URI = pngDataUri('general-manager-signature.png');
