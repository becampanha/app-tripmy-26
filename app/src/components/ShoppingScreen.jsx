import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AddIcon } from '@solar-icons/react/linear/add';
import { CloseIcon } from '@solar-icons/react/linear/close';
import { AddCircleIcon as AddBoldIcon } from '@solar-icons/react/bold/add-circle';
import { CartLargeMinimalisticIcon } from '@solar-icons/react/bold/cart-large-minimalistic';
import { LinkMinimalisticIcon } from '@solar-icons/react/linear/link-minimalistic';
import { CheckSquareIcon as CheckSquareBoldIcon } from '@solar-icons/react/bold/check-square';
import { Chart2Icon } from '@solar-icons/react/bold/chart-2';
import { useScrollY } from '../hooks/useScrollY.js';
import { useOnDataChanged } from '../hooks/dataChanged.js';
import { useElementHeight } from '../hooks/useElementHeight.js';
import { useExchangeRate } from '../hooks/useExchangeRate.js';
import { HamburgerMenuButton } from './HamburgerMenuButton.jsx';
import ShoppingItemModal from './ShoppingItemModal.jsx';
import ShoppingItemViewModal from './ShoppingItemViewModal.jsx';
import ReceiptReviewSheet from './ReceiptReviewSheet.jsx';
import { fileToResizedDataUrl } from '../utils/resizeImage.js';
import { getTravelerIdentity, setTravelerIdentity } from '../hooks/useTravelerIdentity.js';
import { getCachedShoppingItems, setCachedShoppingItems } from '../hooks/useShoppingScreenState.js';
import { showToast, showErrorToast } from '../hooks/useToast.js';
import { fetchShoppingItems, createShoppingItem, updateShoppingItem, deleteShoppingItem, toggleShoppingItemPurchased, fetchShoppingBalance, saveShoppingBalance, fetchShoppingTabs, setShoppingTab, scanReceipt, uploadPlacePhoto } from '../api/itineraryApi.js';
import { TRAVELERS } from '../data/travelers.js';
import { SHOPPING_CATEGORIES, DEFAULT_SHOPPING_TABS, SHOPPING_CATEGORY_ICON, shoppingUnitWithTax, shoppingItemQuantity, shoppingItemTotal } from '../data/shoppingCategories.js';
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
        {item.link && (
          <a
            href={item.link}
            target="_blank"
            rel="noreferrer"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginTop: 3, color: color.dark, fontSize: 11.5, fontWeight: 700, textDecoration: 'none' }}
          >
            <LinkMinimalisticIcon size={11} color={color.dark} />
            Ver link
          </a>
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

// Bottom-sheet de gestão das abas (botão "+" da fileira): lista TODAS as
// categorias, cada uma com um toggle pra ligar/desligar a aba. Categoria que
// já tem itens mostra a soma e fica travada (ligada) — não faz sentido
// remover uma aba com itens dentro.
function CategoryPickerSheet({ items, enabledTabs, onToggle, onClose }) {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 30, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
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
        <div style={{ color: color.muted, fontSize: 12.5, fontWeight: 600, margin: '4px 0 6px' }}>Ative as categorias que quer ver como aba</div>
        {SHOPPING_CATEGORIES.map((c, idx) => {
          const Icon = SHOPPING_CATEGORY_ICON[c];
          const inCategory = items.filter((i) => i.category === c);
          const hasItems = inCategory.length > 0;
          const sum = inCategory.reduce((total, i) => total + shoppingItemTotal(i), 0);
          return (
            <div
              key={c}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '13px 0',
                borderBottom: idx === SHOPPING_CATEGORIES.length - 1 ? 'none' : `1px solid ${color.border}`,
              }}
            >
              {Icon && <Icon size={18} color={color.dark} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: color.dark, fontSize: 14.5, fontWeight: 700 }}>{c}</div>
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
                checked={hasItems || enabledTabs.includes(c)}
                disabled={hasItems}
                activeColor={color.dark}
                onChange={(next) => onToggle(c, next)}
              />
            </div>
          );
        })}
      </motion.div>
    </div>
  );
}

// Aba especial "Resumo": um card único com uma linha por categoria (valor
// comprado, já com imposto) e, embaixo, o card preto com o total comprado,
// alternável entre dólar e real.
function ShoppingSummary({ items, identity, categories, onSelectCategory }) {
  const exchangeRate = useExchangeRate();
  // Saldo em dólar de cada viajante, guardado no banco (igual em todos os
  // aparelhos). O localStorage serve de cache pra abrir instantâneo/offline e
  // de origem da migração dos saldos antigos, que só existiam no aparelho.
  const balanceKey = `shopping-balance:${identity}`;
  const [balance, setBalance] = useState(() => localStorage.getItem(balanceKey) ?? '');
  const saveTimer = useRef(null);

  useEffect(() => {
    setBalance(localStorage.getItem(balanceKey) ?? '');
    let cancelled = false;
    fetchShoppingBalance(identity)
      .then(({ balance: remote }) => {
        if (cancelled) return;
        if (remote != null) {
          setBalance(String(remote));
          localStorage.setItem(balanceKey, String(remote));
        } else {
          const local = localStorage.getItem(balanceKey);
          if (local) saveShoppingBalance(identity, Number(local)).catch(() => {});
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [balanceKey, identity]);
  // Máscara de dólar: o campo trabalha em centavos (só dígitos digitados) e
  // exibe "US$ 1.250,00"; o valor guardado é o número puro ("1250").
  const handleBalance = (typed) => {
    const digits = typed.replace(/\D/g, '');
    const value = digits === '' || Number(digits) === 0 ? '' : String(Number(digits) / 100);
    setBalance(value);
    localStorage.setItem(balanceKey, value);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveShoppingBalance(identity, value === '' ? null : Number(value)).catch(() => {});
    }, 500);
  };
  const [currency, setCurrency] = useState('USD');
  const purchasedItems = items.filter((i) => i.purchased);
  const purchasedIn = (list) => list.reduce((sum, i) => sum + shoppingItemTotal(i), 0);
  const total = purchasedIn(purchasedItems);
  const showBRL = currency === 'BRL' && exchangeRate != null;
  const hasBalance = balance !== '' && !Number.isNaN(Number(balance));
  const remaining = Number(balance) - total;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    <div style={{ padding: spacing.cardPadding, background: color.bg, border: `1px solid ${color.border}`, borderRadius: 16 }}>
      <div style={{ color: color.dark, fontSize: 16, fontWeight: 800, marginBottom: 8 }}>Saldo</div>
      <input
        value={hasBalance ? `US$ ${(Number(balance)).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''}
        onChange={(e) => handleBalance(e.target.value)}
        inputMode="numeric"
        placeholder="US$ 0,00"
        style={{ ...inputStyle, fontSize: 14.5, fontWeight: 800 }}
      />
    </div>

    <div style={{ padding: spacing.cardPadding, background: color.bg, border: `1px solid ${color.border}`, borderRadius: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 2 }}>
        <div style={{ color: color.dark, fontSize: 16, fontWeight: 800 }}>Resumo</div>
        <div style={{ flex: 'none', display: 'flex', gap: 8 }}>
          <div style={{ width: SUMMARY_COL_WIDTH, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, color: color.muted, fontSize: 11.5, fontWeight: 700 }}>
            <div style={{ width: 14, height: 14, borderRadius: 4.5, border: `1.5px solid ${color.border}`, boxSizing: 'border-box' }} />
            Adicionados
          </div>
          <div style={{ width: SUMMARY_COL_WIDTH, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, color: color.muted, fontSize: 11.5, fontWeight: 700 }}>
            <CheckSquareBoldIcon size={14} color={color.success} />
            Comprados
          </div>
        </div>
      </div>

      <div>
        {categories.map((c, idx) => (
          <SummaryCategoryRow
            key={c}
            category={c}
            addedValue={purchasedIn(items.filter((i) => i.category === c))}
            value={purchasedIn(purchasedItems.filter((i) => i.category === c))}
            isLast={idx === categories.length - 1}
            onClick={() => onSelectCategory(c)}
          />
        ))}
      </div>

      <div style={{ marginTop: 10, padding: spacing.cardPadding, background: color.dark, borderRadius: 12 }}>
        <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
          Total comprado ({purchasedItems.length})
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ color: '#fff', fontSize: 24, fontWeight: 800 }}>
            {showBRL ? `R$ ${formatBRL(total * exchangeRate)}` : `US$ ${formatUSD(total)}`}
          </div>
          <div style={{ flex: 'none', display: 'flex', padding: 3, borderRadius: 999, background: 'rgba(255,255,255,0.14)' }}>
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
                  background: currency === key ? '#fff' : 'transparent',
                  color: currency === key ? color.dark : 'rgba(255,255,255,0.75)',
                }}
              >
                {label}
              </div>
            ))}
          </div>
        </div>
        {hasBalance && (
          <div style={{ marginTop: 6, fontSize: 12.5, fontWeight: 700, color: remaining >= 0 ? color.success : color.dangerLight }}>
            Sobra: {remaining < 0 ? '-' : ''}US$ {formatUSD(Math.abs(remaining))}
          </div>
        )}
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
  const [scanning, setScanning] = useState(false); // lendo uma nota fiscal (câmera)
  const [receipt, setReceipt] = useState(null); // resultado da leitura, em revisão
  // Abas de categoria ativas do viajante (cache local + banco). Enquanto ele
  // nunca mexeu nelas, valem as padrão (Vestuário e Outros).
  const readTabsCache = (who) => {
    try { return JSON.parse(localStorage.getItem(`shopping-tabs:${who}`)) || DEFAULT_SHOPPING_TABS; } catch { return DEFAULT_SHOPPING_TABS; }
  };
  const [enabledTabs, setEnabledTabs] = useState(() => readTabsCache(getTravelerIdentity()));
  const [pickingCategory, setPickingCategory] = useState(false);

  useEffect(() => {
    if (!identity) return;
    setEnabledTabs(readTabsCache(identity));
    let cancelled = false;
    fetchShoppingTabs(identity)
      .then(({ configured, tabs }) => {
        if (cancelled) return;
        const effective = configured ? tabs : DEFAULT_SHOPPING_TABS;
        setEnabledTabs(effective);
        localStorage.setItem(`shopping-tabs:${identity}`, JSON.stringify(effective));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [identity]);

  const handleToggleTab = (cat, enabled) => {
    const previous = enabledTabs;
    const next = enabled ? [...previous, cat] : previous.filter((c) => c !== cat);
    setEnabledTabs(next);
    localStorage.setItem(`shopping-tabs:${identity}`, JSON.stringify(next));
    if (!enabled && category === cat) setCategory(items && items.length > 0 ? SUMMARY_KEY : SHOPPING_CATEGORIES[0]);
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
  const totalInCategory = useMemo(
    () => itemsInCategory.reduce((sum, i) => sum + shoppingItemTotal(i), 0),
    [itemsInCategory]
  );

  // Só mostra como aba a categoria que tiver pelo menos 1 item — nada de
  // listar as 7 categorias fixas sempre, a maioria vazia pra maioria das
  // listas (cada viajante só usa algumas). "Resumo" é uma aba especial,
  // sempre em primeiro lugar e só com ícone (sem label/contador) — existe
  // assim que há pelo menos 1 item cadastrado, de qualquer categoria.
  // Também entram as categorias adicionadas manualmente pelo "+" (guardadas
  // no banco por viajante, mesmo sem item), sempre na ordem fixa da lista.
  const visibleCategories = SHOPPING_CATEGORIES.filter(
    (c) => enabledTabs.includes(c) || (items || []).some((i) => i.category === c)
  );
  const categoriesWithItems = visibleCategories;
  const hasAnyItem = (items || []).length > 0;
  const tabItems = [
    ...(hasAnyItem ? [{ key: SUMMARY_KEY, label: '', icon: Chart2Icon }] : []),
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
  function fallbackCategory(itemsList) {
    if (itemsList.length > 0) return SUMMARY_KEY;
    return SHOPPING_CATEGORIES[0];
  }

  // Foto de nota fiscal: reduz, manda pro servidor ler e abre a revisão.
  const handleScanReceipt = async (file) => {
    setEditingItem(null);
    setScanning(true);
    try {
      const image = await fileToResizedDataUrl(file);
      setReceipt(await scanReceipt(image));
    } catch (err) {
      showErrorToast(err, 'Não foi possível ler a nota fiscal.');
    } finally {
      setScanning(false);
    }
  };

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
            setCategory(withItems[0] || SHOPPING_CATEGORIES[0]);
          }
          return next;
        });
        showToast('Item atualizado');
      } else {
        const created = await createShoppingItem({ ...fields, photo, photoFile: undefined, traveler: identity });
        setItems((current) => [created, ...(current || [])]);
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
          setCategory(withItems[0] || SHOPPING_CATEGORIES[0]);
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
                <div style={{ color: color.dark, fontSize: 14, fontWeight: 800 }}>Total: US$ {formatUSD(totalInCategory)}</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {itemsInCategory.map((item) => (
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
            <div style={{ padding: '40px 0', textAlign: 'center' }}>
              <div style={{ color: color.faint, fontSize: 13.5, fontWeight: 600, marginBottom: spacing.gapMd }}>Nenhum item na sua lista ainda.</div>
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

      {scanning && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 40, background: 'rgba(28,26,23,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: '#fff', borderRadius: 16, padding: '18px 24px', color: color.dark, fontSize: 14.5, fontWeight: 800 }}>
            Lendo a nota fiscal...
          </div>
        </div>
      )}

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
            initialCategory={isSummary ? SHOPPING_CATEGORIES[0] : category}
            onSubmit={handleSaveItem}
            onDelete={editingItem !== 'new' ? handleDeleteItem : undefined}
            onScanReceipt={handleScanReceipt}
            onClose={() => !saving && setEditingItem(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
