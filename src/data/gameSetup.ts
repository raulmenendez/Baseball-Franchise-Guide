/**
 * Recommended game setup so the simulation stays close to real baseball.
 * Setting names stay in English, as the game shows them; the explanation comes in both languages.
 * Sources: u4n.com "MLB The Show 26 best franchise settings" and Operation Sports "TrueSim project" (slider values).
 */
export type Tone = 'on' | 'off' | 'neutral';

export interface SetupRow {
  setting: string;
  value: string;
  tone: Tone;
  es: string;
  en: string;
}

export interface SetupGroup {
  id: string;
  es: string;
  en: string;
  noteEs?: string;
  noteEn?: string;
  rows: SetupRow[];
}

export const SETUP_GROUPS: SetupGroup[] = [
  {
    id: 'franchise',
    es: 'Al crear la franquicia',
    en: 'When you create the franchise',
    noteEs: 'Lo importante para que la primera temporada siga la real y la app te sirva de guía.',
    noteEn: 'What matters most so the first season follows the real one and the app can guide you.',
    rows: [
      { setting: 'Rosters', value: 'Live (latest)', tone: 'on',
        es: 'Antes de crear la franquicia carga el roster Live (Settings → File Management → Load → Roster → Live) y elige ese roster al empezar. Trae a los que subieron de las menores durante la temporada y las medias al día. La franquicia no se actualiza después: lo que tengas al crearla es lo que hay. La app carga estas mismas plantillas.',
        en: 'Before creating the franchise, load the Live roster (Settings → File Management → Load → Roster → Live) and pick it when you start. It includes the players called up from the minors during the season and current ratings. A franchise is not updated afterwards: what you start with is what you get. The app loads these same rosters.' },
      { setting: 'Default rosters', value: 'Avoid', tone: 'off',
        es: 'El roster por defecto es el del lanzamiento: deja lesionados de marzo en AAA fuera del 40-man y faltan los novatos que subieron más tarde. Puede darte problemas de waivers y DFA al empezar.',
        en: 'The default roster is the launch one: players hurt in March sit in AAA off the 40-man and later call-ups are missing. It can cause waiver and DFA trouble early on.' },
      { setting: 'Community roster (Roster Vault)', value: 'TrueSim · optional', tone: 'neutral',
        es: 'Si quieres más realismo, el roster TrueSim de Operation Sports re-valora a la mayoría de jugadores y más de 500 prospectos con datos reales, revisa alineaciones, rotaciones y lesiones, y va a juego con los sliders TrueSim de abajo. Búscalo en el Roster Vault. Sus medias no coinciden con las oficiales: corrige en la app con fotos.',
        en: 'For more realism, the Operation Sports TrueSim roster re-rates most players and 500+ prospects from real data, audits lineups, rotations and injuries, and goes with the TrueSim sliders below. Find it in the Roster Vault. Its ratings differ from the official ones: fix them in the app with photos.' },
      { setting: 'Teams controlled', value: '1 (your team)', tone: 'neutral',
        es: 'Controla solo tu equipo y deja que la CPU lleve los otros 29. Si prefieres controlar los 30 para copiar movimientos reales, deja a los demás en Auto.',
        en: 'Control only your team and let the CPU run the other 29. If you prefer 30-team control to copy real moves, leave the others on Auto.' },
      { setting: 'Injuries', value: 'ON', tone: 'on',
        es: 'Las lesiones forman parte de una temporada larga; sin ellas los resultados se alejan de la realidad.',
        en: 'Injuries are part of a long season; without them results drift away from reality.' },
      { setting: 'Injury Management', value: 'MLB only', tone: 'neutral',
        es: 'Si controlas los 30 equipos, así no tienes que gestionar las lesiones de las ligas menores.',
        en: 'With 30-team control, this spares you handling minor-league injuries.' },
      { setting: 'CPU Trades', value: 'ON (review them)', tone: 'neutral',
        es: 'Deja que la CPU haga traspasos para que la liga se mueva, pero evalúa los que te afecten en el Mercado de la app.',
        en: 'Let the CPU trade so the league moves, but check any that affect you in the app’s Market.' },
      { setting: 'Scouting & Finances', value: 'Auto', tone: 'on',
        es: 'Si estás empezando, que el juego lleve el ojeo y las finanzas mientras aprendes; la app te ayuda con fichajes y traspasos.',
        en: 'If you are starting out, let the game handle scouting and finances while you learn; the app helps with signings and trades.' },
    ],
  },
  {
    id: 'gameplay',
    es: 'Estilo de juego',
    en: 'Gameplay style',
    noteEs: 'Para que los partidos que juegues tú tengan marcadores y estadísticas creíbles.',
    noteEn: 'So the games you play yourself produce believable scores and stats.',
    rows: [
      { setting: 'Gameplay Style', value: 'Simulation', tone: 'on',
        es: 'El modo que más se acerca a los resultados reales de MLB.',
        en: 'The mode that gets closest to real MLB outcomes.' },
      { setting: 'Hitting / Pitching Difficulty', value: 'Hall of Fame', tone: 'neutral',
        es: 'Velocidad de bate y lanzamientos realistas. Si te cuesta, usa Dynamic: suele estabilizarse cerca de Hall of Fame.',
        en: 'Realistic bat speed and pitching. If it is too hard, use Dynamic: it usually settles near Hall of Fame.' },
      { setting: 'Fielding Difficulty', value: 'Normal', tone: 'neutral',
        es: 'Defensa justa sin castigar de más.',
        en: 'Fair defense without being punishing.' },
      { setting: 'Auto Fielding / Throwing', value: 'ON (optional)', tone: 'neutral',
        es: 'Opcional: así la defensa depende de los ratings de los jugadores.',
        en: 'Optional: defense then depends on player ratings.' },
      { setting: 'Umpire Accuracy', value: 'Personalized', tone: 'on',
        es: 'Zona de strike más realista, con errores de árbitro.',
        en: 'A more realistic strike zone, umpire misses included.' },
      { setting: 'ABS Challenge System', value: 'ON', tone: 'on',
        es: 'Añade la presión de pedir revisión en los momentos clave.',
        en: 'Adds the pressure of challenging calls in big moments.' },
      { setting: 'Wind', value: 'ON', tone: 'on',
        es: 'Vuelo de la bola más realista según el estadio y el día.',
        en: 'More realistic ball flight by ballpark and day.' },
      { setting: 'Injuries / Ejections', value: 'ON', tone: 'on',
        es: 'Imprevistos como en una temporada real.',
        en: 'Surprises, as in a real season.' },
      { setting: 'Presentation / Quick CPU Pitching', value: 'Fast Play / ON', tone: 'neutral',
        es: 'Para jugar 162 partidos sin escenas largas ni esperas del lanzador de la CPU.',
        en: 'To get through 162 games without long cutscenes or waiting on CPU pitchers.' },
    ],
  },
];

export interface Slider { name: string; value: number }

/**
 * Community "TrueSim" sliders (0–10 scale in the game), the same for you and the CPU.
 * Grouped as they appear in the sliders menu.
 */
export const SLIDER_GROUPS: { es: string; en: string; sliders: Slider[] }[] = [
  { es: 'Bateo', en: 'Hitting', sliders: [
    { name: 'Contact', value: 6 }, { name: 'Power', value: 5 }, { name: 'Timing', value: 4 },
    { name: 'Foul Frequency', value: 5 }, { name: 'Solid Hits', value: 2 },
  ] },
  { es: 'Pitcheo', en: 'Pitching', sliders: [
    { name: 'Starter Stamina', value: 8 }, { name: 'Reliever Stamina', value: 8 }, { name: 'Pitcher Control', value: 7 },
    { name: 'Pitcher Consistency', value: 7 }, { name: 'Strike Frequency', value: 3 }, { name: 'Manager Hook', value: 0 },
    { name: 'Pickoff', value: 0 }, { name: 'Pitch Speed', value: 5 },
  ] },
  { es: 'Defensa', en: 'Fielding', sliders: [
    { name: 'IF Fielding Errors', value: 7 }, { name: 'OF Fielding Errors', value: 3 }, { name: 'IF Throwing Errors', value: 10 },
    { name: 'OF Throwing Errors', value: 0 }, { name: 'Fielder Run Speed', value: 8 }, { name: 'Fielder Reaction', value: 4 },
    { name: 'IF Arm Strength', value: 0 }, { name: 'OF Arm Strength', value: 10 },
  ] },
  { es: 'Carreras y ambiente', en: 'Running and conditions', sliders: [
    { name: 'Baserunner Speed', value: 8 }, { name: 'Baserunner Steal Ability', value: 0 }, { name: 'Baserunner Steal Frequency', value: 6 },
    { name: 'Wind', value: 5 }, { name: 'Gameplay Injuries', value: 6 }, { name: 'Simulation Injuries', value: 6 },
    { name: 'Dynamic Difficulty', value: 0 },
  ] },
];

export const SETUP_SOURCES = [
  { label: 'u4n.com · MLB The Show 26 best franchise settings', url: 'https://www.u4n.com/news/mlb-the-show-26-best-franchise-settings.html' },
  { label: 'Operation Sports · TrueSim sliders', url: 'https://www.operationsports.com/mlb-the-show-26-truesim-project-explained-sliders-ratings-and-philosophy/' },
  { label: 'Operation Sports · How to update rosters in MLB The Show 26', url: 'https://www.operationsports.com/how-to-update-rosters-in-mlb-the-show-26/' },
];
