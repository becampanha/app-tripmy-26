import { useState } from 'react';
import { motion } from 'motion/react';
import { CloseIcon } from '@solar-icons/react/linear/close';
import { IconButton, Toggle, CtaButton, Select, color } from '../design-system/index.js';
import { SHOPPING_CATEGORIES, SHOPPING_CATEGORY_ICON, shoppingUnitWithTax } from '../data/shoppingCategories.js';

const CATEGORY_OPTIONS = SHOPPING_CATEGORIES.map((c) => ({ value: c, label: c, icon: SHOPPING_CATEGORY_ICON[c] }));
import { useHidesTabBar } from '../hooks/useEditingState.js';

function formatUSD(value) {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Tela de revisão do que a câmera leu numa nota fiscal (ver scanReceipt em
// api/shopping.js). Nada é gravado antes de confirmar: cada linha pode ser
// desmarcada ou ter a categoria trocada. Os itens entram já como "comprados"
// (é uma nota, a compra aconteceu). O preço guardado é o SEM imposto — o app
// soma o imposto da Flórida por conta própria (ver shoppingItemTotal).
export default function ReceiptReviewSheet({ receipt, saving, onConfirm, onClose }) {
  useHidesTabBar(true);
  const [rows, setRows] = useState(() => receipt.items.map((i) => ({ ...i, include: true })));
  const chosen = rows.filter((r) => r.include);
  const appTotal = chosen.reduce((sum, r) => sum + shoppingUnitWithTax(r.unitPrice) * r.quantity, 0);
  // Confere a soma dos itens lidos com o que a nota diz: se não fecha, é sinal
  // de que a leitura pulou algum item (ou leu um preço errado).
  const readSubtotal = rows.reduce((sum, r) => sum + r.unitPrice * r.quantity, 0);
  const expectedSubtotal = receipt.subtotal ?? (receipt.total != null ? receipt.total - (receipt.tax || 0) : null);
  const mismatch = expectedSubtotal != null && Math.abs(readSubtotal - expectedSubtotal) > 0.05;
  const update = (idx, patch) => setRows((cur) => cur.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 40, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={saving ? undefined : onClose}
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
          maxHeight: '90dvh',
          overflowY: 'auto',
          background: '#fff',
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          padding: '20px 22px calc(22px + env(safe-area-inset-bottom))',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ color: color.dark, fontSize: 16, fontWeight: 800 }}>Nota fiscal</div>
            <div style={{ color: color.muted, fontSize: 12.5, fontWeight: 600, marginTop: 2 }}>
              {receipt.store ? `${receipt.store} · ` : ''}confira antes de adicionar
            </div>
          </div>
          <IconButton icon={CloseIcon} onClick={saving ? undefined : onClose} />
        </div>

        <div style={{ marginTop: 8 }}>
          {rows.length === 0 && (
            <div style={{ color: color.faint, fontSize: 13.5, fontWeight: 600, padding: '18px 0' }}>
              Não encontrei nenhum item nessa foto.
            </div>
          )}
          {rows.map((r, idx) => (
            <div
              key={idx}
              style={{
                padding: '12px 0',
                borderBottom: idx === rows.length - 1 ? 'none' : `1px solid ${color.border}`,
                opacity: r.include ? 1 : 0.5,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: color.dark, fontSize: 14, fontWeight: 700 }}>
                    {r.quantity}x {r.name}
                  </div>
                  <div style={{ color: color.muted, fontSize: 12, fontWeight: 600, marginTop: 1 }}>
                    US$ {formatUSD(r.unitPrice)} cada
                  </div>
                </div>
                <Toggle checked={r.include} onChange={(v) => update(idx, { include: v })} activeColor={color.dark} />
              </div>
              <div style={{ marginTop: 8 }}>
                <Select
                  value={r.category}
                  onChange={(v) => update(idx, { category: v })}
                  options={CATEGORY_OPTIONS}
                  allowClear={false}
                  buttonStyle={{ height: 38, padding: '0 14px', fontSize: 14.5, fontWeight: 700 }}
                  fullWidth
                />
              </div>
            </div>
          ))}
        </div>

        {(receipt.total != null || receipt.tax != null) && (
          <div style={{ color: color.muted, fontSize: 12, fontWeight: 600, marginTop: 6 }}>
            Na nota: {[
              receipt.tax != null ? `imposto US$ ${formatUSD(receipt.tax)}` : null,
              receipt.total != null ? `total US$ ${formatUSD(receipt.total)}` : null,
            ].filter(Boolean).join(' · ')}
          </div>
        )}
        {mismatch && (
          <div style={{ marginTop: 8, padding: '10px 12px', borderRadius: 12, background: '#fff4e0', color: '#8a5a00', fontSize: 12, fontWeight: 700 }}>
            A soma dos itens lidos (US$ {formatUSD(readSubtotal)}) não bate com a nota (US$ {formatUSD(expectedSubtotal)}). Pode haver item que não foi lido. Confira a nota.
          </div>
        )}

        <div style={{ marginTop: 14 }}>
          <CtaButton
            disabled={saving || chosen.length === 0}
            onClick={() => onConfirm(chosen)}
          >
            {saving ? 'Adicionando...' : `Adicionar ${chosen.length} ${chosen.length === 1 ? 'item' : 'itens'} · US$ ${formatUSD(appTotal)}`}
          </CtaButton>
        </div>
      </motion.div>
    </div>
  );
}
