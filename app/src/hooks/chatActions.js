import { useSyncExternalStore } from 'react';
import { confirmChatActionRequest } from '../api/itineraryApi.js';
import { notifyDataChanged } from './dataChanged.js';

// Ações propostas pelo assistente de IA (criar/editar/mover/apagar). A IA só
// PROPÕE; o servidor guarda a proposta e este módulo manda o "Confirmar" ou
// "Cancelar" do usuário (ver api/_chatTools.js). Fica separado de chatStore.js
// pra não puxar o AI SDK. O estado de cada cartão (feito, cancelado...) é
// guardado no aparelho pra continuar certo ao reabrir o chat.
const DEVICE_KEY = 'chat:deviceId';
const STATES_KEY = 'chat:actions:v1';
const FINAL = new Set(['done', 'cancelled', 'failed', 'expired']);

// Identificação deste aparelho pro servidor (guardar respostas, mandar push,
// atar as propostas a quem pediu). Aleatória, nunca muda.
export function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

function load() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STATES_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

let states = load();
const listeners = new Set();

function setState(actionId, state) {
  states = { ...states, [actionId]: state };
  try {
    // Só guarda o que já terminou; "aplicando" não sobrevive a fechar o app.
    const persistable = Object.fromEntries(Object.entries(states).filter(([, s]) => FINAL.has(s.status)));
    localStorage.setItem(STATES_KEY, JSON.stringify(persistable));
  } catch {
    // sem localStorage: o cartão só volta a "pendente" ao recarregar
  }
  listeners.forEach((l) => l());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// { status: 'running' | 'done' | 'cancelled' | 'failed' | 'expired' | 'error', message? } ou null (pendente).
export function useChatAction(actionId) {
  return useSyncExternalStore(subscribe, () => states[actionId] || null);
}

export async function decideChatAction(actionId, decision) {
  const deviceId = getDeviceId();
  if (!deviceId) return;
  setState(actionId, { status: 'running' });
  try {
    const result = await confirmChatActionRequest(deviceId, actionId, decision);
    setState(actionId, { status: result.status, message: result.message });
    // Aplicou: as telas de baixo recarregam em segundo plano.
    if (result.status === 'done' && result.scope) notifyDataChanged(result.scope);
  } catch {
    setState(actionId, { status: 'error', message: 'Sem conexão. Tente de novo.' });
  }
}
