const fs = require('fs');
const path = require('path');

const nemoDir = path.join(__dirname, '..', 'assets', 'nemo');
const outFile = path.join(__dirname, '..', 'src', 'constants', 'nemoAssets.ts');

const files = [
  'nemo-waving.png',
  'nemo-jar.gif',
  'nemo-body.png',
  'nemo-arm.png',
  'nemo-rays.png',
  'nemo-wave-animated.gif',
];
const missing = files.filter((f) => !fs.existsSync(path.join(nemoDir, f)));
if (missing.length > 0) {
  console.warn(`Warning: Missing Nemo assets in mobile/assets/nemo/: ${missing.join(', ')}`);
} else {
  console.log('Verified all 6 Nemo assets in mobile/assets/nemo/.');
}

const content = `import type { ImageSource } from 'expo-image';
import { NemoVariant } from '@/types/finance';

export const NEMO_ASSETS: Record<NemoVariant, ImageSource> = {
  waving: require('../../assets/nemo/nemo-waving.png'),
  jar: require('../../assets/nemo/nemo-jar.gif'),
};

export const NEMO_WAVE_LAYERS = {
  body: require('../../assets/nemo/nemo-body.png') as ImageSource,
  arm: require('../../assets/nemo/nemo-arm.png') as ImageSource,
  rays: require('../../assets/nemo/nemo-rays.png') as ImageSource,
  waveGif: require('../../assets/nemo/nemo-wave-animated.gif') as ImageSource,
};
`;

fs.writeFileSync(outFile, content, 'utf8');
console.log('Updated mobile/src/constants/nemoAssets.ts');
