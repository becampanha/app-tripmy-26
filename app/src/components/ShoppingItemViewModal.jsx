import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { MapPointIcon } from '@solar-icons/react/linear/map-point';
import { PenIcon } from '@solar-icons/react/linear/pen';
import { CloseIcon } from '@solar-icons/react/linear/close';
import { GlobalIcon } from '@solar-icons/react/linear/global';
import { SHOPPING_CATEGORY_ICON, FLORIDA_SALES_TAX_RATE, shoppingUnitTax, shoppingUnitWithTax, shoppingItemQuantity, shoppingItemTotal } from '../data/shoppingCategories.js';
import { IconButton, Toggle, color, radius, spacing } from '../design-system/index.js';
import { useHidesTabBar } from '../hooks/useEditingState.js';

function formatUSD(value) {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function InfoRow({ label, children }) {
  return (
    <div style={{ padding: '10px 0', borderBottom: `1px solid ${color.border}` }}>
      <div style={{ color: color.muted, fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.3 }}>
        {label}
      </div>
      <div style={{ color: color.dark, fontSize: 14.5, fontWeight: 600, marginTop: 3 }}>
        {children}
      </div>
    </div>
  );
}

// Bottom-sheet de visualização de um item de Compras — aberto ao clicar no
// item da lista (ver ShoppingScreen.jsx), antes da edição propriamente dita.
// Foto grande no topo, dados só de leitura embaixo; o botão de editar (mesmo
// padrão de lápis usado em todo o app) troca para o ShoppingItemModal atual.
export default function ShoppingItemViewModal({ item, onEdit, onClose, onTogglePurchased }) {
  useHidesTabBar(true);
  const navigate = useNavigate();
  const displayPhoto = item.photo || (item.useLinkImage && item.linkImage) || null;
  const CategoryIcon = SHOPPING_CATEGORY_ICON[item.category];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 30,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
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
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: 240,
            flex: 'none',
            overflow: 'hidden',
            background: color.imagePlaceholder,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
          }}
        >
          {displayPhoto && (
            <img src={displayPhoto} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
          )}
          <div style={{ position: 'absolute', top: 14, right: 14, display: 'flex', gap: 8 }}>
            <IconButton icon={PenIcon} onClick={onEdit} />
            <IconButton icon={CloseIcon} onClick={onClose} />
          </div>
        </div>

        <div style={{ padding: '18px 22px calc(22px + env(safe-area-inset-bottom))' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {CategoryIcon && (
              <div style={{ flex: 'none', width: 28, height: 28, borderRadius: 9, background: color.surfaceMuted, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <CategoryIcon size={14} color={color.dark} />
              </div>
            )}
            <div style={{ color: color.muted, fontSize: 12.5, fontWeight: 700 }}>{item.category}</div>
          </div>

          <div
            style={{
              color: color.dark,
              fontSize: 19,
              fontWeight: 800,
              marginTop: 8,
              textDecoration: item.purchased ? 'line-through' : 'none',
            }}
          >
            {shoppingItemQuantity(item)}x {item.name}
          </div>

          {item.price != null && (
            <div style={{ marginTop: 4 }}>
              <div style={{ color: color.dark, fontSize: 17, fontWeight: 800 }}>
                US$ {formatUSD(shoppingItemTotal(item))}
              </div>
              {shoppingItemQuantity(item) > 1 && (
                <div style={{ color: color.muted, fontSize: 12.5, fontWeight: 600, marginTop: 1 }}>
                  {shoppingItemQuantity(item)} unidades · US$ {formatUSD(shoppingUnitWithTax(item.price))} cada
                </div>
              )}
              <div style={{ color: color.muted, fontSize: 12.5, fontWeight: 600, marginTop: 1 }}>
                Valor: US$ {formatUSD(item.price * shoppingItemQuantity(item))}
                {' · '}
                Taxa: US$ {formatUSD(shoppingUnitTax(item.price) * shoppingItemQuantity(item))} ({(FLORIDA_SALES_TAX_RATE * 100).toFixed(1)}%)
              </div>
            </div>
          )}


          <div style={{ marginTop: 16, display: 'flex', gap: 8 }}>
            {[
              { key: 'place', label: 'Ver local', icon: MapPointIcon, enabled: Boolean(item.placeId), onClick: () => navigate(`/lugares/${item.placeId}`) },
              { key: 'link', label: 'Comprar online', icon: GlobalIcon, enabled: Boolean(item.link), onClick: () => window.open(item.link, '_blank', 'noopener') },
            ].map(({ key, label, icon: Icon, enabled, onClick }) => (
              <div
                key={key}
                role="button"
                aria-disabled={!enabled}
                onClick={enabled ? onClick : undefined}
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  height: 40,
                  borderRadius: radius.input,
                  border: `1px solid ${color.border}`,
                  background: enabled ? color.bg : color.surfaceMuted,
                  color: enabled ? color.dark : color.faint,
                  opacity: enabled ? 1 : 0.7,
                  fontSize: 13,
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  cursor: enabled ? 'pointer' : 'not-allowed',
                }}
              >
                <Icon size={15} color={enabled ? color.dark : color.faint} />
                {label}
              </div>
            ))}
          </div>

          <div style={{ marginTop: 14 }}>
            {item.brand && <InfoRow label="Marca">{item.brand}</InfoRow>}
            {item.notes && <InfoRow label="Observação">{item.notes}</InfoRow>}
          </div>

          <div
            style={{
              marginTop: 18,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: spacing.cardPadding,
              background: color.surfaceMuted,
              borderRadius: radius.card,
            }}
          >
            <div style={{ color: color.dark, fontSize: 14, fontWeight: 700 }}>
              {item.purchased ? 'Comprado' : 'Não comprado'}
            </div>
            <Toggle checked={item.purchased} onChange={onTogglePurchased} />
          </div>
        </div>
      </motion.div>
    </div>
  );
}
