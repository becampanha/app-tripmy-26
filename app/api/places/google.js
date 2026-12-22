import { put } from '@vercel/blob';
import { periodsToHoursSchedule } from './_hours.js';

// Proxy consolidado para as APIs do Google usadas no app — mantido num único
// arquivo (roteado por ?action=) para caber no limite de 12 Serverless
// Functions do plano Hobby da Vercel. Consolida o que antes eram os
// endpoints places/search, places/photo, places/details, places/map e
// /api/geocode. A chave fica só em process.env.GOOGLE_PLACES_API_KEY.

async function search(req, res, apiKey) {
  const query = req.query.q;
  if (!query || typeof query !== 'string') {
    return res.status(400).json({ error: 'Parâmetro "q" é obrigatório' });
  }

  const body = { textQuery: query, languageCode: 'pt-BR' };

  // Viés geográfico para a região de Orlando — evita que nomes genéricos
  // (ex: "Castle Park") retornem resultados de outras cidades/estados.
  const lat = req.query.lat ? Number(req.query.lat) : 28.4;
  const lng = req.query.lng ? Number(req.query.lng) : -81.5;
  const radiusMeters = req.query.radius ? Number(req.query.radius) : 50000;
  if (!Number.isNaN(lat) && !Number.isNaN(lng) && !Number.isNaN(radiusMeters)) {
    body.locationBias = {
      circle: { center: { latitude: lat, longitude: lng }, radius: radiusMeters },
    };
  }

  const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': [
        'places.id',
        'places.displayName',
        'places.formattedAddress',
        'places.types',
        'places.photos',
        'places.rating',
        'places.userRatingCount',
        'places.googleMapsUri',
      ].join(','),
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    return res.status(response.status).json({ error: 'Erro na Places API', details: errorBody });
  }

  const data = await response.json();
  return res.status(200).json(data);
}

async function details(req, res, apiKey) {
  const placeId = req.query.id;
  if (!placeId || typeof placeId !== 'string') {
    return res.status(400).json({ error: 'Parâmetro "id" é obrigatório' });
  }

  const response = await fetch(`https://places.googleapis.com/v1/places/${placeId}`, {
    method: 'GET',
    headers: {
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': ['id', 'displayName', 'types', 'primaryType', 'primaryTypeDisplayName', 'photos'].join(','),
    },
  });

  if (!response.ok) {
    const errorBody = await response.text();
    return res.status(response.status).json({ error: 'Erro na Places API', details: errorBody });
  }

  const data = await response.json();
  return res.status(200).json(data);
}

async function photo(req, res, apiKey) {
  const photoName = req.query.name;
  if (!photoName || typeof photoName !== 'string') {
    return res.status(400).json({ error: 'Parâmetro "name" é obrigatório' });
  }

  const maxWidthPx = req.query.maxWidthPx || '800';
  const url = `https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=${encodeURIComponent(maxWidthPx)}&key=${apiKey}`;
  const response = await fetch(url, { redirect: 'follow' });

  if (!response.ok) {
    const errorBody = await response.text();
    return res.status(response.status).json({ error: 'Erro ao buscar foto', details: errorBody });
  }

  const contentType = response.headers.get('content-type') || 'image/jpeg';
  const arrayBuffer = await response.arrayBuffer();
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.status(200).send(Buffer.from(arrayBuffer));
}

async function map(req, res, apiKey) {
  const { lat, lng } = req.query;
  if (!lat || !lng) {
    return res.status(400).json({ error: 'Parâmetros "lat" e "lng" são obrigatórios' });
  }

  const width = req.query.width || '600';
  const height = req.query.height || '300';
  const zoom = req.query.zoom || '15';
  const url = `https://maps.googleapis.com/maps/api/staticmap?center=${lat},${lng}&zoom=${zoom}&size=${width}x${height}&scale=2&style=feature:poi|visibility:off&key=${apiKey}`;
  const response = await fetch(url);

  if (!response.ok) {
    const errorBody = await response.text();
    return res.status(response.status).json({ error: 'Erro ao buscar mapa', details: errorBody });
  }

  const contentType = response.headers.get('content-type') || 'image/png';
  const arrayBuffer = await response.arrayBuffer();
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.status(200).send(Buffer.from(arrayBuffer));
}

async function geocode(req, res, apiKey) {
  const address = req.query.address;
  if (!address || typeof address !== 'string') {
    return res.status(400).json({ error: 'Parâmetro "address" é obrigatório' });
  }

  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${apiKey}`;
  const response = await fetch(url);
  const data = await response.json();

  if (data.status !== 'OK' || !data.results?.[0]) {
    return res.status(404).json({ error: 'Endereço não encontrado', status: data.status });
  }

  const { lat, lng } = data.results[0].geometry.location;
  res.setHeader('Cache-Control', 'public, max-age=2592000');
  return res.status(200).json({ lat, lng });
}

async function distance(req, res, apiKey) {
  const { originLat, originLng, destLat, destLng } = req.query;
  if (!originLat || !originLng || !destLat || !destLng) {
    return res.status(400).json({ error: 'Parâmetros "originLat", "originLng", "destLat" e "destLng" são obrigatórios' });
  }

  // Mesmo ponto de origem e destino (dois itens do roteiro no mesmo lugar,
  // ex: hotel duas vezes seguidas): a Routes API retorna uma rota degenerada
  // sem distanceMeters — resolve direto sem chamar a API.
  if (originLat === destLat && originLng === destLng) {
    res.setHeader('Cache-Control', 'public, max-age=2592000');
    return res.status(200).json({ distanceKm: 0, durationMin: 0 });
  }

  const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters',
    },
    body: JSON.stringify({
      origin: { location: { latLng: { latitude: Number(originLat), longitude: Number(originLng) } } },
      destination: { location: { latLng: { latitude: Number(destLat), longitude: Number(destLng) } } },
      travelMode: 'DRIVE',
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    return res.status(response.status).json({ error: 'Erro na Routes API', details: errorBody });
  }

  const data = await response.json();
  const route = data.routes?.[0];
  if (!route || typeof route.distanceMeters !== 'number') {
    return res.status(404).json({ error: 'Rota não encontrada' });
  }

  res.setHeader('Cache-Control', 'public, max-age=2592000');
  return res.status(200).json({
    distanceKm: route.distanceMeters / 1000,
    durationMin: Math.round(parseInt(route.duration, 10) / 60),
  });
}

// Rota real (ruas) ligando vários pontos em sequência — usado pelo mapa do
// dia do Roteiro (DayMap), pra traçar o caminho entre os lugares visitados
// na ordem do roteiro. Mesma Routes API já usada em `distance()` acima, só
// que aqui pedindo a polyline da rota em vez de só duração/distância, e
// aceitando N pontos intermediários (não só origem/destino).
async function route(req, res, apiKey) {
  const { points } = req.query;
  if (!points) {
    return res.status(400).json({ error: 'Parâmetro "points" é obrigatório' });
  }

  let parsed;
  try {
    parsed = JSON.parse(points);
  } catch {
    return res.status(400).json({ error: 'Parâmetro "points" precisa ser um JSON válido' });
  }

  if (!Array.isArray(parsed) || parsed.length < 2) {
    return res.status(400).json({ error: 'Parâmetro "points" precisa ter ao menos 2 pontos ({lat,lng})' });
  }

  const toLatLng = (p) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
  const [origin, ...rest] = parsed;
  const destination = rest.pop();
  const intermediates = rest;

  const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'routes.polyline.encodedPolyline,routes.duration,routes.distanceMeters',
    },
    body: JSON.stringify({
      origin: toLatLng(origin),
      destination: toLatLng(destination),
      intermediates: intermediates.map(toLatLng),
      travelMode: 'DRIVE',
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    return res.status(response.status).json({ error: 'Erro na Routes API', details: errorBody });
  }

  const data = await response.json();
  const routeData = data.routes?.[0];
  const encodedPolyline = routeData?.polyline?.encodedPolyline;
  if (!encodedPolyline) {
    return res.status(404).json({ error: 'Rota não encontrada' });
  }

  res.setHeader('Cache-Control', 'public, max-age=2592000');
  return res.status(200).json({
    encodedPolyline,
    distanceKm: routeData.distanceMeters / 1000,
    durationMin: Math.round(parseInt(routeData.duration, 10) / 60),
  });
}

// Busca até 3 fotos de um lugar no Google Places (a 1ª vira a foto principal,
// as próximas 2 viram fotos-vitrine) e sobe cada uma pro Vercel Blob, já que
// Functions são serverless (sem filesystem gravável persistente) — não dá
// pra salvar em public/places/ como os lugares inseridos manualmente antes
// do deploy. Usado pela tela de criar lugar, para popular fotos sem exigir
// escolha manual do usuário.
async function importPhotos(req, res, apiKey) {
  const placeId = req.query.placeId;
  if (!placeId || typeof placeId !== 'string') {
    return res.status(400).json({ error: 'Parâmetro "placeId" é obrigatório' });
  }

  const detailsResponse = await fetch(`https://places.googleapis.com/v1/places/${placeId}?languageCode=pt-BR`, {
    method: 'GET',
    headers: {
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'photos,editorialSummary,regularOpeningHours,types,primaryType,primaryTypeDisplayName,priceLevel,priceRange,websiteUri,location,addressComponents,generativeSummary',
    },
  });

  if (!detailsResponse.ok) {
    const errorBody = await detailsResponse.text();
    return res.status(detailsResponse.status).json({ error: 'Erro ao buscar fotos do lugar', details: errorBody });
  }

  const detailsData = await detailsResponse.json();
  const recommendation = detailsData.editorialSummary?.text || detailsData.generativeSummary?.overview?.text || null;
  const hoursSchedule = periodsToHoursSchedule(detailsData.regularOpeningHours?.periods);
  const signals = buildSignals(detailsData);
  const photoRefs = (detailsData.photos || []).slice(0, 3);
  if (photoRefs.length === 0) {
    return res.status(200).json({ photo: null, dishPhotos: [], recommendation, hoursSchedule, signals });
  }

  const uploaded = [];
  for (const ref of photoRefs) {
    const photoUrl = `https://places.googleapis.com/v1/${ref.name}/media?maxWidthPx=800&key=${apiKey}`;
    const photoResponse = await fetch(photoUrl, { redirect: 'follow' });
    if (!photoResponse.ok) continue; // pula fotos individuais que falharem, sem derrubar o import inteiro

    const contentType = photoResponse.headers.get('content-type') || 'image/jpeg';
    const buffer = Buffer.from(await photoResponse.arrayBuffer());
    const ext = contentType.includes('png') ? 'png' : 'jpg';

    const blob = await put(`places/${placeId}-${Date.now()}-${uploaded.length}.${ext}`, buffer, {
      access: 'public',
      contentType,
      token: process.env.BLOB_READ_WRITE_TOKEN,
    });
    uploaded.push(blob.url);
  }

  return res.status(200).json({
    photo: uploaded[0] || null,
    dishPhotos: uploaded.slice(1),
    recommendation,
    hoursSchedule,
    signals,
  });
}

// Sinais crus do Google que o front usa pra sugerir categoria/tag/área/custo/
// link do menu ao importar um lugar (ver src/utils/placeSuggestions.js). A
// Places API não tem campo de "menu": o site do estabelecimento é o mais
// próximo (sem parâmetros de rastreamento).
function buildSignals(d) {
  const units = (m) => (m && m.units !== undefined ? Number(m.units) : null);
  let websiteUri = d.websiteUri || null;
  if (websiteUri) {
    try {
      const u = new URL(websiteUri);
      for (const k of [...u.searchParams.keys()]) {
        if (k.startsWith('utm_') || k === 'y_source') u.searchParams.delete(k);
      }
      websiteUri = u.toString();
    } catch { /* mantém como veio */ }
  }
  return {
    types: d.types || [],
    primaryType: d.primaryType || null,
    primaryTypeDisplayName: d.primaryTypeDisplayName?.text || null,
    priceLevel: d.priceLevel || null,
    priceMin: units(d.priceRange?.startPrice),
    priceMax: units(d.priceRange?.endPrice),
    websiteUri,
    // Resumo do lugar (editorial ou, na falta, o gerado pelo Google): serve de
    // pista pra tag (ex: "burgers") e de recomendação quando não há editorial.
    summary: d.editorialSummary?.text || d.generativeSummary?.overview?.text || null,
    lat: d.location?.latitude ?? null,
    lng: d.location?.longitude ?? null,
    locality: (d.addressComponents || []).find((c) => (c.types || []).includes('locality'))?.longText || null,
  };
}

// Busca o `websiteUri` de um lugar — usado como aproximação do link do
// menu do restaurante (a Places API não tem campo dedicado "menu"; o site
// do estabelecimento costuma ser o que o Google Maps mostra como botão
// "Menu" no app, mas nem sempre é exatamente a página do cardápio — por
// isso é só um ponto de partida pra importação em lote, sujeito a revisão
// manual depois). Usado pelo script db/import-menu-links.cjs.
async function website(req, res, apiKey) {
  const placeId = req.query.placeId;
  if (!placeId || typeof placeId !== 'string') {
    return res.status(400).json({ error: 'Parâmetro "placeId" é obrigatório' });
  }

  const response = await fetch(`https://places.googleapis.com/v1/places/${placeId}`, {
    method: 'GET',
    headers: {
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'websiteUri',
    },
  });

  if (!response.ok) {
    const errorBody = await response.text();
    return res.status(response.status).json({ error: 'Erro ao buscar site do lugar', details: errorBody });
  }

  const data = await response.json();
  return res.status(200).json({ websiteUri: data.websiteUri || null });
}

const ACTIONS = { search, details, photo, map, geocode, distance, route, importPhotos, website };

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GOOGLE_PLACES_API_KEY não configurada' });
  }

  const action = ACTIONS[req.query.action];
  if (!action) {
    return res.status(400).json({ error: 'Parâmetro "action" inválido ou ausente', valid: Object.keys(ACTIONS) });
  }

  try {
    return await action(req, res, apiKey);
  } catch (err) {
    return res.status(500).json({ error: 'Falha ao consultar Google', details: err.message });
  }
}
