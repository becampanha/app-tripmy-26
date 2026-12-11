import { AddIcon } from '@solar-icons/react/linear/add';
import { MinusIcon } from '@solar-icons/react/linear/minus';
import IconButton from './IconButton.jsx';
import { color } from './tokens.js';

// Seletor de quantidade com − / + (ex: 6 pares de meia no cadastro de
// Compras). Reaproveita o IconButton (mesmo toque/visual dos outros botões
// circulares); o − some visualmente "apagado" no mínimo e o + no máximo.
export default function QuantityStepper({ value, onChange, min = 1, max = 99 }) {
  const atMin = value <= min;
  const atMax = value >= max;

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
