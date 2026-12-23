import { CheckIcon } from '@solar-icons/react/bold/check';
import { CloseIcon } from '@solar-icons/react/linear/close';
import { FloatingBar, color, radius } from '../design-system/index.js';

// Substitui a BottomTabBar enquanto uma tela está em modo de edição: mesmo
// tamanho/posição fixa da tab bar, mas com Cancelar (botão branco com borda,
// ícone + texto vermelhos) e Salvar (botão verde com check) no lugar da
// navegação entre abas.
export default function EditActionBar({ onCancel, onSave, saving }) {
  return (
    <FloatingBar
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
      padding="8px"
      style={{ justifyContent: 'space-between' }}
    >
      <div
        onMouseDown={(e) => e.preventDefault()}
        onClick={onCancel}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          height: 46,
          padding: '0 20px',
          borderRadius: radius.pillBarButton,
          background: color.white,
          border: `1px solid ${color.border}`,
          cursor: 'pointer',
        }}
      >
        <CloseIcon size={16} color={color.danger} />
        <span style={{ color: color.danger, fontSize: 14, fontWeight: 700 }}>
          Cancelar
        </span>
      </div>

      <div
        onClick={() => {
          if (!saving) onSave();
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          height: 46,
          padding: '0 20px',
          borderRadius: radius.pillBarButton,
          background: color.success,
          boxShadow: '0 3px 8px rgba(63,163,90,0.35)',
          cursor: saving ? 'default' : 'pointer',
          opacity: saving ? 0.7 : 1,
        }}
      >
        <CheckIcon size={17} color={color.white} />
        <span style={{ color: color.white, fontSize: 14, fontWeight: 700 }}>
          {saving ? 'Salvando...' : 'Salvar'}
        </span>
        {saving && (
          <div
            style={{
              width: 16,
              height: 16,
              borderRadius: 8,
              border: '2px solid rgba(255,255,255,0.4)',
              borderTopColor: color.white,
              animation: 'spin 0.7s linear infinite',
            }}
          />
        )}
      </div>
    </FloatingBar>
  );
}
