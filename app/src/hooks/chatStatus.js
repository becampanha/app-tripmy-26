import { useSyncExternalStore } from 'react';

// Estado "leve" do assistente de IA — o suficiente pro botão flutuante do
// Roteiro (ChatFab.jsx) saber se a IA está respondendo e se chegou uma
// resposta que o usuário ainda não viu. Fica separado de chatStore.js de
// propósito: aquele arquivo puxa o AI SDK (pesado, carregado só quando o
// chat é aberto), este aqui é minúsculo e pode ser importado em qualquer tela.
let state = { busy: false, unread: false };
let screenOpen = false;
const listeners = new Set();

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// A IA está (ou deixou de estar) gerando uma resposta.
export function setChatBusy(busy) {
  if (state.busy === busy) return;
  state = { ...state, busy };
  emit();
}

// Uma resposta (ou um erro) acabou de chegar. Só vira "não lida" se a tela de
// chat não estiver aberta — com ela aberta, o usuário já está vendo.
export function markChatReply() {
  if (screenOpen || state.unread) return;
  state = { ...state, unread: true };
  emit();
}

// A tela de chat abriu/fechou. Abrir marca tudo como visto.
export function setChatScreenOpen(open) {
  screenOpen = open;
  if (open && state.unread) {
    state = { ...state, unread: false };
    emit();
  }
}

// A tela de chat está aberta agora? (o chatStore usa isso pra avisar o servidor)
export function isChatScreenOpen() {
  return screenOpen;
}

export function useChatIndicator() {
  return useSyncExternalStore(subscribe, () => state);
}
