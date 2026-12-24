import { getSql } from './_db.js';
import { sendPushToAll } from './_push.js';

// Bom-dia da viagem: push com o resumo do roteiro do dia, chamado pelo cron da
// Vercel (vercel.json) em GET /api/itinerary?action=morningPush. Arquivo `_`
// pra não criar a 13ª function (limite de 12 do plano Hobby).

// days.date não tem ano ("25/12"): sem este teto o aviso voltaria no ano que vem.
const TRIP_FIRST = '2026-12-25';
const TRIP_LAST = '2027-01-11';

const GREETINGS = [
  'Oh boy! Bom dia, pessoal! 🐭',
  'Ha-ha! Acorda, turma! 😄',
  'Bom dia, amigos! Prontos pra mágica? ✨',
  'Upa! Mais um dia de aventura! 🎉',
];

export function buildDigest(isoDate, day, activities) {
  const [, month, date] = isoDate.split('-');
  const greeting = month === '12' && date === '25' ? 'Ho-ho! Feliz Natal, pessoal! 🎄' : GREETINGS[Number(date) % GREETINGS.length];
  const theme = day.theme.replace(/^\P{L}+/u, '');
  const highlights = activities
    .map((a) => [a.time, a.title.trim()].filter(Boolean).join(' '))
    .slice(0, 3)
    .join(' • ');
  return {
    title: greeting,
    body: `Hoje é ${theme} ${day.theme.slice(0, day.theme.indexOf(theme)).trim()}${highlights ? `\n${highlights}` : ''}\nVeja o roteiro do dia!`,
    url: '/',
    tag: `bom-dia-${isoDate}`,
  };
}

export async function loadDigest(sql, isoDate) {
  if (isoDate < TRIP_FIRST || isoDate > TRIP_LAST) return null;
  const [, month, date] = isoDate.split('-');
  const [day] = await sql.query('SELECT id, theme FROM days WHERE date = $1', [`${date}/${month}`]);
  if (!day) return null;
  const activities = await sql.query(
    'SELECT time, title FROM activities WHERE day_id = $1 AND parent_activity_id IS NULL ORDER BY sort_order',
    [day.id]
  );
  return buildDigest(isoDate, day, activities);
}

// Aviso único da largada da viagem (24/12, 19h de Brasília).
const DEPARTURE_DATE = '2026-12-24';
const DEPARTURE = {
  title: 'Família, a viagem começou! Uhuuu! 🎉✈️',
  body: 'Ha-ha! Estão preparados? Agora é só aproveitar! 🐭✨\nNão deixem de conferir o roteiro.',
  url: '/',
  tag: 'largada',
};

export async function handleTripPush(req, res) {
  // A Vercel manda este cabeçalho nos crons quando CRON_SECRET existe.
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  let payload;
  if (req.query.action === 'departurePush') payload = today === DEPARTURE_DATE ? DEPARTURE : null;
  else payload = await loadDigest(getSql(), today);
  if (!payload) return res.status(200).json({ sent: false, today });
  await sendPushToAll(payload);
  return res.status(200).json({ sent: true, today });
}
