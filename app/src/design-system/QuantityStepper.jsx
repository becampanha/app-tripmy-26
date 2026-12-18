import { AddIcon } from '@solar-icons/react/linear/add';
import { MinusIcon } from '@solar-icons/react/linear/minus';
import IconButton from './IconButton.jsx';
import { color, radius } from './tokens.js';

// Seletor de quantidade com − / + (ex: 6 pares de meia no cadastro de
// Compras). Reaproveita o IconButton (mesmo toque/visual dos outros botões
// circulares); o − some visualmente "apagado" no mínimo e o + no máximo.
export default function QuantityStepper({ value, onChange, min = 1, max = 99, field = false }) {
  const atMin = value <= min;
  const atMax = value >= max;

  // `field`: vira um campo de formulário (borda, 38px, largura total) com o −,
  // o número e o + centralizados — mesmo tamanho dos outros campos do formulário.
  if (field) {
    const btn = (disabled) => ({
      width: 44,
      height: '100%',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      cursor: disabled ? 'default' : 'pointer',
      opacity: disabled ? 0.35 : 1,
      userSelect: 'none',
    });
    return (
      <div
        style={{
          height: 38,
          boxSizing: 'border-box',
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          border: `1px solid ${color.imagePlaceholder}`,
          borderRadius: radius.input,
        }}
      >
        <div onClick={() => !atMin && onChange(value - 1)} style={btn(atMin)}>
          <MinusIcon size={16} color={color.dark} />
        </div>
        <div style={{ minWidth: 36, textAlign: 'center', color: color.dark, fontSize: 14.5, fontWeight: 700 }}>{value}</div>
        <div onClick={() => !atMax && onChange(value + 1)} style={btn(atMax)}>
          <AddIcon size={16} color={color.dark} />
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <IconButton
        icon={MinusIcon}
        size={34}
        iconSize={16}
        onClick={() => !atMin && onChange(value - 1)}
        style={{ opacity: atMin ? 0.4 : 1 }}
      />
      <div style={{ minWidth: 30, textAlign: 'center', color: color.dark, fontSize: 16, fontWeight: 800 }}>
        {value}
      </div>
      <IconButton
        icon={AddIcon}
        size={34}
        iconSize={16}
        onClick={() => !atMax && onChange(value + 1)}
        style={{ opacity: atMax ? 0.4 : 1 }}
      />
    </div>
  );
}
