// Sugestões automáticas ao importar um lugar do Google (categoria, tag, área,
// custo médio e link do menu), a partir dos "signals" devolvidos por
// /api/places/google?action=importPhotos. Regras explícitas, sem IA:
// - categoria e área: SEMPRE escolhidas das listas existentes, nunca criadas;
// - tag: usa uma da lista da categoria; se não houver, cria uma nova
//   (emoji + nome do tipo no Google), que passa a existir ao salvar o lugar.
import { tagOptionsFor } from '../data/placeTagOptions.js';
import { subcategoriesFor } from '../data/subcategories.js';

const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const has = (types, ...wanted) => wanted.some((t) => types.includes(t));

const FOOD_TYPES = ['restaurant', 'cafe', 'coffee_shop', 'bakery', 'bar', 'pub', 'bar_and_grill', 'meal_takeaway',
  'meal_delivery', 'ice_cream_shop', 'fast_food_restaurant', 'food_court', 'dessert_shop', 'donut_shop',
  'sandwich_shop', 'hamburger_restaurant', 'pizza_restaurant', 'seafood_restaurant', 'steak_house'];

function suggestCategory({ types, primaryType, name }) {
  if (has(types, 'airport')) return 'Aeroporto';
  if (has(types, 'lodging', 'hotel', 'resort_hotel')) return 'Hotel';
  if (has(types, 'amusement_park', 'theme_park')) return 'Parque';
  if (has(types, 'supermarket', 'grocery_store', 'warehouse_store')) return 'Mercado';
  // Comida vem ANTES de qualquer regra por nome: um restaurante dentro de um
  // outlet/shopping (ex: "Ford's Garage Orlando International Outlets") é
  // restaurante, não outlet. O tipo primário do Google manda.
  const primaryIsFood = !!primaryType && (FOOD_TYPES.includes(primaryType) || primaryType.endsWith('_restaurant'));
  if (primaryIsFood || (has(types, ...FOOD_TYPES) && !has(types, 'shopping_mall'))) return 'Restaurante';
  if (has(types, 'shopping_mall')) return /outlet/i.test(name) ? 'Outlets' : 'Shopping';
  if (/outlet/i.test(name) && has(types, 'store', 'clothing_store', 'shoe_store', 'department_store')) return 'Outlets';
  if (has(types, 'department_store', 'clothing_store', 'shoe_store', 'electronics_store', 'gift_shop',
    'toy_store', 'book_store', 'store')) return 'Loja';
  return '';
}

// Tipo do Google -> tag que já existe na lista de Restaurante (ordem importa:
// o tipo primário é testado primeiro, depois os demais tipos).
const RESTAURANT_TAGS = {
  seafood_restaurant: '🦐 Frutos do mar',
  breakfast_restaurant: '🍳 Breakfast',
  brunch_restaurant: '🍳 Breakfast',
  hamburger_restaurant: '🍔 Hambúrguer',
  cafe: '☕ Café',
  coffee_shop: '☕ Café',
  pizza_restaurant: '🍕 Pizza',
  italian_restaurant: '🍝 Italiano',
  bakery: '🥐 Padaria',
  japanese_restaurant: '🍣 Japonesa',
  sushi_restaurant: '🍣 Japonesa',
  barbecue_restaurant: '🍖 Churrasco',
  sandwich_shop: '🥪 Sanduíche',
  steak_house: '🥩 Steakhouse',
  african_restaurant: '🍽️ Africana',
  buffet_restaurant: '🍽️ Buffet',
  french_restaurant: '🥖 Francesa',
  chinese_restaurant: '🥢 Chinesa',
  mexican_restaurant: '🌮 Mexicana',
  ice_cream_shop: '🍦 Sorveteria',
  dessert_shop: '🍦 Sorveteria',
  bar: '🍹 Bar',
  pub: '🍹 Bar',
  spanish_restaurant: '🍷 Espanhol',
  tapas_restaurant: '🍷 Espanhol',
  donut_shop: '🍩 Rosquinha',
  german_restaurant: '🍺 Alemã',
  american_restaurant: '🍽️ Americano',
  food_court: '🍽️ Praça de alimentação',
};

// Emoji pra tags novas (tipos de culinária que ainda não estão na lista).
const NEW_TAG_EMOJI = {
  chicken_restaurant: '🍗', korean_restaurant: '🍲', thai_restaurant: '🍜', vietnamese_restaurant: '🍜',
  ramen_restaurant: '🍜', indian_restaurant: '🍛', brazilian_restaurant: '🇧🇷', greek_restaurant: '🥙',
  mediterranean_restaurant: '🫒', middle_eastern_restaurant: '🥙', turkish_restaurant: '🥙',
  vegetarian_restaurant: '🥗', vegan_restaurant: '🥗', hot_dog_restaurant: '🌭', fast_food_restaurant: '🍟',
  latin_american_restaurant: '🌮', peruvian_restaurant: '🍽️', caribbean_restaurant: '🍽️',
};

// "Restaurante de frango" / "Restaurante coreano" -> "Frango" / "Coreano".
function tagLabelFromDisplayName(displayName) {
  const base = (displayName || '')
    .replace(/^restaurante\s+(especializado\s+em\s+|de\s+|do\s+|da\s+)?/i, '')
    .replace(/^especializado\s+em\s+/i, '')
    .trim();
  if (!base) return '';
  return base.charAt(0).toUpperCase() + base.slice(1);
}

// Pistas no nome e no resumo do lugar, para quando o Google só diz "restaurante"
// ou "norte-americano" (ex: Ford's Garage vem como americano + bar, mas o
// resumo fala em burgers). Ordem = prioridade; só vale pra tipos genéricos.
const KEYWORD_TAGS = [
  [/\b(burgers?|hamb[uú]rgue?r(es)?|smashburger|five guys|shake shack|ford'?s garage|johnny rockets|red robin|fuddruckers|in-n-out|wendy'?s|mcdonald'?s|burger king)\b/i, '🍔 Hambúrguer'],
  [/\b(pizza|pizzeria|pizzaria)\b/i, '🍕 Pizza'],
  [/\b(chick-?fil-?a|sandwiches?|sandu[ií]che)\b/i, '🥪 Sanduíche'],
  [/\b(steak ?house|steaks?|churrascaria|prime rib)\b/i, '🥩 Steakhouse'],
  [/\b(barbecue|bbq|churrasco|smokehouse)\b/i, '🍖 Churrasco'],
  [/\b(seafood|lobster|shrimp|oyster|crab|frutos do mar|fish house)\b/i, '🦐 Frutos do mar'],
  [/\b(sushi|ramen|hibachi|teppanyaki|japanese|japon[eê]s)\b/i, '🍣 Japonesa'],
  [/\b(tacos?|burritos?|mexican|mexicana?)\b/i, '🌮 Mexicana'],
  [/\b(ice cream|gelato|sorvete|frozen yogurt)\b/i, '🍦 Sorveteria'],
  [/\b(donuts?|doughnuts?|rosquinha)\b/i, '🍩 Rosquinha'],
  [/\b(pancakes?|waffles?|breakfast|caf[eé] da manh[aã])\b/i, '🍳 Breakfast'],
];
const WEAK_SECONDARY = ['breakfast_restaurant', 'brunch_restaurant', 'bakery', 'cafe', 'coffee_shop', 'bar', 'pub', 'ice_cream_shop', 'dessert_shop', 'donut_shop', 'sandwich_shop', 'food_court'];
const GENERIC_PRIMARY = ['restaurant', 'food', 'american_restaurant', 'fast_food_restaurant', 'family_restaurant', 'bar_and_grill', 'meal_takeaway', 'bar', 'pub'];

function suggestTag(category, { types, primaryType, primaryTypeDisplayName, name, summary }) {
  const options = tagOptionsFor(category);
  if (category === 'Restaurante') {
    const generic = !primaryType || GENERIC_PRIMARY.includes(primaryType);
    // Tipo primário específico e conhecido vence.
    if (!generic && RESTAURANT_TAGS[primaryType]) return RESTAURANT_TAGS[primaryType];
    // Tipo genérico: procura pista no nome/resumo e depois em tipos secundários específicos.
    if (generic) {
      const text = `${name || ''} ${summary || ''}`;
      for (const [re, tag] of KEYWORD_TAGS) if (re.test(text)) return tag;
      // Só tipos de culinária: "bakery", "bar", "cafe"... aparecem como extra
      // em muito restaurante (ex: Cheesecake Factory) e não definem o lugar.
      for (const t of types) {
        if (!GENERIC_PRIMARY.includes(t) && !WEAK_SECONDARY.includes(t) && RESTAURANT_TAGS[t]) return RESTAURANT_TAGS[t];
      }
      if (primaryType && RESTAURANT_TAGS[primaryType]) return RESTAURANT_TAGS[primaryType];
      return options.includes('🍽️ Restaurante') ? '🍽️ Restaurante' : '';
    }
    // Tipo primário específico mas fora da lista: cria uma tag nova.
    const label = tagLabelFromDisplayName(primaryTypeDisplayName);
    if (label && /restaurant|shop|cafe|bakery/.test(primaryType)) {
      const existing = options.find((o) => norm(o).includes(norm(label)));
      return existing || `${NEW_TAG_EMOJI[primaryType] || '🍽️'} ${label}`;
    }
    for (const t of types) if (RESTAURANT_TAGS[t] && !WEAK_SECONDARY.includes(t)) return RESTAURANT_TAGS[t];
    return options.includes('🍽️ Restaurante') ? '🍽️ Restaurante' : '';
  }
  if (category === 'Hotel') return /disney/i.test(name || '') && options.length ? options[0] : '🏨 Hotel';
  return options[0] || '';
}

// Centros aproximados (lat, lng, raio em km) para achar a área pela posição.
const AREA_SPOTS = [
  ['Universal CityWalk', 28.4731, -81.4688, 0.3],
  ['Islands of Adventure', 28.4710, -81.4710, 0.45],
  ['Universal Studios', 28.4743, -81.4678, 0.45],
  ['Magic Kingdom', 28.4177, -81.5812, 1.0],
  ['Epcot', 28.3747, -81.5494, 1.0],
  ['Hollywood Studios', 28.3575, -81.5583, 0.8],
  ['Animal Kingdom', 28.3553, -81.5901, 1.0],
  ['Disney Springs', 28.3705, -81.5190, 0.9],
];

function distanceKm(lat1, lng1, lat2, lng2) {
  const rad = (d) => (d * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

function suggestArea(category, { name, address, locality, lat, lng }) {
  const areas = subcategoriesFor(category);
  const pick = (candidate) => (areas.includes(candidate) ? candidate : '');

  if (category === 'Parque') return pick(/universal/i.test(name) ? 'Universal' : /disney/i.test(name) ? 'Disney' : '');

  if (lat != null && lng != null) {
    let best = null;
    for (const [area, aLat, aLng, radius] of AREA_SPOTS) {
      const d = distanceKm(lat, lng, aLat, aLng);
      if (d <= radius && (!best || d < best.d)) best = { area, d };
    }
    if (best && pick(best.area)) return best.area;
  }

  // Resorts Disney (fora dos parques e de Disney Springs).
  if (norm(locality) === 'bay lake' || (norm(locality) === 'lake buena vista' && /disney/i.test(name))) {
    if (pick('Hotéis Disney')) return 'Hotéis Disney';
  }

  const text = norm(`${name} ${address} ${locality}`);
  for (const area of areas) {
    if (['orlando', 'hoteis disney'].includes(norm(area))) continue;
    if (text.includes(norm(area))) return area;
  }
  if (norm(locality) === 'orlando' || /orlando/.test(norm(address))) return pick('Orlando');
  return '';
}

const PRICE_LEVEL_COST = { PRICE_LEVEL_INEXPENSIVE: 15, PRICE_LEVEL_MODERATE: 30, PRICE_LEVEL_EXPENSIVE: 60, PRICE_LEVEL_VERY_EXPENSIVE: 100 };

// Custo médio por pessoa (US$): ponto médio da faixa de preço do Google;
// sem faixa, estimativa pelo nível de preço (só para restaurantes).
function suggestCost(category, { priceMin, priceMax, priceLevel }) {
  const hasMin = Number.isFinite(priceMin);
  const hasMax = Number.isFinite(priceMax);
  if (hasMin && hasMax) return Math.round((priceMin + priceMax) / 2);
  if (hasMin || hasMax) return Math.round(hasMin ? priceMin : priceMax);
  if (category === 'Restaurante' && PRICE_LEVEL_COST[priceLevel]) return PRICE_LEVEL_COST[priceLevel];
  return null;
}

// Devolve só os campos que conseguiu preencher (strings vazias / null ficam de fora).
export function suggestFromGoogle({ name, address, signals }) {
  if (!signals) return {};
  const types = signals.types || [];
  const category = suggestCategory({ types, name });
  if (!category) return {};
  const ctx = { ...signals, types, name, address };
  const out = { category };
  const tag = suggestTag(category, ctx);
  if (tag) out.tag = tag;
  const subcategory = suggestArea(category, ctx);
  if (subcategory) out.subcategory = subcategory;
  const cost = suggestCost(category, ctx);
  if (cost != null) out.cost = String(cost);
  if (category === 'Restaurante' && signals.websiteUri) out.menuUri = signals.websiteUri;
  return out;
}
