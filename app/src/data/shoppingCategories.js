import { TShirtIcon } from '@solar-icons/react/bold/t-shirt';
import { BoxMinimalisticIcon } from '@solar-icons/react/bold/box-minimalistic';
import { MonitorIcon } from '@solar-icons/react/bold/monitor';
import { GiftIcon } from '@solar-icons/react/bold/gift';
import { PerfumeIcon } from '@solar-icons/react/bold/perfume';
import { Home2Icon } from '@solar-icons/react/bold/home-2';
import { Widget2Icon } from '@solar-icons/react/bold/widget-2';
import { GlassesIcon } from '@solar-icons/react/bold/glasses';
import { MedicalKitIcon } from '@solar-icons/react/bold/medical-kit';
import { ChefHatIcon } from '@solar-icons/react/bold/chef-hat';
import { BagHeartIcon } from '@solar-icons/react/bold/bag-heart';
import { BasketballIcon } from '@solar-icons/react/bold/basketball';

// Categorias fixas de compras — escolhidas no momento de criar/editar um
// item (ver ShoppingItemModal.jsx); cada uma vira uma aba na tela de
// Compras (ver ShoppingScreen.jsx). Lista fechada por decisão de produto:
// mais simples que deixar cada viajante criar suas próprias categorias, e
// cobre os casos mais prováveis de compra de viagem a Orlando.
export const SHOPPING_CATEGORIES = ['Vestuário', 'Calçados', 'Acessórios', 'Eletrônicos', 'Brinquedos', 'Beleza', 'Saúde', 'Casa', 'Alimentação', 'Presentes', 'Esportes', 'Outros'];

// Abas que todo viajante já tem por padrão, antes de configurar as suas
// (botão "+" da tela de Compras, ver ShoppingScreen.jsx).
export const DEFAULT_SHOPPING_TABS = ['Vestuário', 'Alimentação', 'Outros'];

// Ordem padrão das categorias (abas e lista de gestão): as abas padrão
// primeiro, depois as demais na ordem fixa. Cada viajante pode reordenar.
export const DEFAULT_SHOPPING_ORDER = [
  ...DEFAULT_SHOPPING_TABS,
  ...SHOPPING_CATEGORIES.filter((c) => !DEFAULT_SHOPPING_TABS.includes(c)),
];

// Ordem salva do viajante + categorias que ele ainda não posicionou (ex:
// categoria nova criada depois), sem repetir nem aceitar nome inválido.
export function resolveShoppingOrder(saved) {
  const base = Array.isArray(saved) && saved.length ? saved : DEFAULT_SHOPPING_ORDER;
  const valid = base.filter((c, i) => SHOPPING_CATEGORIES.includes(c) && base.indexOf(c) === i);
  return [...valid, ...DEFAULT_SHOPPING_ORDER.filter((c) => !valid.includes(c))];
};

// Ícone de cada categoria — usado na aba de Resumo (ver ShoppingScreen.jsx),
// que mostra só o ícone (sem o nome) pra ocupar menos espaço na fileira de
// abas. Não existe um ícone de "calçado/tênis" dedicado no pacote, por isso
// a aproximação via caixa de produto.
export const SHOPPING_CATEGORY_ICON = {
  'Vestuário': TShirtIcon,
  'Calçados': BoxMinimalisticIcon,
  'Eletrônicos': MonitorIcon,
  'Brinquedos': GiftIcon,
  'Beleza': PerfumeIcon,
  'Casa': Home2Icon,
  'Acessórios': GlassesIcon,
  'Saúde': MedicalKitIcon,
  'Alimentação': ChefHatIcon,
  'Presentes': BagHeartIcon,
  'Esportes': BasketballIcon,
  'Outros': Widget2Icon,
};

// Quantidade de unidades de um item (1 quando ainda não existir — itens
// criados antes da coluna `quantity`, inclusive os guardados em cache local).
export function shoppingItemQuantity(item) {
  return item.quantity > 0 ? item.quantity : 1;
}

// Imposto sobre vendas da Flórida pago no checkout: 6% estadual + 0.5% do
// condado de Orange (Orlando).
export const FLORIDA_SALES_TAX_RATE = 0.065;

// `price` é o valor UNITÁRIO SEM imposto (o que se digita na edição). Em todo
// lugar que mostra valor/soma, usar os helpers abaixo, que já incluem o imposto.
export function shoppingUnitTax(price) {
  return (price || 0) * FLORIDA_SALES_TAX_RATE;
}
export function shoppingUnitWithTax(price) {
  return (price || 0) * (1 + FLORIDA_SALES_TAX_RATE);
}

// Valor total de um item COM imposto (unitário com imposto × quantidade).
// Item sem preço conta 0 nos totais.
export function shoppingItemTotal(item) {
  return shoppingUnitWithTax(item.price) * shoppingItemQuantity(item);
}
