// Meldingen tussen onderdelen van CUE (bijvoorbeeld: kijkgegevens gewijzigd), zonder dat ze elkaar hoeven te importeren
import { EventEmitter } from 'node:events';

export const bus = new EventEmitter();
