// Preview-only, cookie-based Neon transport. Never keep session tokens in JS storage.
async function request(path, { method = 'GET', body } = {}) {
  const response = await fetch(path, {
    method, credentials: 'same-origin', cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let payload;
  try { payload = text ? JSON.parse(text) : null; }
  catch { throw new Error('O servidor retornou uma resposta inválida.'); }
  if (!response.ok) {
    const message = payload?.message ?? payload?.error;
    throw new Error(typeof message === 'string' && message.length < 200
      ? message : 'Não foi possível concluir a solicitação.');
  }
  return payload;
}
export const getNeonSession = () => request('/api/auth/get-session');
export const signInNeon = (email, password) =>
  request('/api/auth/sign-in/email', {method: 'POST', body: {email, password}});
export const signUpNeon = (name, email, password) =>
  request('/api/auth/sign-up/email', {method: 'POST', body: {name, email, password}});
export const signOutNeon = () =>
  request('/api/auth/sign-out', {method: 'POST', body: {}});
export const listNeonCustomers = (search = '') =>
  request('/api/customers?search=' + encodeURIComponent(search.trim()));
export const createNeonCustomer = input =>
  request('/api/customers', {method: 'POST', body: input});

export const listNeonEquipment = customerId =>
  request('/api/equipment?customerId='+encodeURIComponent(customerId));
export const createNeonEquipment = input =>
  request('/api/equipment',{method:'POST',body:input});
export const updateNeonEquipment = (id,input) =>
  request('/api/equipment/'+encodeURIComponent(id),{method:'PATCH',body:input});
export const deleteNeonEquipment = id =>
  request('/api/equipment/'+encodeURIComponent(id),{method:'DELETE'});
export const listNeonVisits = equipmentId =>
  request('/api/visits?equipmentId='+encodeURIComponent(equipmentId));
export const createNeonVisit = input =>
  request('/api/visits',{method:'POST',body:input});
export const listNeonReminders = () => request('/api/reminders');
export const completeNeonReminder = id =>
  request('/api/reminders/'+encodeURIComponent(id),{method:'PATCH',body:{status:'concluido'}});
