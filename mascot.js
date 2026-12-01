// Gambit, the knight who reviews your games with you. One image per mood.
const MOODS = ['normal', 'happy', 'proud', 'shocked', 'think', 'encourage', 'sleepy'];

// size in CSS pixels; small sizes use the lighter 96px files
export function gambit(mood = 'normal', size = 48, extra = '') {
  const m = MOODS.includes(mood) ? mood : 'normal';
  const file = size <= 72 ? `${m}-sm` : m;
  return `<img class="gambit ${extra}" src="mascot/${file}.webp" width="${size}" height="${size}" alt="" draggable="false">`;
}

// The mood that fits a move classification
export function moodForMove(cls) {
  if (cls === 'brilliant' || cls === 'great') return 'proud';
  if (cls === 'blunder' || cls === 'mistake') return 'shocked';
  if (cls === 'miss' || cls === 'inaccuracy') return 'think';
  if (cls === 'best') return 'happy';
  return 'normal';
}
