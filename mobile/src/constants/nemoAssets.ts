import { ImageSourcePropType } from 'react-native';

/**
 * Original Nemo character assets.
 *
 * NOTE: The two original Nemo illustrations (waving and holding a savings jar)
 * were not present in the empty workspace when the project was initialized.
 * Per strict character identity rules, we do NOT substitute a generated mascot,
 * robot, or emoji. Place the original PNG files in `mobile/assets/nemo/`:
 *   - nemo-waving.png
 *   - nemo-jar.png
 * and run `node scripts/sync-nemo-assets.js`.
 */
export const NEMO_ASSETS: {
  waving: ImageSourcePropType | null;
  jar: ImageSourcePropType | null;
} = {
  waving: null,
  jar: null,
};

export const NEMO_ASSETS_AVAILABLE = Boolean(NEMO_ASSETS.waving && NEMO_ASSETS.jar);
