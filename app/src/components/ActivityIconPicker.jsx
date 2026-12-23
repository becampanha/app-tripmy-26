import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AltArrowDownIcon } from '@solar-icons/react/linear/alt-arrow-down';
import { AddIcon } from '@solar-icons/react/linear/add';
import { ACTIVITY_ICONS, getActivityIcon } from '../data/activityIcons.js';
import { color, radius, type } from '../design-system/index.js';

const POPOVER_TRANSITION = { type: 'spring', stiffness: 500, damping: 32 };

// Seletor do ícone que fica à esquerda do título de um item do Roteiro.
// Gatilho quadrado (mesma altura do campo de título) que abre um popover com a
// grade de ícones, no mesmo estilo/animação do Select do design system.
// Opcional: tocar no ícone já selecionado de novo limpa a escolha.
export default function ActivityIconPicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const current = getActivityIcon(value);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [open]);

  const pick = (key) => {
    onChange(key === value ? null : key);
    setOpen(false);
  };

  return (
    <div ref={wrapperRef} style={{ position: 'relative', flex: 'none' }}>
      <div
        role="button"
        aria-label="Ícone do título"
        onClick={() => setOpen((o) => !o)}
        style={{
          width: 40,
          height: 40,
          borderRadius: radius.input,
          border: `1px solid ${color.border}`,
          background: color.bg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 2,
          cursor: 'pointer',
          boxSizing: 'border-box',
          userSelect: 'none',
        }}
      >
        {current ? (
          <current.Icon size={18} color={color.dark} />
        ) : (
          <AddIcon size={16} color={color.faintIcon} />
        )}
        <AltArrowDownIcon size={10} color={color.faintIcon} />
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
            transition={POPOVER_TRANSITION}
            style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              left: 0,
              transformOrigin: 'top left',
              zIndex: 30,
              width: 236,
              padding: 8,
              display: 'grid',
              gridTemplateColumns: 'repeat(5, 1fr)',
              gap: 4,
              background: color.bg,
              borderRadius: radius.button,
              border: `1px solid ${color.border}`,
              boxShadow: '0 12px 28px rgba(28,26,23,0.16)',
              boxSizing: 'border-box',
            }}
          >
            {ACTIVITY_ICONS.map(({ key, label, Icon }) => {
              const active = key === value;
              return (
                <div
                  key={key}
                  role="button"
                  aria-label={label}
                  title={label}
                  onClick={() => pick(key)}
                  style={{
                    height: 38,
                    borderRadius: radius.input,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    background: active ? color.dark : 'transparent',
                  }}
                >
                  <Icon size={20} color={active ? color.bg : color.dark} />
                </div>
              );
            })}
            <div style={{ gridColumn: '1 / -1', color: color.muted, ...type.caption, textAlign: 'center', paddingTop: 4 }}>
              {value ? 'Toque no ícone selecionado para remover' : 'Opcional'}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
