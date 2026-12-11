import { useEffect } from 'react';

// Aviso simples "esses dados mudaram fora desta tela" — usado quando o
// assistente de IA aplica uma ação (ex: adicionou uma atividade): as telas de
// Roteiro/Compras/Dicas, que continuam montadas por baixo do chat, escutam e
// recarregam em segundo plano pra já mostrar o resultado quando o usuário voltar.
const EVENT = 'app-data-changed';

export function notifyDataChanged(scope) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { scope } }));
}

export function useOnDataChanged(scope, callback) {
  useEffect(() => {
    const handler = (e) => {
      if (e.detail?.scope === scope) callback();
    };
    window.addEventListener(EVENT, handler);
    return () => window.removeEventListener(EVENT, handler);
  }, [scope, callback]);
}
