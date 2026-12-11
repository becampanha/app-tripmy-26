import { Chat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { fetchChatReplies, sendChatPresence } from '../api/itineraryApi.js';
import { getDeviceId } from './chatActions.js';
import { isChatScreenOpen, markChatReply, setChatBusy } from './chatStatus.js';
import { getTravelerIdentity } from './useTravelerIdentity.js';

// A conversa com o assistente de IA vive AQUI, no módulo — e não dentro da
// tela de chat (ChatScreen.jsx). Assim a resposta continua chegando quando o
// usuário sai da tela (mandou a pergunta e foi olhar o Roteiro), e ao voltar
// a conversa está lá, inclusive a resposta que chegou nesse meio tempo. A
// tela só "assiste" esta instância (useChat({ chat })). O módulo permanece
// carregado enquanto o app estiver aberto; fechar/recarregar o app descarta
// a requisição em andamento (o histórico já enviado fica no localStorage).
const CHAT_ENDPOINT = '/api/itinerary?action=chat';
const HISTORY_KEY = 'chat:history:v1';
const MAX_SAVED_MESSAGES = 30;
const PRESENCE_PING_MS = 4000;

// Inscrição de push deste aparelho (se o usuário aceitou notificações). Lida
// antes de cada envio e guardada aqui porque o transport monta a requisição
// de forma síncrona.
let pushEndpoint = null;

async function refreshPushEndpoint() {
  try {
    const registration = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    const subscription = await registration?.pushManager?.getSubscription();
    pushEndpoint = subscription?.endpoint || null;
  } catch {
    pushEndpoint = null;
  }
}

function loadHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(messages) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(messages.slice(-MAX_SAVED_MESSAGES)));
  } catch {
    // localStorage indisponível/cheio — a conversa só não sobrevive a recarregar.
  }
}

let chat = null;

export function getChat() {
  if (!chat) {
    chat = new Chat({
      messages: loadHistory(),
      transport: new DefaultChatTransport({
        api: CHAT_ENDPOINT,
        prepareSendMessagesRequest: ({ messages }) => ({
          body: { messages, deviceId: getDeviceId(), traveler: getTravelerIdentity(), pushEndpoint },
        }),
      }),
      onFinish: () => {
        saveHistory(chat.messages);
        markChatReply();
      },
      onError: () => markChatReply(),
    });
  }
  return chat;
}

// Envia/reenvia passando por aqui (e não direto pelo useChat da tela) pra o
// estado "pensando" do botão flutuante acompanhar mesmo com a tela fechada.
async function run(start) {
  const c = getChat();
  const deviceId = getDeviceId();
  setChatBusy(true);
  // Enquanto espera a resposta, avisa o servidor se a tela do chat está aberta
  // e visível — é isso que decide se, ao terminar, ele manda um push. Se o app
  // for suspenso, os avisos param e o servidor entende que está fora de vista.
  const ping = () => {
    if (deviceId) sendChatPresence(deviceId, isChatScreenOpen() && document.visibilityState === 'visible').catch(() => {});
  };
  let presenceTimer = null;
  try {
    await refreshPushEndpoint();
    ping();
    presenceTimer = setInterval(ping, PRESENCE_PING_MS);
    const request = start(c);
    // Grava já com a pergunta incluída: se o app for fechado antes da resposta,
    // a pergunta não se perde (a tela oferece "Tentar de novo").
    saveHistory(c.messages);
    await request;
  } finally {
    clearInterval(presenceTimer);
    setChatBusy(false);
  }
}

// Traz pra conversa as respostas que o servidor guardou enquanto o app estava
// fora de vista (e já apagou de lá). Só encaixa se a pergunta ainda existe e
// ainda não tem resposta; se a conexão antiga ficou pendurada (app suspenso),
// cancela ela antes. Chamado ao carregar, ao voltar pro app e ao abrir o chat.
let syncing = false;
export async function syncPendingReplies() {
  const deviceId = getDeviceId();
  if (!deviceId || syncing) return;
  syncing = true;
  try {
    let replies;
    try {
      replies = await fetchChatReplies(deviceId);
    } catch {
      return;
    }
    if (!Array.isArray(replies) || replies.length === 0) return;

    const c = getChat();
    let changed = false;
    for (const reply of replies) {
      const index = c.messages.findIndex((m) => m.id === reply.messageId && m.role === 'user');
      if (index === -1 || c.messages[index + 1]?.role === 'assistant') continue;
      if (c.status === 'submitted' || c.status === 'streaming') await c.stop();
      c.messages = [
        ...c.messages.slice(0, index + 1),
        { id: `srv-${reply.messageId}`, role: 'assistant', parts: [{ type: 'text', text: reply.text }] },
        ...c.messages.slice(index + 1),
      ];
      changed = true;
    }
    if (changed) {
      c.clearError();
      saveHistory(c.messages);
      markChatReply();
    }
  } finally {
    syncing = false;
  }
}

// Ao carregar este módulo (acontece cedo: o botão do Roteiro o pré-carrega) e
// sempre que o app volta a ficar visível/online, confere se há resposta
// guardada. A flag evita listeners duplicados em hot reload.
if (typeof window !== 'undefined' && !window.__chatStoreListeners) {
  window.__chatStoreListeners = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncPendingReplies();
  });
  window.addEventListener('online', () => syncPendingReplies());
}
setTimeout(() => syncPendingReplies(), 0);

export function sendChatMessage(text) {
  return run((c) => c.sendMessage({ text }));
}

export function retryChat() {
  return run((c) => c.regenerate());
}
