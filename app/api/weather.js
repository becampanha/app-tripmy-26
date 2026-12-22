// GET /api/weather?date=YYYY-MM-DD&lat=..&lng=..
//
// Se a data estiver dentro da janela de previsão real (Open-Meteo cobre até
// ~16 dias à frente), retorna a previsão real daquele dia. Caso contrário
// (datas distantes, ex: viagem meses no futuro), retorna a MÉDIA HISTÓRICA
// de min/max para aquele dia-do-ano, calculada a partir dos últimos 5 anos
// via o endpoint de arquivo histórico — com `isHistoricalAverage: true` pra
// o client sinalizar que é estimativa, não previsão real.

import { getSql } from './_db.js';

const HISTORY_YEARS = 5;
const FORECAST_WINDOW_DAYS = 16;

function daysBetween(a, b) {
  return Math.round((b - a) / 86400000);
}

async function fetchForecast(lat, lng, dateStr) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=temperature_2m_max,temperature_2m_min,weathercode&timezone=auto&start_date=${dateStr}&end_date=${dateStr}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Forecast API respondeu ${res.status}`);
  const data = await res.json();
  const i = data.daily.time.indexOf(dateStr);
  if (i === -1) return null;
  return {
    max: data.daily.temperature_2m_max[i],
    min: data.daily.temperature_2m_min[i],
    code: data.daily.weathercode[i],
  };
}

// Próximos ~7 dias: previsão do NWS (serviço meteorológico oficial dos EUA,
// grátis e sem chave; é a base que os sites americanos usam). Só as
// temperaturas vêm daqui, em °C: o NWS devolve °F e texto em inglês, e o
// ícone do tempo continua vindo do Open-Meteo (WMO code). Máxima = período
// do dia; mínima = período da noite que começa nesse dia (como nos sites).
const NWS_HEADERS = { 'User-Agent': 'family-trip-app', Accept: 'application/geo+json' };
const nwsCache = new Map(); // "lat,lng" -> { at, promise } (várias datas pedem a mesma previsão ao mesmo tempo)
const NWS_TTL_MS = 30 * 60 * 1000;

async function loadNwsPeriods(lat, lng) {
  const point = await fetch(`https://api.weather.gov/points/${Number(lat).toFixed(4)},${Number(lng).toFixed(4)}`, {
    headers: NWS_HEADERS,
    signal: AbortSignal.timeout(8000),
  });
  if (!point.ok) throw new Error(`NWS points ${point.status}`);
  const forecastUrl = (await point.json()).properties?.forecast;
  if (!forecastUrl) throw new Error('NWS sem URL de previsão');
  const fc = await fetch(forecastUrl, { headers: NWS_HEADERS, signal: AbortSignal.timeout(8000) });
  if (!fc.ok) throw new Error(`NWS forecast ${fc.status}`);
  return (await fc.json()).properties?.periods || [];
}

function getNwsPeriods(lat, lng) {
  const key = `${Number(lat).toFixed(2)},${Number(lng).toFixed(2)}`;
  const hit = nwsCache.get(key);
  if (hit && Date.now() - hit.at < NWS_TTL_MS) return hit.promise;
  const promise = loadNwsPeriods(lat, lng);
  nwsCache.set(key, { at: Date.now(), promise });
  promise.catch(() => nwsCache.delete(key));
  return promise;
}

const toCelsius = (t, unit) => Math.round(((unit === 'F' ? (t - 32) * 5 / 9 : t)) * 10) / 10;

async function fetchNwsTemps(lat, lng, dateStr) {
  const periods = await getNwsPeriods(lat, lng);
  const mine = periods.filter((p) => String(p.startTime).slice(0, 10) === dateStr);
  const day = mine.find((p) => p.isDaytime);
  const night = mine.find((p) => !p.isDaytime);
  if (!day || !night) return null;
  return { max: toCelsius(day.temperature, day.temperatureUnit), min: toCelsius(night.temperature, night.temperatureUnit) };
}

async function fetchHistoricalYear(lat, lng, year, month, day) {
  const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lng}&start_date=${dateStr}&end_date=${dateStr}&daily=temperature_2m_max,temperature_2m_min,weathercode&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = await res.json();
  if (!data.daily || data.daily.time.length === 0) return null;
  return {
    max: data.daily.temperature_2m_max[0],
    min: data.daily.temperature_2m_min[0],
    code: data.daily.weathercode[0],
  };
}

function average(nums) {
  const valid = nums.filter((n) => n != null);
  if (valid.length === 0) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

function mostCommonCode(codes) {
  const valid = codes.filter((c) => c != null);
  if (valid.length === 0) return null;
  const counts = {};
  for (const c of valid) counts[c] = (counts[c] || 0) + 1;
  return Number(Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]);
}

// Cotação USD->BRL (tela de Compras, resumo). Mantida como ?action neste
// mesmo arquivo pra não passar do limite de 12 Serverless Functions do plano
// Hobby (ver outras rotas com ?action).
//
// A última cotação fica SALVA NO BANCO (tabela exchange_rates): enquanto tiver
// menos de EXCHANGE_TTL_MS, é devolvida direto, sem chamar API externa. Passou
// disso, tenta AwesomeAPI e, se falhar, uma segunda fonte (open.er-api.com).
// Se tudo falhar, devolve a última cotação salva (mesmo velha, `stale: true`)
// — o valor em real nunca some, só pode atrasar de um dia pro outro.
const EXCHANGE_PAIR = 'USD-BRL';
const EXCHANGE_TTL_MS = 6 * 60 * 60 * 1000;
const EXCHANGE_FETCH_TIMEOUT_MS = 6000;

async function fetchJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(EXCHANGE_FETCH_TIMEOUT_MS) });
  if (!r.ok) throw new Error(`${new URL(url).host} respondeu ${r.status}`);
  return r.json();
}

async function fetchLiveRate() {
  try {
    const data = await fetchJson('https://economia.awesomeapi.com.br/json/last/USD-BRL');
    const rate = Number(data?.USDBRL?.bid);
    if (rate > 0) return rate;
  } catch {
    // cai pra segunda fonte
  }
  const data = await fetchJson('https://open.er-api.com/v6/latest/USD');
  const rate = Number(data?.rates?.BRL);
  if (!(rate > 0)) throw new Error('Resposta sem cotação válida');
  return rate;
}

async function readStoredRate(sql) {
  try {
    await sql`CREATE TABLE IF NOT EXISTS exchange_rates (
      pair TEXT PRIMARY KEY,
      rate NUMERIC NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
    const rows = await sql`SELECT rate, updated_at FROM exchange_rates WHERE pair = ${EXCHANGE_PAIR}`;
    if (!rows[0]) return null;
    return { rate: Number(rows[0].rate), updatedAt: new Date(rows[0].updated_at).getTime() };
  } catch {
    return null; // banco indisponível — segue só com a API externa
  }
}

async function fetchExchangeRate(res) {
  const sql = getSql();
  const stored = await readStoredRate(sql);

  if (stored && Date.now() - stored.updatedAt < EXCHANGE_TTL_MS) {
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json({ rate: stored.rate, cached: true, updatedAt: stored.updatedAt });
  }

  try {
    const rate = await fetchLiveRate();
    const updatedAt = Date.now();
    try {
      await sql`INSERT INTO exchange_rates (pair, rate, updated_at) VALUES (${EXCHANGE_PAIR}, ${rate}, now())
        ON CONFLICT (pair) DO UPDATE SET rate = EXCLUDED.rate, updated_at = now()`;
    } catch {
      // não conseguiu salvar — devolve a cotação mesmo assim
    }
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json({ rate, cached: false, updatedAt });
  } catch (err) {
    if (stored) {
      return res.status(200).json({ rate: stored.rate, cached: true, stale: true, updatedAt: stored.updatedAt });
    }
    return res.status(502).json({ error: 'Não foi possível obter a cotação', details: err.message });
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (req.query.action === 'exchangeRate') {
    return fetchExchangeRate(res);
  }

  const { date, lat, lng } = req.query;
  if (!date || !lat || !lng) {
    return res.status(400).json({ error: 'Parâmetros "date", "lat" e "lng" são obrigatórios' });
  }

  const target = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(target.getTime())) {
    return res.status(400).json({ error: 'Parâmetro "date" inválido, use YYYY-MM-DD' });
  }

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const diffDays = daysBetween(today, target);

  try {
    if (diffDays >= 0 && diffDays <= FORECAST_WINDOW_DAYS) {
      const forecast = await fetchForecast(lat, lng, date);
      if (forecast) {
        // Perto o bastante pro NWS cobrir: usa as temperaturas dele (se falhar
        // ou não cobrir o dia, fica o Open-Meteo, que já está em `forecast`).
        if (diffDays <= 6) {
          const nws = await fetchNwsTemps(lat, lng, date).catch(() => null);
          if (nws) return res.status(200).json({ ...forecast, ...nws, isHistoricalAverage: false, source: 'nws' });
        }
        return res.status(200).json({ ...forecast, isHistoricalAverage: false });
      }
    }

    const [, month, day] = date.split('-').map(Number);
    const currentYear = today.getUTCFullYear();
    const years = Array.from({ length: HISTORY_YEARS }, (_, i) => currentYear - 1 - i);

    const results = await Promise.all(
      years.map((y) => fetchHistoricalYear(lat, lng, y, month, day).catch(() => null))
    );

    const max = average(results.map((r) => r && r.max));
    const min = average(results.map((r) => r && r.min));
    const code = mostCommonCode(results.map((r) => r && r.code));

    if (max == null || min == null) {
      return res.status(502).json({ error: 'Não foi possível obter dados climáticos' });
    }

    return res.status(200).json({
      max: Math.round(max * 10) / 10,
      min: Math.round(min * 10) / 10,
      code,
      isHistoricalAverage: true,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Falha ao buscar clima', details: err.message });
  }
}
