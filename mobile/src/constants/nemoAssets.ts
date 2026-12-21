import type { ImageSource } from 'expo-image';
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
