import { renderAgenda } from './agenda.js';
import { renderMonth } from './month.js';
import { renderText } from './text.js';
import { renderPhotos } from './photos.js';

export const RENDERERS = {
  agenda: renderAgenda,
  month: renderMonth,
  text: renderText,
  photos: renderPhotos,
};
