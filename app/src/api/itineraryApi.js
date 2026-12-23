async function request(url, options) {
  const res = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options && options.headers) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Falha na requisição: ${res.status}`);
  }
  return res.json();
}

export function subscribeToPush(subscription) {
  return request('/api/places/recommendations?action=subscribe', {
    method: 'POST',
    body: JSON.stringify(subscription),
  });
}

export function unsubscribeFromPush(endpoint) {
  return request('/api/places/recommendations?action=unsubscribe', {
    method: 'POST',
    body: JSON.stringify({ endpoint }),
  });
}

export function createActivity({ dayId, type, time, title, subtitle, address, placeId, attractionId, photo, icon, parentActivityId }) {
  return request('/api/activities', {
    method: 'POST',
    body: JSON.stringify({ dayId, type, time, title, subtitle, address, placeId, attractionId, photo, icon, parentActivityId }),
  });
}

export function updateActivity(id, fields) {
  return request(`/api/activities/${id}`, {
    method: 'PUT',
    body: JSON.stringify(fields),
  });
}

export function deleteActivity(id) {
  return request(`/api/activities/${id}`, { method: 'DELETE' });
}

// Move uma atividade pro final da lista de outro dia (ver ScheduleScreen.jsx,
// handleMoveToDay) — sortOrder alto o bastante pra cair depois de qualquer
// atividade já existente nesse dia, sem precisar saber o tamanho da lista.
export function moveActivityToDay(id, dayId) {
  return request(`/api/activities/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ dayId, sortOrder: 9999 }),
  });
}

export function reorderActivities(items) {
  return request('/api/activities?action=reorder', {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
}

export function swapDays(dayIdA, dayIdB) {
  return request('/api/days/0?action=swap', {
    method: 'POST',
    body: JSON.stringify({ dayIdA, dayIdB }),
  });
}

export function fetchPlaces() {
  return request('/api/places');
}

export function fetchItinerary() {
  return request('/api/itinerary');
}

export function updateDay(id, fields) {
  return request(`/api/days/${id}`, {
    method: 'PUT',
    body: JSON.stringify(fields),
  });
}

export function createPlace(fields) {
  return request('/api/places', {
    method: 'POST',
    body: JSON.stringify(fields),
  });
}

export function searchGooglePlaces(query) {
  return request(`/api/places/google?action=search&q=${encodeURIComponent(query)}`).then(
    (data) => data.places || []
  );
}

export function importGooglePlacePhotos(placeId) {
  return request(`/api/places/google?action=importPhotos&placeId=${encodeURIComponent(placeId)}`);
}

export function updatePlace(id, fields) {
  return request(`/api/places/${id}`, {
    method: 'PUT',
    body: JSON.stringify(fields),
  });
}

export function deletePlace(id) {
  return request(`/api/places/${id}`, { method: 'DELETE' });
}

export function toggleFavoritePlace(id, traveler, favorite) {
  return request(`/api/places/${id}?action=toggleFavorite`, {
    method: 'PUT',
    body: JSON.stringify({ traveler, favorite }),
  });
}

export function fetchAreas() {
  return request('/api/places?resource=areas');
}

export function createArea(category, name) {
  return request('/api/places?resource=areas', {
    method: 'POST',
    body: JSON.stringify({ category, name }),
  });
}

export function renameArea(id, name) {
  return request(`/api/places?resource=areas&id=${id}`, {
    method: 'PUT',
    body: JSON.stringify({ name }),
  });
}

export function deleteArea(id) {
  return request(`/api/places?resource=areas&id=${id}`, { method: 'DELETE' });
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export async function uploadPlacePhoto(file) {
  const base64 = await fileToBase64(file);
  return request('/api/places/upload', {
    method: 'POST',
    body: JSON.stringify({ filename: file.name, contentType: file.type || 'image/jpeg', base64 }),
  });
}

export function fetchRecommendations(placeId) {
  return request(`/api/places/recommendations?placeId=${encodeURIComponent(placeId)}`);
}

export function fetchAllRecommendations() {
  return request('/api/places/recommendations');
}

export function createRecommendation({ placeId, title, author, description, photo, category, youtubeVideoId }) {
  return request('/api/places/recommendations', {
    method: 'POST',
    body: JSON.stringify({ placeId, title, author, description, photo, category, youtubeVideoId }),
  });
}

export function updateRecommendation(id, { title, author, description, photo, placeId, category, youtubeVideoId }) {
  return request(`/api/places/recommendations?id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({ title, author, description, photo, placeId, category, youtubeVideoId }),
  });
}

export function deleteRecommendation(id) {
  return request(`/api/places/recommendations?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function fetchAttractions() {
  return request('/api/attractions');
}

export function fetchLiveQueueTimes() {
  return request('/api/attractions?action=live');
}

export function fetchAttractionLocations(parkId) {
  return request(`/api/attractions?action=locations&park=${encodeURIComponent(parkId)}`);
}

export function updateAttraction(id, fields) {
  return request(`/api/attractions?action=update&id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(fields),
  });
}

export function updateParkStrategy(parkId, fields) {
  return request(`/api/attractions?action=updateStrategy&park=${encodeURIComponent(parkId)}`, {
    method: 'PUT',
    body: JSON.stringify(fields),
  });
}

export function fetchShoppingItems(traveler) {
  return request(`/api/shopping?traveler=${encodeURIComponent(traveler)}`);
}

// Mensagens já enviadas ao assistente hoje (por todos) e o teto diário.
export function fetchChatUsage() {
  return request('/api/itinerary?action=chatUsage');
}

// Respostas do assistente que ficaram guardadas no servidor enquanto o app
// estava fora de vista (a chamada já as apaga lá). Ver hooks/chatStore.js.
export function fetchChatReplies(deviceId) {
  return request(`/api/itinerary?action=chatReplies&deviceId=${encodeURIComponent(deviceId)}`);
}

// Avisa o servidor se a tela do chat está aberta e visível neste aparelho —
// ele decide, ao terminar a resposta, se precisa mandar um push.
export function sendChatPresence(deviceId, chatOpen) {
  return request('/api/itinerary?action=chatPresence', {
    method: 'POST',
    body: JSON.stringify({ deviceId, chatOpen }),
  });
}

// Confirma ('confirm') ou descarta ('cancel') uma ação proposta pelo assistente.
export function confirmChatActionRequest(deviceId, actionId, decision) {
  return request('/api/itinerary?action=chatConfirm', {
    method: 'POST',
    body: JSON.stringify({ deviceId, actionId, decision }),
  });
}

export function fetchLinkImage(url) {
  return request(`/api/shopping?action=fetchLinkImage&url=${encodeURIComponent(url)}`);
}

export function createShoppingItem(fields) {
  return request('/api/shopping', {
    method: 'POST',
    body: JSON.stringify(fields),
  });
}

export function updateShoppingItem(id, fields) {
  return request(`/api/shopping?id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(fields),
  });
}

export function deleteShoppingItem(id) {
  return request(`/api/shopping?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function fetchShoppingTabs(traveler) {
  return request(`/api/shopping?action=tabs&traveler=${encodeURIComponent(traveler)}`);
}

export function setShoppingTab(traveler, category, enabled) {
  return request('/api/shopping?action=tabs', {
    method: 'PUT',
    body: JSON.stringify({ traveler, category, enabled }),
  });
}

export function scanReceipt(image) {
  return request('/api/shopping?action=scanReceipt', {
    method: 'POST',
    body: JSON.stringify({ image }),
  });
}

export function saveShoppingTabOrder(traveler, order) {
  return request('/api/shopping?action=tabOrder', {
    method: 'PUT',
    body: JSON.stringify({ traveler, order }),
  });
}

export function fetchShoppingBalance(traveler) {
  return request(`/api/shopping?action=balance&traveler=${encodeURIComponent(traveler)}`);
}

export function saveShoppingBalance(traveler, balance, kind = 'shopping') {
  return request('/api/shopping?action=balance', {
    method: 'PUT',
    body: JSON.stringify({ traveler, balance, kind }),
  });
}

export function toggleShoppingItemPurchased(id, purchased) {
  return request(`/api/shopping?id=${encodeURIComponent(id)}&action=togglePurchased`, {
    method: 'PUT',
    body: JSON.stringify({ purchased }),
  });
}

export function fetchMeasurements(traveler) {
  return request(`/api/itinerary?action=measurements&traveler=${encodeURIComponent(traveler)}`);
}

export function saveMeasurement({ traveler, key, br, us }) {
  return request('/api/itinerary?action=measurements', {
    method: 'PUT',
    body: JSON.stringify({ traveler, key, br, us }),
  });
}
