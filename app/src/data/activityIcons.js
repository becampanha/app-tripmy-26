import { FerrisWheelIcon } from '@solar-icons/react/bold/ferris-wheel';
import { BusIcon } from '@solar-icons/react/bold/bus';
import { CupHotIcon } from '@solar-icons/react/bold/cup-hot';
import { ChefHatIcon } from '@solar-icons/react/bold/chef-hat';
import { Plane2Icon } from '@solar-icons/react/bold/plane-2';
import { CarIcon } from '@solar-icons/react/bold/car';
import { BedIcon } from '@solar-icons/react/bold/bed';
import { BagIcon } from '@solar-icons/react/bold/bag';
import { ShopIcon } from '@solar-icons/react/bold/shop';
import { CartLargeMinimalisticIcon } from '@solar-icons/react/bold/cart-large-minimalistic';
import { GiftIcon } from '@solar-icons/react/bold/gift';
import { CameraIcon } from '@solar-icons/react/bold/camera';
import { ClapperboardIcon } from '@solar-icons/react/bold/clapperboard';
import { StarIcon } from '@solar-icons/react/bold/star';
import { HeartIcon } from '@solar-icons/react/bold/heart';
import { MapPointIcon } from '@solar-icons/react/bold/map-point';
import { Home2Icon } from '@solar-icons/react/bold/home-2';
import { BuildingsIcon } from '@solar-icons/react/bold/buildings';
import { MedicalKitIcon } from '@solar-icons/react/bold/medical-kit';
import { MoonSleepIcon } from '@solar-icons/react/bold/moon-sleep';
import { AlarmPlayIcon } from '@solar-icons/react/bold/alarm-play';
import { DangerCircleIcon } from '@solar-icons/react/bold/danger-circle';
import { ExitIcon } from '@solar-icons/react/bold/exit';
import { DonutIcon } from '@solar-icons/react/bold/donut';
import { BurgerIcon, FriesIcon, SodaIcon, PizzaIcon, IceCreamIcon } from './foodIcons.jsx';

// Ícones que podem ser vinculados ao título de um item do Roteiro
// (activities.icon guarda a `key`). A ordem é a da grade do seletor; os 3
// primeiros foram pedidos pelo usuário (Atrações, ônibus, café). Para
// adicionar um novo: importar o ícone bold do @solar-icons e incluir aqui.
export const ACTIVITY_ICONS = [
  { key: 'atracoes', label: 'Atrações', Icon: FerrisWheelIcon },
  { key: 'onibus', label: 'Ônibus', Icon: BusIcon },
  { key: 'cafe', label: 'Café', Icon: CupHotIcon },
  { key: 'refeicao', label: 'Refeição', Icon: ChefHatIcon },
  { key: 'hamburguer', label: 'Hambúrguer', Icon: BurgerIcon },
  { key: 'batata', label: 'Batata frita', Icon: FriesIcon },
  { key: 'refrigerante', label: 'Refrigerante', Icon: SodaIcon },
  { key: 'pizza', label: 'Pizza', Icon: PizzaIcon },
  { key: 'sorvete', label: 'Sorvete', Icon: IceCreamIcon },
  { key: 'donut', label: 'Donut', Icon: DonutIcon },
  { key: 'voo', label: 'Voo', Icon: Plane2Icon },
  { key: 'carro', label: 'Carro', Icon: CarIcon },
  { key: 'hotel', label: 'Hotel', Icon: BedIcon },
  { key: 'descanso', label: 'Descanso', Icon: MoonSleepIcon },
  { key: 'compras', label: 'Compras', Icon: BagIcon },
  { key: 'loja', label: 'Loja', Icon: ShopIcon },
  { key: 'mercado', label: 'Mercado', Icon: CartLargeMinimalisticIcon },
  { key: 'presente', label: 'Presente', Icon: GiftIcon },
  { key: 'foto', label: 'Foto', Icon: CameraIcon },
  { key: 'show', label: 'Show', Icon: ClapperboardIcon },
  { key: 'destaque', label: 'Destaque', Icon: StarIcon },
  { key: 'favorito', label: 'Favorito', Icon: HeartIcon },
  { key: 'local', label: 'Local', Icon: MapPointIcon },
  { key: 'casa', label: 'Casa', Icon: Home2Icon },
  { key: 'predio', label: 'Prédio', Icon: BuildingsIcon },
  { key: 'saude', label: 'Saúde', Icon: MedicalKitIcon },
  { key: 'alarme', label: 'Alarme', Icon: AlarmPlayIcon },
  { key: 'encerramento', label: 'Encerramento', Icon: ExitIcon },
  { key: 'alerta', label: 'Alerta', Icon: DangerCircleIcon },
];

const BY_KEY = new Map(ACTIVITY_ICONS.map((i) => [i.key, i]));

export function getActivityIcon(key) {
  return key ? BY_KEY.get(key) || null : null;
}
