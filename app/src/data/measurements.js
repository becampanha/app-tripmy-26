// Campos da tela Mais > Medidas: cada um tem um lado Brasil e um lado EUA, e
// opcionalmente uma conversão automática BR → EUA (`convert`). A conversão é
// só uma sugestão: os dois lados são editáveis, porque roupa varia por marca.
// `for`: categorias da pessoa em que o campo aparece (m = masculino,
// f = feminino, k = infantil).

export const CATEGORIES = [
  { value: 'm', label: 'Masculino' },
  { value: 'f', label: 'Feminino' },
  { value: 'k', label: 'Infantil' },
];

// Categoria inicial sugerida até a pessoa escolher a dela.
export const DEFAULT_CATEGORY = {
  Luciane: 'f', Marcos: 'm', Giulia: 'f', Bruno: 'm', 'Maria Luiza': 'k',
  Anna: 'k', Nicolas: 'k', Pedro: 'k', Isabela: 'f', Marco: 'm',
};

const num = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const fmt = (n, digits = 1) => String(Number(n.toFixed(digits))).replace('.', ',');

const cmToIn = (v) => {
  const n = num(v);
  return n == null ? '' : fmt(n / 2.54, 1);
};

function cmToFtIn(v) {
  let n = num(v);
  if (n == null) return '';
  if (n < 3) n *= 100; // "1,70" digitado em metros
  const totalIn = Math.round(n / 2.54);
  return `${Math.floor(totalIn / 12)}'${totalIn % 12}"`;
}

const kgToLb = (v) => {
  const n = num(v);
  return n == null ? '' : fmt(n * 2.20462, 1);
};

// Calçado adulto: tabela aproximada (varia por marca). Masculino BR → US M;
// feminino = masculino + 1,5.
const SHOE_MALE = {
  33: 1.5, 34: 3, 35: 4, 36: 4.5, 37: 5.5, 38: 6.5, 39: 7, 40: 8, 41: 8.5,
  42: 9.5, 43: 10, 44: 11, 45: 11.5, 46: 12.5,
};
const shoe = (female) => (v) => {
  const n = num(v);
  if (n == null || SHOE_MALE[Math.round(n)] == null) return '';
  const size = SHOE_MALE[Math.round(n)] + (female ? 1.5 : 0);
  return fmt(size, 1);
};

const LETTERS = { PP: 'XS', P: 'S', M: 'M', G: 'L', GG: 'XL', XG: 'XL', XGG: 'XXL', EG: 'XL', EGG: 'XXL' };
const letter = (v) => LETTERS[String(v).trim().toUpperCase()] || '';

// Vestido/saia/calça feminina: BR 38 → US 6.
const dress = (v) => {
  const n = num(v);
  return n == null || n < 32 || n > 56 ? '' : String(n - 32);
};

// Idade → numeração americana infantil (2T, 3T, 4T, depois 5, 6, 6X, 7...).
const kidAge = (v) => {
  const n = num(v);
  if (n == null) return '';
  if (n < 1) return 'Bebê';
  if (n <= 4) return `${Math.round(n)}T`;
  return String(Math.round(n));
};

// Terno/paletó masculino: BR 50 → US 40 (numeração brasileira = americana + 10).
// O corte (S curto, R regular, L longo) fica por conta de quem preenche.
const suit = (v) => {
  const n = num(v);
  return n == null || n < 42 || n > 64 ? '' : String(n - 10);
};

const ALL = ['m', 'f', 'k'];
const ADULT = ['m', 'f'];
const KIDS = ['k'];

export const MEASUREMENT_GROUPS = [
  {
    title: 'Corpo',
    fields: [
      { key: 'altura', label: 'Altura', br: 'cm', us: 'pés e pol.', brPh: '170', usPh: `5'7"`, convert: () => cmToFtIn, for: ALL },
      { key: 'peso', label: 'Peso', br: 'kg', us: 'lb', brPh: '70', usPh: '154', convert: () => kgToLb, for: ALL },
      { key: 'cintura', label: 'Cintura', br: 'cm', us: 'pol.', brPh: '80', usPh: '31,5', convert: () => cmToIn, for: ALL },
      { key: 'quadril', label: 'Quadril', br: 'cm', us: 'pol.', brPh: '95', usPh: '37,4', convert: () => cmToIn, for: ALL },
      { key: 'peito', label: 'Peito', br: 'cm', us: 'pol.', brPh: '95', usPh: '37,4', convert: () => cmToIn, for: ALL },
      { key: 'entrepernas', label: 'Entrepernas', br: 'cm', us: 'pol.', brPh: '80', usPh: '31,5', convert: () => cmToIn, for: ADULT },
    ],
  },
  {
    title: 'Roupas',
    fields: [
      { key: 'camiseta', label: 'Camiseta e blusa', br: 'P / M / G', us: 'S / M / L', brPh: 'M', usPh: 'M', convert: () => letter, for: ALL },
      { key: 'calca', label: 'Calça e jeans', br: 'número', us: 'cintura pol.', brPh: '40', usPh: '30', convert: (cat) => (cat === 'f' ? dress : null), for: ADULT },
      { key: 'bermuda', label: 'Bermuda e short', br: 'P / M / G', us: 'S / M / L', brPh: 'M', usPh: 'M', convert: () => letter, for: ALL },
      { key: 'vestido', label: 'Vestido e saia', br: 'número', us: 'número', brPh: '38', usPh: '6', convert: () => dress, for: ['f'] },
      { key: 'jaqueta', label: 'Jaqueta e casaco', br: 'P / M / G', us: 'S / M / L', brPh: 'M', usPh: 'M', convert: () => letter, for: ALL },
      { key: 'sutia', label: 'Sutiã', br: 'ex.: 42B', us: 'ex.: 32B', brPh: '42B', usPh: '32B', for: ['f'] },
      { key: 'intima', label: 'Cueca e calcinha', br: 'P / M / G', us: 'S / M / L', brPh: 'M', usPh: 'M', convert: () => letter, for: ADULT },
      { key: 'meia', label: 'Meia', br: 'número', us: 'tamanho', brPh: '39-43', usPh: '9-11', for: ALL },
      { key: 'pijama', label: 'Pijama e moda praia', br: 'P / M / G', us: 'S / M / L', brPh: 'M', usPh: 'M', convert: () => letter, for: ALL },
    ],
  },
  {
    title: 'Roupa social',
    fields: [
      { key: 'terno', label: 'Terno e paletó', br: 'número', us: 'peito pol. + corte (ex.: 40R)', brPh: '50', usPh: '40R', convert: () => suit, for: ['m'] },
      { key: 'blazer', label: 'Blazer e tailleur', br: 'número', us: 'número', brPh: '40', usPh: '8', convert: () => dress, for: ['f'] },
      { key: 'camisa_social', label: 'Camisa social (colarinho)', br: 'cm', us: 'pol.', brPh: '39', usPh: '15,4', convert: () => cmToIn, for: ['m'] },
      { key: 'camisa_manga', label: 'Camisa social (manga)', br: 'cm', us: 'pol.', brPh: '64', usPh: '25,2', convert: () => cmToIn, for: ['m'] },
      { key: 'camisa_social_f', label: 'Camisa social e blusa', br: 'P / M / G', us: 'S / M / L', brPh: 'M', usPh: 'M', convert: () => letter, for: ['f'] },
      { key: 'calca_social', label: 'Calça social', br: 'número', us: 'cintura pol.', brPh: '42', usPh: '32', convert: (cat) => (cat === 'f' ? dress : null), for: ADULT },
      { key: 'colete', label: 'Colete', br: 'P / M / G', us: 'S / M / L', brPh: 'M', usPh: 'M', convert: () => letter, for: ['m'] },
      { key: 'social_infantil', label: 'Roupa social (camisa, terno)', br: 'anos', us: 'tamanho (2T, 4T, 6...)', brPh: '6', usPh: '6', convert: () => kidAge, for: KIDS },
    ],
  },
  {
    title: 'Calçados',
    fields: [
      { key: 'tenis', label: 'Tênis e sapato', br: 'número', us: (cat) => (cat === 'f' ? 'feminino' : 'masculino'), brPh: '38', usPh: '7', convert: (cat) => (cat === 'f' ? shoe(true) : cat === 'm' ? shoe(false) : null), for: ALL },
      { key: 'chinelo', label: 'Chinelo', br: 'número', us: 'número', brPh: '39/40', usPh: '8', for: ALL },
    ],
  },
  {
    title: 'Acessórios',
    fields: [
      { key: 'cinto', label: 'Cinto', br: 'cm', us: 'pol.', brPh: '90', usPh: '35,4', convert: () => cmToIn, for: ADULT },
      { key: 'bone', label: 'Boné e chapéu', br: 'cm', us: 'S / M / L', brPh: '57', usPh: 'M', for: ALL },
      { key: 'anel', label: 'Anel', br: 'aro', us: 'número', brPh: '16', usPh: '7', for: ADULT },
      { key: 'luva', label: 'Luva', br: 'P / M / G', us: 'S / M / L', brPh: 'M', usPh: 'M', convert: () => letter, for: ALL },
    ],
  },
  {
    title: 'Infantil',
    fields: [
      { key: 'idade', label: 'Roupa por idade', br: 'anos', us: 'tamanho (2T, 4T, 6...)', brPh: '4', usPh: '4T', convert: () => kidAge, for: KIDS },
      { key: 'calcado_infantil', label: 'Calçado infantil', br: 'número', us: 'ex.: 11C', brPh: '28', usPh: '11C', for: KIDS },
      { key: 'fralda', label: 'Fralda', br: 'peso (kg)', us: 'peso (lb) / tamanho', brPh: '10', usPh: '22 lb', convert: () => kgToLb, for: KIDS },
    ],
  },
];

export function fieldsForCategory(group, category) {
  return group.fields.filter((f) => f.for.includes(category));
}

// Sugestão do lado EUA a partir do lado BR ('' se não houver conversão).
export function suggestUs(field, category, brValue) {
  const factory = field.convert && field.convert(category);
  if (!factory) return '';
  return factory(brValue) || '';
}

export function usLabel(field, category) {
  return typeof field.us === 'function' ? field.us(category) : field.us;
}
