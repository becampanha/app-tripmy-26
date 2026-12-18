import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, Reorder, motion, useDragControls } from 'motion/react';
import { CameraMinimalisticIcon } from '@solar-icons/react/linear/camera-minimalistic';
import { HamburgerMenuIcon } from '@solar-icons/react/linear/hamburger-menu';
import { SortVerticalIcon } from '@solar-icons/react/bold/sort-vertical';
import { AltArrowRightIcon } from '@solar-icons/react/linear/alt-arrow-right';
import { AddIcon } from '@solar-icons/react/linear/add';
import { CloseIcon } from '@solar-icons/react/linear/close';
import { AddCircleIcon as AddBoldIcon } from '@solar-icons/react/bold/add-circle';
import { CartLargeMinimalisticIcon } from '@solar-icons/react/bold/cart-large-minimalistic';
import { CheckSquareIcon as CheckSquareBoldIcon } from '@solar-icons/react/bold/check-square';
import { Chart2Icon } from '@solar-icons/react/bold/chart-2';
import { PenIcon } from '@solar-icons/react/linear/pen';
import { BagIcon as BagBoldIcon } from '@solar-icons/react/bold/bag';
import { ChefHatIcon as ChefHatBoldIcon } from '@solar-icons/react/bold/chef-hat';
import { useHidesTabBar } from '../hooks/useEditingState.js';
import { useScrollY } from '../hooks/useScrollY.js';
import { useOnDataChanged } from '../hooks/dataChanged.js';
import { useElementHeight } from '../hooks/useElementHeight.js';
import { useExchangeRate } from '../hooks/useExchangeRate.js';
import { HamburgerMenuButton } from './HamburgerMenuButton.jsx';
import ShoppingItemModal from './ShoppingItemModal.jsx';
import ShoppingItemViewModal from './ShoppingItemViewModal.jsx';
import ReceiptReviewSheet from './ReceiptReviewSheet.jsx';
import ReceiptScannerModal from './ReceiptScannerModal.jsx';
import { getTravelerIdentity, setTravelerIdentity } from '../hooks/useTravelerIdentity.js';
import { getCachedShoppingItems, setCachedShoppingItems } from '../hooks/useShoppingScreenState.js';
import { showToast, showErrorToast } from '../hooks/useToast.js';
import { fetchShoppingItems, createShoppingItem, updateShoppingItem, deleteShoppingItem, toggleShoppingItemPurchased, fetchShoppingBalance, saveShoppingBalance, fetchShoppingTabs, setShoppingTab, saveShoppingTabOrder, scanReceipt, uploadPlacePhoto } from '../api/itineraryApi.js';
import { TRAVELERS } from '../data/travelers.js';
import { SHOPPING_CATEGORIES, DEFAULT_SHOPPING_TABS, resolveShoppingOrder, SHOPPING_CATEGORY_ICON, shoppingUnitWithTax, shoppingItemQuantity, shoppingItemTotal } from '../data/shoppingCategories.js';
import { FixedHeader, FieldLabel, HScrollTabs, Select, Skeleton, Confetti, IconButton, Toggle, inputStyle, color, radius, spacing, type } from '../design-system/index.js';
import { STAGGER_CONTAINER, STAGGER_ITEM } from '../design-system/motionPresets.js';
import { useStaggerKey } from '../hooks/useActiveScreen.js';
import { useTapHandler } from '../hooks/useTapHandler.js';

const SUMMARY_KEY = '__summary__';
const ADD_TAB_KEY = '__add__';


function formatUSD(value) {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatBRL(value) {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function travelerOption(t) {
  return { value: t.name, label: `${t.emoji} ${t.name}` };
}

// Conteúdo de introdução — pede "quem é você" antes de mostrar qualquer
// lista, na primeira vez que esta aba é aberta neste aparelho (ver
// useTravelerIdentity.js). Sem login: uma vez escolhido, fica salvo só
// neste aparelho; reinstalar o PWA esquece e pergunta de novo. Só o
// CONTEÚDO abaixo do FixedHeader (que a tela renderiza sempre, ver
// ShoppingScreen) — não a tela inteira, pra manter o mesmo cabeçalho
// (título + hambúrguer + scroll) das demais telas raiz.
function WhoAreYouContent({ onConfirm }) {
  const [selected, setSelected] = useState('');
  const [attemptedConfirm, setAttemptedConfirm] = useState(false);

  const handleClick = () => {
    if (selected) onConfirm(selected);
    else setAttemptedConfirm(true);
  };

  return (
    <div
      style={{
        minHeight: '60dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: spacing.gapMd,
        padding: spacing.screenGutter,
        textAlign: 'center',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          width: 56,
          height: 56,
          borderRadius: 18,
          background: color.surfaceMuted,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <CartLargeMinimalisticIcon size={26} color={color.dark} />
      </div>
      <div style={{ ...type.paragraph, color: color.muted, maxWidth: 280 }}>
        Organize o que você quer comprar na viagem, com link, preço e foto de cada produto — tudo salvo na sua lista pessoal.
      </div>

      <div style={{ marginTop: spacing.gapMd, width: '100%', maxWidth: 260, textAlign: 'left' }}>
        <FieldLabel error={attemptedConfirm && !selected}>Quem é você?</FieldLabel>
        <div style={{ marginTop: 5 }}>
          <Select
            value={selected}
            onChange={setSelected}
            options={TRAVELERS.map(travelerOption)}
            placeholder="Selecione seu nome"
            fullWidth
          />
        </div>
      </div>

      <div
        onClick={handleClick}
        style={{
          marginTop: spacing.gapMd,
          padding: '12px 28px',
          borderRadius: radius.button,
          background: selected ? color.dark : color.toggleOff,
          color: '#fff',
          fontSize: 14.5,
          fontWeight: 700,
          cursor: selected ? 'pointer' : 'default',
        }}
      >
        Criar minha lista
      </div>
    </div>
  );
}

// Ordenação da lista de uma categoria. "Cadastro" é a ordem que a API já
// devolve (mais novo primeiro); as demais reordenam sem mexer nos dados.
const SORT_OPTIONS = [
  { value: 'created', label: 'Ordem de cadastro' },
  { value: 'place', label: 'Por local de compra' },
  { value: 'priceAsc', label: 'Preço: menor para maior' },
  { value: 'priceDesc', label: 'Preço: maior para menor' },
];
const SORT_KEY = 'shopping-sort';

function sortShoppingItems(list, sortBy) {
  if (sortBy === 'place') {
    // Itens sem local vão para o fim; dentro de cada local, ordem de cadastro.
    return list
      .map((item, idx) => ({ item, idx }))
      .sort((a, b) => {
        const an = a.item.placeName, bn = b.item.placeName;
        if (an && bn) return an.localeCompare(bn, 'pt-BR') || a.idx - b.idx;
        if (an) return -1;
        if (bn) return 1;
        return a.idx - b.idx;
      })
      .map((e) => e.item);
  }
  if (sortBy === 'priceAsc' || sortBy === 'priceDesc') {
    const dir = sortBy === 'priceAsc' ? 1 : -1;
    // Item sem preço vai sempre para o fim, em qualquer sentido.
    return list
      .map((item, idx) => ({ item, idx }))
      .sort((a, b) => {
        const ap = a.item.price != null, bp = b.item.price != null;
        if (ap && bp) return (shoppingItemTotal(a.item) - shoppingItemTotal(b.item)) * dir || a.idx - b.idx;
        if (ap) return -1;
        if (bp) return 1;
        return a.idx - b.idx;
      })
      .map((e) => e.item);
  }
  return list;
}

function ShoppingItemCard({ item, onClick, onTogglePurchased }) {
  // Foto enviada manualmente sempre tem prioridade sobre a imagem extraída
  // do link — e a do link só entra em jogo se o toggle "usar imagem do
  // link" estiver ligado (ver ShoppingItemModal.jsx).
  const displayPhoto = item.photo || (item.useLinkImage && item.linkImage) || null;
  const CategoryIcon = SHOPPING_CATEGORY_ICON[item.category];
  // Confete só ao MARCAR como comprado (não ao desmarcar) — nasce a partir
  // do ponto exato do clique (coordenadas do evento), não da tela inteira.
  const [confettiOrigin, setConfettiOrigin] = useState(null);
  const tapHandlers = useTapHandler(onClick);

  return (
    <div
      {...tapHandlers}
      role="button"
      tabIndex={0}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: spacing.cardPadding,
        background: color.bg,
        border: `1px solid ${color.border}`,
        borderRadius: 16,
        cursor: 'pointer',
      }}
    >
      <div
        style={{
          flex: 'none',
          width: 48,
          height: 48,
          borderRadius: 12,
          overflow: 'hidden',
          background: color.imagePlaceholder,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: item.purchased ? 0.6 : 1,
        }}
      >
        {displayPhoto ? (
          <img src={displayPhoto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          CategoryIcon && <CategoryIcon size={20} color={color.faintIcon} />
        )}
      </div>

      <div style={{ flex: 1, minWidth: 0, opacity: item.purchased ? 0.6 : 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <div style={{ flex: 'none', padding: '1px 6px', borderRadius: radius.pill, background: color.surfaceMuted, color: color.dark, fontSize: 11.5, fontWeight: 800 }}>
            {shoppingItemQuantity(item)}x
          </div>
          <div style={{ color: color.dark, fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textDecoration: item.purchased ? 'line-through' : 'none' }}>
            {item.name}
          </div>
        </div>
        {item.brand && (
          <div style={{ color: color.muted, fontSize: 12, fontWeight: 600, marginTop: 1 }}>{item.brand}</div>
        )}
        {item.placeId && item.placeName && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              marginTop: 8,
              padding: '4px 8px 4px 10px',
              borderRadius: radius.badge,
              background: color.surfaceMuted,
              color: color.dark,
              fontSize: 11.5,
              fontWeight: 700,
              maxWidth: '100%',
            }}
          >
            {item.placeTag && <span style={{ flex: 'none' }}>{item.placeTag.split(' ')[0]}</span>}
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.placeName}</span>
            <AltArrowRightIcon size={13} color={color.dark} style={{ flex: 'none' }} />
          </div>
        )}
      </div>

      <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 10 }}>
        {item.price != null && (
          <div style={{ textAlign: 'right', opacity: item.purchased ? 0.6 : 1 }}>
            <div style={{ color: color.dark, fontSize: 14, fontWeight: 800 }}>
              US$ {formatUSD(shoppingItemTotal(item))}
            </div>
            {shoppingItemQuantity(item) > 1 && (
              <div style={{ color: color.muted, fontSize: 11, fontWeight: 600, marginTop: 1 }}>
                US$ {formatUSD(shoppingUnitWithTax(item.price))} cada
              </div>
            )}
          </div>
        )}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => {
            e.stopPropagation();
            if (!item.purchased) {
              const r = e.currentTarget.getBoundingClientRect();
              setConfettiOrigin({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
            }
            onTogglePurchased();
          }}
          onClick={(e) => e.stopPropagation()}
          style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}
        >
          {item.purchased ? (
            <CheckSquareBoldIcon size={22} color={color.success} />
          ) : (
            <div style={{ width: 22, height: 22, borderRadius: 7, border: `1.5px solid ${color.border}`, boxSizing: 'border-box' }} />
          )}
        </div>
      </div>

      {confettiOrigin && (
        <Confetti
          x={confettiOrigin.x}
          y={confettiOrigin.y}
          onComplete={() => setConfettiOrigin(null)}
        />
      )}
    </div>
  );
}

// Linha de categoria no Resumo: ícone solto ao lado do título e, à direita,
// só o valor já comprado. Clicável: leva pra aba daquela categoria.
const SUMMARY_COL_WIDTH = 90;

function SummaryCategoryRow({ category, addedValue, value, isLast, onClick }) {
  const Icon = SHOPPING_CATEGORY_ICON[category];
  const tapHandlers = useTapHandler(onClick);
  return (
    <div
      {...tapHandlers}
      role="button"
      tabIndex={0}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: '13px 0',
        borderBottom: isLast ? 'none' : `1px solid ${color.border}`,
        cursor: 'pointer',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {Icon && <Icon size={18} color={color.dark} />}
        <div style={{ color: color.dark, fontSize: 14.5, fontWeight: 700 }}>{category}</div>
      </div>
      <div style={{ flex: 'none', display: 'flex', gap: 8 }}>
        <div style={{ width: SUMMARY_COL_WIDTH, textAlign: 'right', whiteSpace: 'nowrap', color: color.faint, fontSize: 14.5, fontWeight: 800 }}>US$ {formatUSD(addedValue)}</div>
        <div style={{ width: SUMMARY_COL_WIDTH, textAlign: 'right', whiteSpace: 'nowrap', color: color.dark, fontSize: 14.5, fontWeight: 800 }}>US$ {formatUSD(value)}</div>
      </div>
    </div>
  );
}

// Card-botão de destaque no topo de TODAS as telas de Compras (Resumo e
// categorias): tirar foto de uma nota fiscal abre a câmera direto e o app
// cadastra os itens (ver handleScanReceipt / ReceiptReviewSheet).
function ScanReceiptCard({ onOpen, compact = false }) {
  const tapHandlers = useTapHandler(onOpen);
  return (
    <>
      {/* Mesmo botão do "Novo item" (ShoppingItemModal.jsx). */}
      <div
        {...tapHandlers}
        role="button"
        tabIndex={0}
        style={{
          padding: compact ? '12px 22px' : '12px 14px',
          borderRadius: radius.button,
          background: color.surfaceMuted,
          display: compact ? 'inline-flex' : 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          color: color.dark,
          fontSize: 13.5,
          fontWeight: 800,
          cursor: 'pointer',
        }}
      >
        <CameraMinimalisticIcon size={18} color={color.dark} />
        Escanear nota fiscal
      </div>
    </>
  );
}

// Bottom-sheet de gestão das abas (botão "+" da fileira): lista TODAS as
// categorias, cada uma com um toggle pra ligar/desligar a aba. Categoria que
// já tem itens mostra a soma e fica travada (ligada) — não faz sentido
// remover uma aba com itens dentro.
// Uma linha da gestão de abas, arrastável só pela alça (o resto da linha
// continua rolando a folha normalmente no celular).
function CategoryRow({ category, items, enabled, isLast, onToggle }) {
  const dragControls = useDragControls();
  const Icon = SHOPPING_CATEGORY_ICON[category];
  const inCategory = items.filter((i) => i.category === category);
  const hasItems = inCategory.length > 0;
  const sum = inCategory.reduce((total, i) => total + shoppingItemTotal(i), 0);
  return (
    <Reorder.Item
      value={category}
      dragListener={false}
      dragControls={dragControls}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '13px 0',
        borderBottom: isLast ? 'none' : `1px solid ${color.border}`,
        background: '#fff',
        listStyle: 'none',
        position: 'relative',
      }}
    >
      <div
        onPointerDown={(e) => dragControls.start(e)}
        style={{ flex: 'none', touchAction: 'none', cursor: 'grab', padding: '4px 4px 4px 0', display: 'flex' }}
      >
        <HamburgerMenuIcon size={18} color={color.faintIcon} />
      </div>
      {Icon && <Icon size={18} color={color.dark} />}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ color: color.dark, fontSize: 14.5, fontWeight: 700 }}>{category}</div>
        {hasItems && (
          <div style={{ color: color.muted, fontSize: 12, fontWeight: 600, marginTop: 1 }}>
            {inCategory.length} {inCategory.length === 1 ? 'item' : 'itens'} · US$ {formatUSD(sum)}
          </div>
        )}
        {hasItems && (
          <div style={{ color: color.faint, fontSize: 11, fontWeight: 600, marginTop: 2 }}>
            Não pode desativar: já existem itens
          </div>
        )}
      </div>
      <Toggle
        checked={hasItems || enabled}
        disabled={hasItems}
        activeColor={color.dark}
        onChange={(next) => onToggle(category, next)}
      />
    </Reorder.Item>
  );
}

function CategoryPickerSheet({ items, enabledTabs, order, onReorder, onToggle, onClose }) {
  useHidesTabBar(true);
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 35, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={onClose}
        style={{ position: 'absolute', inset: 0, background: 'rgba(28,26,23,0.5)' }}
      />
      <motion.div
        initial={{ y: 24 }}
        animate={{ y: 0 }}
        exit={{ y: 24 }}
        transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 480,
          maxHeight: '88dvh',
          overflowY: 'auto',
          background: '#fff',
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          padding: '20px 22px calc(22px + env(safe-area-inset-bottom))',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ color: color.dark, fontSize: 16, fontWeight: 800 }}>Abas de categorias</div>
          <IconButton icon={CloseIcon} onClick={onClose} />
        </div>
        <div style={{ color: color.muted, fontSize: 12.5, fontWeight: 600, margin: '4px 0 6px' }}>Ative as categorias que quer ver como aba e arraste para ordenar</div>
        <Reorder.Group axis="y" values={order} onReorder={onReorder} style={{ margin: 0, padding: 0 }}>
          {order.map((c, idx) => (
            <CategoryRow
              key={c}
              category={c}
              items={items}
              enabled={enabledTabs.includes(c)}
              isLast={idx === order.length - 1}
              onToggle={onToggle}
            />
          ))}
        </Reorder.Group>
      </motion.div>
    </div>
  );
}

const FOOD_CATEGORY = 'Alimentação';

// Máscara de dólar: o campo trabalha em centavos (só dígitos digitados) e
// exibe "US$ 1.250,00"; o valor guardado é o número puro ("1250").
function BalanceField({ label, icon: Icon, balance, onChange }) {
  const hasBalance = balance !== '' && !Number.isNaN(Number(balance));
  const inputRef = useRef(null);
  const handle = (typed) => {
    const digits = typed.replace(/\D/g, '');
    onChange(digits === '' || Number(digits) === 0 ? '' : String(Number(digits) / 100));
  };
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: color.muted, fontSize: 12, fontWeight: 700, marginBottom: 5, whiteSpace: 'nowrap' }}>
        <Icon size={14} color={color.muted} />
        {label}
      </div>
      <div style={{ position: 'relative' }}>
        <input
          ref={inputRef}
          value={hasBalance ? `US$ ${Number(balance).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''}
          onChange={(e) => handle(e.target.value)}
          inputMode="numeric"
          placeholder="US$ 0,00"
          style={{ ...inputStyle, width: '100%', height: 38, boxSizing: 'border-box', padding: '0 32px 0 12px', borderRadius: radius.input, fontSize: 14.5, fontWeight: 700 }}
        />
        <div
          onClick={() => inputRef.current?.focus()}
          style={{ position: 'absolute', right: 10, top: 0, height: '100%', display: 'flex', alignItems: 'center', pointerEvents: 'none' }}
        >
          <PenIcon size={15} color={color.muted} />
        </div>
      </div>
    </div>
  );
}

// Card escuro de total (compras ou alimentação), com a sobra do saldo.
function TotalCard({ title, icon: Icon, total, count, balance, showBRL, exchangeRate }) {
  const hasBalance = balance !== '' && !Number.isNaN(Number(balance));
  const remaining = Number(balance) - total;
  return (
    <div style={{ flex: 1, minWidth: 0, padding: 14, background: color.dark, borderRadius: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'rgba(255,255,255,0.75)', fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
        <Icon size={16} color="rgba(255,255,255,0.85)" />
        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title} ({count})</span>
      </div>
      <div style={{ color: '#fff', fontSize: 19, fontWeight: 800, whiteSpace: 'nowrap' }}>
        {showBRL ? `R$ ${formatBRL(total * exchangeRate)}` : `US$ ${formatUSD(total)}`}
      </div>
      {hasBalance && (
        <div style={{ marginTop: 6, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', color: remaining >= 0 ? color.success : color.dangerLight }}>
          Sobra: {remaining < 0 ? '-' : ''}US$ {formatUSD(Math.abs(remaining))}
        </div>
      )}
    </div>
  );
}

// Aba "Resumo": um card com os dois saldos (compras e alimentação), a lista
// por categoria (Adicionados/Comprados) e dois totais escuros lado a lado. Os
// saldos ficam no banco por viajante (shopping_balances.balance = compras,
// .food_balance = alimentação); o localStorage é cache e origem da migração.
function ShoppingSummary({ items, identity, categories, onSelectCategory }) {
  const exchangeRate = useExchangeRate();
  const [currency, setCurrency] = useState('USD');
  const KEYS = { shopping: `shopping-balance:${identity}`, food: `shopping-balance-food:${identity}` };
  const readLocal = () => ({ shopping: localStorage.getItem(KEYS.shopping) ?? '', food: localStorage.getItem(KEYS.food) ?? '' });
  const [balances, setBalances] = useState(readLocal);
  const saveTimers = useRef({});

  useEffect(() => {
    setBalances(readLocal());
    let cancelled = false;
    fetchShoppingBalance(identity)
      .then(({ balance, foodBalance }) => {
        if (cancelled) return;
        const remote = { shopping: balance, food: foodBalance };
        const next = {};
        for (const kind of ['shopping', 'food']) {
          if (remote[kind] != null) {
            next[kind] = String(remote[kind]);
            localStorage.setItem(KEYS[kind], next[kind]);
          } else {
            const local = localStorage.getItem(KEYS[kind]);
            next[kind] = local ?? '';
            if (local) saveShoppingBalance(identity, Number(local), kind).catch(() => {});
          }
        }
        setBalances(next);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [identity]);

  const handleBalance = (kind, value) => {
    setBalances((cur) => ({ ...cur, [kind]: value }));
    localStorage.setItem(KEYS[kind], value);
    clearTimeout(saveTimers.current[kind]);
    saveTimers.current[kind] = setTimeout(() => {
      saveShoppingBalance(identity, value === '' ? null : Number(value), kind).catch(() => {});
    }, 500);
  };

  const sumOf = (list) => list.reduce((sum, i) => sum + shoppingItemTotal(i), 0);
  const purchased = items.filter((i) => i.purchased);
  const foodPurchased = purchased.filter((i) => i.category === FOOD_CATEGORY);
  const shopPurchased = purchased.filter((i) => i.category !== FOOD_CATEGORY);
  const showBRL = currency === 'BRL' && exchangeRate != null;

  return (
    <div>
      <div style={{ padding: spacing.cardPadding, background: color.bg, border: `1px solid ${color.border}`, borderRadius: 16 }}>
        <div style={{ color: color.dark, fontSize: 16, fontWeight: 800 }}>Resumo</div>

        <div style={{ marginTop: 12, padding: 12, border: `1px solid ${color.border}`, borderRadius: 12 }}>
          <div style={{ color: color.dark, fontSize: 13.5, fontWeight: 800, marginBottom: 10 }}>Meu saldo para a viagem</div>
          <div style={{ display: 'flex', gap: 8 }}>
          <BalanceField label="Saldo de compras" icon={BagBoldIcon} balance={balances.shopping} onChange={(v) => handleBalance('shopping', v)} />
          <BalanceField label="Saldo de alimentação" icon={ChefHatBoldIcon} balance={balances.food} onChange={(v) => handleBalance('food', v)} />
          </div>
        </div>

        <div style={{ height: 14 }} />

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, marginBottom: 2 }}>
          <div style={{ width: SUMMARY_COL_WIDTH, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, color: color.muted, fontSize: 11.5, fontWeight: 700 }}>
            Adicionados
            <div style={{ width: 14, height: 14, borderRadius: 4.5, border: `1.5px solid ${color.border}`, boxSizing: 'border-box' }} />
          </div>
          <div style={{ width: SUMMARY_COL_WIDTH, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, color: color.muted, fontSize: 11.5, fontWeight: 700 }}>
            Comprados
            <CheckSquareBoldIcon size={14} color={color.success} />
          </div>
        </div>

        <div>
          {categories.map((c, idx) => (
            <SummaryCategoryRow
              key={c}
              category={c}
              addedValue={sumOf(items.filter((i) => i.category === c))}
              value={sumOf(purchased.filter((i) => i.category === c))}
              isLast={idx === categories.length - 1}
              onClick={() => onSelectCategory(c)}
            />
          ))}
        </div>

        <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
          <TotalCard title="Total compras" icon={BagBoldIcon} total={sumOf(shopPurchased)} count={shopPurchased.length} balance={balances.shopping} showBRL={showBRL} exchangeRate={exchangeRate} />
          <TotalCard title="Total alimentação" icon={ChefHatBoldIcon} total={sumOf(foodPurchased)} count={foodPurchased.length} balance={balances.food} showBRL={showBRL} exchangeRate={exchangeRate} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 8, padding: '10px 12px', border: `1px solid ${color.border}`, borderRadius: 12 }}>
          <div style={{ color: color.muted, fontSize: 12.5, fontWeight: 600 }}>Inverter valor total para reais ou dólar</div>
          <div style={{ flex: 'none', display: 'flex', padding: 2, borderRadius: 999, background: color.surfaceMuted, border: `1px solid ${color.border}`, boxSizing: 'border-box' }}>
            {[['USD', 'US$'], ['BRL', 'R$']].map(([key, label]) => (
              <div
                key={key}
                role="button"
                onClick={() => setCurrency(key)}
                style={{
                  padding: '5px 12px',
                  borderRadius: 999,
                  fontSize: 12.5,
                  fontWeight: 800,
                  cursor: 'pointer',
                  background: currency === key ? color.dark : 'transparent',
                  color: currency === key ? '#fff' : color.muted,
                }}
              >
                {label}
              </div>
            ))}
          </div>
        </div>
      </div>

    </div>
  );
}

export default function ShoppingScreen() {
  const { scrollY, anchorRef } = useScrollY();
  const { ref: headerRef, height: headerHeight } = useElementHeight();
  const staggerKey = useStaggerKey();

  // Select do header troca a identidade de verdade (quem você é neste
  // aparelho) — mesmo mecanismo usado no select da tela Mais (ver
  // MoreScreen.jsx) e no onboarding (WhoAreYouStep.jsx): não é uma
  // visualização temporária separada, é a mesma fonte de verdade em
  // localStorage (useTravelerIdentity.js). Trocar aqui também muda o que
  // aparece em Mais, e vice-versa.
  const [identity, setIdentity] = useState(() => getTravelerIdentity());
  const [category, setCategory] = useState(SUMMARY_KEY);
  // Mostra a última lista conhecida (localStorage) instantaneamente, mesmo
  // sem internet, enquanto o fetch atualiza em segundo plano — mesmo padrão
  // de Lugares/Atrações/Roteiro (ver useShoppingScreenState.js).
  const [items, setItems] = useState(() => getCachedShoppingItems(getTravelerIdentity()));
  const [editingItem, setEditingItem] = useState(null); // item sendo editado, ou 'new' pra criar
  const [viewingItem, setViewingItem] = useState(null); // item aberto em modo visualização (antes de editar, ver ShoppingItemViewModal)
  const [saving, setSaving] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false); // scanner de nota fiscal (câmera)
  const [receipt, setReceipt] = useState(null); // resultado da leitura, em revisão
  // Abas de categoria ativas do viajante (cache local + banco). Enquanto ele
  // nunca mexeu nelas, valem as padrão (Vestuário e Outros).
  const readTabsCache = (who) => {
    try { return JSON.parse(localStorage.getItem(`shopping-tabs:${who}`)) || DEFAULT_SHOPPING_TABS; } catch { return DEFAULT_SHOPPING_TABS; }
  };
  const [enabledTabs, setEnabledTabs] = useState(() => readTabsCache(getTravelerIdentity()));
  const readOrderCache = (who) => {
    try { return resolveShoppingOrder(JSON.parse(localStorage.getItem(`shopping-order:${who}`))); } catch { return resolveShoppingOrder(null); }
  };
  const [tabOrder, setTabOrder] = useState(() => readOrderCache(getTravelerIdentity()));
  const orderSaveTimer = useRef(null);
  const [pickingCategory, setPickingCategory] = useState(false);

  useEffect(() => {
    if (!identity) return;
    setEnabledTabs(readTabsCache(identity));
    setTabOrder(readOrderCache(identity));
    let cancelled = false;
    fetchShoppingTabs(identity)
      .then(({ configured, tabs, order }) => {
        if (cancelled) return;
        const effective = configured ? tabs : DEFAULT_SHOPPING_TABS;
        setEnabledTabs(effective);
        localStorage.setItem(`shopping-tabs:${identity}`, JSON.stringify(effective));
        const resolved = resolveShoppingOrder(order);
        setTabOrder(resolved);
        localStorage.setItem(`shopping-order:${identity}`, JSON.stringify(resolved));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [identity]);

  // Arrastar na gestão de abas: atualiza na hora e salva 600ms depois do
  // último movimento (arrastar dispara vários onReorder seguidos).
  const handleReorderTabs = (next) => {
    setTabOrder(next);
    localStorage.setItem(`shopping-order:${identity}`, JSON.stringify(next));
    clearTimeout(orderSaveTimer.current);
    orderSaveTimer.current = setTimeout(() => {
      saveShoppingTabOrder(identity, next).catch((err) => showErrorToast(err, 'Não foi possível salvar a ordem.'));
    }, 600);
  };

  const handleToggleTab = (cat, enabled) => {
    const previous = enabledTabs;
    const next = enabled ? [...previous, cat] : previous.filter((c) => c !== cat);
    setEnabledTabs(next);
    localStorage.setItem(`shopping-tabs:${identity}`, JSON.stringify(next));
    if (!enabled && category === cat) setCategory(SUMMARY_KEY);
    setShoppingTab(identity, cat, enabled).catch((err) => {
      setEnabledTabs(previous);
      localStorage.setItem(`shopping-tabs:${identity}`, JSON.stringify(previous));
      showErrorToast(err, 'Não foi possível salvar a aba.');
    });
  };

  // O assistente de IA mexeu na lista de compras: recarrega em segundo plano
  // (sem trocar a aba aberta nem voltar pro Resumo).
  useOnDataChanged('shopping', () => {
    if (!identity) return;
    fetchShoppingItems(identity)
      .then((data) => {
        setItems(data);
        setCachedShoppingItems(identity, data);
      })
      .catch(() => {});
  });

  useEffect(() => {
    if (!identity) return;
    const cached = getCachedShoppingItems(identity);
    setItems(cached);
    if (cached) setCategory(fallbackCategory(cached));
    fetchShoppingItems(identity)
      .then((data) => {
        setItems(data);
        setCachedShoppingItems(identity, data);
        // Troca de lista (viajante diferente) sempre abre no Resumo, se
        // houver qualquer item — mais simples do que tentar preservar a
        // aba selecionada entre listas que não têm as mesmas categorias.
        setCategory(fallbackCategory(data));
      })
      .catch((err) => showErrorToast(err, 'Não foi possível carregar a lista.'));
  }, [identity]);

  // Mantém o cache em sincronia com qualquer mutação local (criar, editar,
  // remover, marcar como comprado), não só o fetch inicial — assim a lista
  // reaberta offline já reflete a última alteração feita.
  useEffect(() => {
    if (identity && items) setCachedShoppingItems(identity, items);
  }, [identity, items]);

  const handleChangeIdentity = (name) => {
    setTravelerIdentity(name);
    setIdentity(name);
  };

  const isSummary = category === SUMMARY_KEY;
  const itemsInCategory = useMemo(
    () => (isSummary ? [] : (items || []).filter((i) => i.category === category)),
    [items, category, isSummary]
  );
  const [sortBy, setSortBy] = useState(() => {
    const saved = localStorage.getItem(SORT_KEY);
    return SORT_OPTIONS.some((o) => o.value === saved) ? saved : 'created';
  });
  const handleSortChange = (value) => {
    setSortBy(value);
    localStorage.setItem(SORT_KEY, value);
  };
  const sortedItems = useMemo(() => sortShoppingItems(itemsInCategory, sortBy), [itemsInCategory, sortBy]);
  const totalInCategory = useMemo(
    () => itemsInCategory.reduce((sum, i) => sum + shoppingItemTotal(i), 0),
    [itemsInCategory]
  );

  // Só mostra como aba a categoria que tiver pelo menos 1 item — nada de
  // listar as 7 categorias fixas sempre, a maioria vazia pra maioria das
  // listas (cada viajante só usa algumas). "Resumo" é uma aba especial,
  // sempre em primeiro lugar e só com ícone (sem label/contador) — existe
  // sempre, mesmo com a lista vazia.
  // Também entram as categorias adicionadas manualmente pelo "+" (guardadas
  // no banco por viajante, mesmo sem item), sempre na ordem fixa da lista.
  const visibleCategories = tabOrder.filter(
    (c) => enabledTabs.includes(c) || (items || []).some((i) => i.category === c)
  );
  const categoriesWithItems = visibleCategories;
  const tabItems = [
    { key: SUMMARY_KEY, label: '', icon: Chart2Icon },
    ...categoriesWithItems.map((c) => ({
      key: c,
      label: c,
      icon: SHOPPING_CATEGORY_ICON[c],
      count: (items || []).filter((i) => i.category === c).length || undefined,
    })),
    { key: ADD_TAB_KEY, label: '', icon: AddBoldIcon },
  ];

  // Primeira categoria "de verdade" com item — usada como fallback sempre
  // que a aba atual deixa de existir (ver os 3 pontos que chamam isso:
  // fetch inicial, salvar e remover item). Prioriza Resumo quando há
  // qualquer item, senão cai pra primeira categoria com conteúdo.
  function fallbackCategory() {
    return SUMMARY_KEY;
  }

  // Confirma a revisão: cria cada item já como comprado.
  const handleConfirmReceipt = async (chosen) => {
    setSaving(true);
    try {
      const created = [];
      for (const r of chosen) {
        created.push(await createShoppingItem({
          traveler: identity,
          category: r.category,
          name: r.name,
          price: r.unitPrice,
          quantity: r.quantity,
          notes: receipt.store ? `Nota fiscal · ${receipt.store}` : 'Nota fiscal',
          purchased: true,
        }));
      }
      setItems((current) => [...created.reverse(), ...(current || [])]);
      setReceipt(null);
      setCategory(SUMMARY_KEY);
      showToast(`${created.length} ${created.length === 1 ? 'item adicionado' : 'itens adicionados'}`);
    } catch (err) {
      showErrorToast(err, 'Não foi possível adicionar os itens.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveItem = async (fields) => {
    setSaving(true);
    try {
      let photo = editingItem?.photo || null;
      if (fields.photoFile) {
        const uploaded = await uploadPlacePhoto(fields.photoFile);
        photo = uploaded.url;
      }

      if (editingItem && editingItem !== 'new') {
        await updateShoppingItem(editingItem.id, { ...fields, photo, photoFile: undefined });
        setItems((current) => {
          const next = current.map((i) => (i.id === editingItem.id ? { ...i, ...fields, photo } : i));
          // Editar pode ter mudado a categoria do item pra outra, esvaziando
          // a aba que estava aberta — mesmo fallback do handleDeleteItem.
          const stillHasCurrentCategory = next.some((i) => i.category === category);
          if (!stillHasCurrentCategory) {
            const withItems = SHOPPING_CATEGORIES.filter((c) => next.some((i) => i.category === c));
            setCategory(withItems[0] || SUMMARY_KEY);
          }
          return next;
        });
        showToast('Item atualizado');
      } else {
        const created = await createShoppingItem({ ...fields, photo, photoFile: undefined, traveler: identity });
        setItems((current) => [{ ...created, placeName: fields.placeName, placeTag: fields.placeTag }, ...(current || [])]);
        showToast('Item adicionado');
      }
      setEditingItem(null);
    } catch (err) {
      showErrorToast(err, 'Não foi possível salvar o item.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = async () => {
    if (!editingItem || editingItem === 'new') return;
    try {
      await deleteShoppingItem(editingItem.id);
      setItems((current) => {
        const next = current.filter((i) => i.id !== editingItem.id);
        // Se esse era o último item da categoria aberta, a aba dela some —
        // cai pra primeira categoria que ainda tiver algo (ou volta ao
        // padrão se a lista ficou totalmente vazia).
        const stillHasCurrentCategory = next.some((i) => i.category === category);
        if (!stillHasCurrentCategory) {
          const withItems = SHOPPING_CATEGORIES.filter((c) => next.some((i) => i.category === c));
          setCategory(withItems[0] || SUMMARY_KEY);
        }
        return next;
      });
      setEditingItem(null);
      showToast('Item removido');
    } catch (err) {
      showErrorToast(err, 'Não foi possível remover o item.');
    }
  };

  // Atualização otimista — risca/desmarca na hora, sem esperar a resposta
  // do servidor; reverte sozinho se a chamada falhar. É um toggle rápido
  // (ver o check no card), não justifica o delay de esperar a rede.
  const handleTogglePurchased = async (item) => {
    const nextPurchased = !item.purchased;
    setItems((current) => current.map((i) => (i.id === item.id ? { ...i, purchased: nextPurchased } : i)));
    setViewingItem((current) => (current && current.id === item.id ? { ...current, purchased: nextPurchased } : current));
    try {
      await toggleShoppingItemPurchased(item.id, nextPurchased);
    } catch (err) {
      setItems((current) => current.map((i) => (i.id === item.id ? { ...i, purchased: item.purchased } : i)));
      setViewingItem((current) => (current && current.id === item.id ? { ...current, purchased: item.purchased } : current));
      showErrorToast(err, 'Não foi possível atualizar o item.');
    }
  };

  return (
    <div ref={anchorRef} style={{ position: 'relative', width: '100%', minHeight: '100dvh', background: color.bg, boxSizing: 'border-box' }}>
      <FixedHeader
        headerRef={headerRef}
        scrollY={scrollY}
        title="Compras"
        left={<HamburgerMenuButton />}
        right={
          identity && (
            <>
              <Select
                value={identity}
                onChange={handleChangeIdentity}
                options={TRAVELERS.map(travelerOption)}
                align="right"
                buttonStyle={{ padding: '7px 10px', fontSize: 12.5 }}
              />
              <div
                onClick={() => setScannerOpen(true)}
                aria-label="Escanear nota fiscal"
                style={{ height: 38, width: 38, flex: 'none', borderRadius: 13, background: color.surfaceMuted, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              >
                <CameraMinimalisticIcon size={18} color={color.dark} />
              </div>
              <div
                onClick={() => setEditingItem('new')}
                style={{ height: 38, width: 38, flex: 'none', borderRadius: 13, background: color.surfaceMuted, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              >
                <AddIcon size={18} color={color.dark} />
              </div>
            </>
          )
        }
        tabs={identity && <HScrollTabs items={tabItems} activeKey={category} onSelect={(key) => (key === ADD_TAB_KEY ? setPickingCategory(true) : setCategory(key))} instanceId="shopping" style={{ marginTop: 0, padding: `0 ${spacing.screenGutter}px` }} />}
      />

      {!identity ? (
        <div style={{ marginTop: headerHeight }}>
          <WhoAreYouContent onConfirm={handleChangeIdentity} />
        </div>
      ) : (
        <motion.div
          // key muda ao trocar de categoria (aba) ou ao sair do estado "sem
          // dado ainda" pela primeira vez — ver mesmo padrão em
          // ScheduleScreen.jsx.
          key={`${staggerKey}-${items === null ? 'skeleton' : `category-${category}`}`}
          variants={STAGGER_CONTAINER}
          initial="hidden"
          animate="show"
          style={{ marginTop: headerHeight + spacing.controlGap, boxSizing: 'border-box', padding: `2px ${spacing.screenGutter}px 120px` }}
        >
          {items === null && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} height={72} radius={16} />
              ))}
            </div>
          )}

          {items !== null && isSummary && (
            <motion.div variants={STAGGER_ITEM}>
              <ShoppingSummary items={items} identity={identity} categories={visibleCategories} onSelectCategory={setCategory} />
            </motion.div>
          )}

          {items !== null && !isSummary && itemsInCategory.length > 0 && (
            <motion.div variants={STAGGER_ITEM}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.controlGap }}>
                <div style={{ color: color.muted, fontSize: 12.5, fontWeight: 700 }}>{itemsInCategory.length} item(ns)</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ color: color.dark, fontSize: 14, fontWeight: 800 }}>Total: US$ {formatUSD(totalInCategory)}</div>
                  <Select
                    value={sortBy}
                    onChange={handleSortChange}
                    options={SORT_OPTIONS}
                    icon={SortVerticalIcon}
                    allowClear={false}
                    align="right"
                    buttonStyle={{ padding: '5px 7px', border: 'none', background: color.surfaceMuted }}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {sortedItems.map((item) => (
                  <ShoppingItemCard
                    key={item.id}
                    item={item}
                    onClick={() => setViewingItem(item)}
                    onTogglePurchased={() => handleTogglePurchased(item)}
                  />
                ))}
              </div>
            </motion.div>
          )}

          {items !== null && !isSummary && itemsInCategory.length === 0 && (
            // Empty state centralizado na área livre entre as abas e a tab bar:
            // mensagem + "Adicionar item" e, abaixo, "Escanear nota fiscal" num
            // botão compacto (nas listas com itens ele é o 1º item, largura total).
            <div
              style={{
                minHeight: `calc(100dvh - ${headerHeight}px - 150px)`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                gap: 10,
              }}
            >
              <div style={{ color: color.faint, fontSize: 13.5, fontWeight: 600, marginBottom: 2 }}>Nenhum item na sua lista ainda.</div>
              <div
                onClick={() => setEditingItem('new')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '12px 22px',
                  borderRadius: radius.button,
                  background: color.dark,
                  color: '#fff',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <AddIcon size={15} color="#fff" />
                Adicionar item
              </div>
              <div style={{ color: color.faint, fontSize: 12.5, fontWeight: 700 }}>ou</div>
              <ScanReceiptCard onOpen={() => setScannerOpen(true)} compact />
            </div>
          )}
        </motion.div>
      )}

      <AnimatePresence>
        {viewingItem && (
          <ShoppingItemViewModal
            key="shopping-item-view-modal"
            item={viewingItem}
            onEdit={() => {
              setEditingItem(viewingItem);
              setViewingItem(null);
            }}
            onClose={() => setViewingItem(null)}
            onTogglePurchased={() => handleTogglePurchased(viewingItem)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {scannerOpen && (
          <ReceiptScannerModal
            key="receipt-scanner"
            onRead={scanReceipt}
            onDone={(r) => { setReceipt(r); setScannerOpen(false); }}
            onClose={() => setScannerOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {receipt && (
          <ReceiptReviewSheet
            key="receipt-review"
            receipt={receipt}
            saving={saving}
            onConfirm={handleConfirmReceipt}
            onClose={() => setReceipt(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {pickingCategory && (
          <CategoryPickerSheet
            key="shopping-category-picker"
            items={items || []}
            enabledTabs={enabledTabs}
            order={tabOrder}
            onReorder={handleReorderTabs}
            onToggle={handleToggleTab}
            onClose={() => setPickingCategory(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {editingItem && (
          <ShoppingItemModal
            key="shopping-item-modal"
            initialValues={editingItem !== 'new' ? editingItem : null}
            initialCategory={isSummary ? visibleCategories[0] || SHOPPING_CATEGORIES[0] : category}
            categoryOptions={visibleCategories}
            onManageCategories={() => setPickingCategory(true)}
            onSubmit={handleSaveItem}
            onDelete={editingItem !== 'new' ? handleDeleteItem : undefined}
            onClose={() => !saving && setEditingItem(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
