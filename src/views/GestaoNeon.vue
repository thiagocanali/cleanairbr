<template>
  <main class="neon-preview">
    <div class="container">
      <p class="eyebrow">Homologação isolada · Neon PostgreSQL</p>
      <h1>Clean Air Gestão — Preview</h1>
      <p class="description">Fluxo experimental de autenticação e cadastro de clientes. O sistema anterior continua separado.</p>
      <div v-if="!configured" class="notice" role="status">Preview desabilitada. Nenhuma solicitação de autenticação foi realizada.</div>
      <div v-else-if="loading" role="status">Verificando sessão…</div>
      <template v-else-if="!signedIn">
        <form class="panel" @submit.prevent="submitAuth">
          <h2>{{ registering ? 'Cadastro de teste' : 'Entrar' }}</h2>
          <p v-if="registering" class="notice">Uma nova conta não ganha permissão administrativa automaticamente.</p>
          <label v-if="registering">Nome<input v-model.trim="name" required maxlength="150" autocomplete="name" /></label>
          <label>E-mail<input v-model.trim="email" type="email" required autocomplete="username" /></label>
          <label>Senha<input v-model="password" type="password" required minlength="8" autocomplete="current-password" /></label>
          <button :disabled="busy">{{ busy ? 'Validando…' : registering ? 'Cadastrar conta' : 'Entrar' }}</button>
          <button v-if="signupEnabled" type="button" class="secondary" @click="registering=!registering">
            {{ registering ? 'Já tenho conta' : 'Criar conta de teste' }}
          </button>
        </form>
      </template>
      <template v-else>
        <div class="toolbar">
          <p>Autenticado como <strong>{{ currentEmail }}</strong></p>
          <button class="secondary" :disabled="busy" @click="logout">Encerrar sessão</button>
        </div>
        <section class="panel" aria-labelledby="customers-title">
          <h2 id="customers-title">Clientes — PostgreSQL</h2>
          <form class="inline" @submit.prevent="refresh">
            <label>Filtrar por nome<input v-model.trim="search" maxlength="200" /></label>
            <button :disabled="busy">Pesquisar</button>
          </form>
          <p v-if="!customers.length">Nenhum cliente encontrado ou acesso ainda não habilitado.</p>
          <ul v-else><li v-for="customer in customers" :key="customer.id">{{ customer.full_name }}</li></ul>
          <form class="inline" @submit.prevent="saveCustomer">
            <label>Novo cliente<input v-model.trim="newCustomer" required maxlength="180" /></label>
            <button :disabled="busy">Cadastrar cliente</button>
          </form>
        </section>
        <section class="panel" aria-labelledby="equipment-title">
          <h2 id="equipment-title">Equipamentos</h2>
          <label>Cliente
            <select v-model="selectedCustomerId">
              <option value="">Selecione</option>
              <option v-for="customer in customers" :key="customer.id" :value="customer.id">{{ customer.full_name }}</option>
            </select>
          </label>
          <template v-if="selectedCustomerId">
            <ul v-if="equipments.length">
              <li v-for="item in equipments" :key="item.id">{{ item.label }} · {{ item.brand || 'Sem marca' }}</li>
            </ul>
            <p v-else>Sem equipamentos cadastrados.</p>
            <form class="inline" @submit.prevent="saveEquipment">
              <label>Identificação<input v-model.trim="newEquipment" required maxlength="200" /></label>
              <label>Marca<input v-model.trim="newEquipmentBrand" maxlength="200" /></label>
              <button :disabled="busy">Adicionar equipamento</button>
            </form>
          </template>
        </section>
        <section class="panel" aria-labelledby="visits-title">
          <h2 id="visits-title">Atendimentos</h2>
          <label>Equipamento
            <select v-model="selectedEquipmentId" :disabled="!selectedCustomerId">
              <option value="">Selecione</option>
              <option v-for="item in equipments" :key="item.id" :value="item.id">{{ item.label }}</option>
            </select>
          </label>
          <template v-if="selectedEquipmentId">
            <form @submit.prevent="saveVisit">
              <label>Tipo de atendimento
                <select v-model="newVisitType">
                  <option v-for="type in typeOptions" :key="type" :value="type">{{ type }}</option>
                </select>
              </label>
              <label>Descrição<textarea v-model.trim="newVisitDescription" rows="3" maxlength="5000" /></label>
              <label>Velocidade do ar antes (m/s)<input v-model="newVisitBefore" type="number" min="0" max="200" step="0.001" /></label>
              <label>Velocidade do ar depois (m/s)<input v-model="newVisitAfter" type="number" min="0" max="200" step="0.001" /></label>
              <label>Próximo contato<input v-model="newVisitReturnDate" type="date" /></label>
              <button :disabled="busy">Registrar atendimento</button>
            </form>
            <h3>Histórico</h3>
            <p v-if="!visits.length">Nenhum atendimento registrado.</p>
            <ul v-else><li v-for="visit in visits" :key="visit.id">
              {{ visit.service_type }} · {{ new Date(visit.performed_at).toLocaleDateString('pt-BR') }}
            </li></ul>
          </template>
        </section>
        <section class="panel" aria-labelledby="reminders-title">
          <h2 id="reminders-title">Lembretes</h2>
          <button class="secondary" :disabled="busy" @click="loadReminders">Atualizar lembretes</button>
          <p v-if="!reminders.length">Nenhum lembrete carregado.</p>
          <ul v-else><li v-for="reminder in reminders" :key="reminder.id">
            {{ reminder.customers?.full_name || 'Cliente' }} · {{ reminder.due_on }}
            <button :disabled="busy" @click="finishReminder(reminder.id)">Marcar concluído</button>
          </li></ul>
        </section>
      </template>
      <p v-if="message" class="notice" role="status">{{ message }}</p>
    </div>
  </main>
</template>
<script setup>
import { ref, onMounted, watch } from 'vue';
import {
  getNeonSession, signInNeon, signUpNeon, signOutNeon,
  listNeonCustomers, createNeonCustomer,
  listNeonEquipment, createNeonEquipment, listNeonVisits, createNeonVisit,
  listNeonReminders, completeNeonReminder,
} from '../lib/neonPreviewApi.js';
const configured = import.meta.env.VITE_NEON_PREVIEW_ENABLED === 'true';
const signupEnabled = import.meta.env.VITE_NEON_SIGNUP_ENABLED === 'true';
const loading = ref(true), busy = ref(false), signedIn = ref(false), registering = ref(false);
const name = ref(''), email = ref(''), password = ref(''), currentEmail = ref('');
const customers = ref([]), search = ref(''), newCustomer = ref(''), message = ref('');
const selectedCustomerId=ref(''),selectedEquipmentId=ref('');
const equipments=ref([]),visits=ref([]),reminders=ref([]);
const newEquipment=ref(''),newEquipmentBrand=ref('');
const newVisitType=ref('higienizacao'),newVisitDescription=ref('');
const newVisitReturnDate=ref(''),newVisitBefore=ref(''),newVisitAfter=ref('');
const typeOptions=['higienizacao','manutencao','outro'];
function clearPrivateData() {
  customers.value=[];equipments.value=[];visits.value=[];reminders.value=[];
  selectedCustomerId.value='';selectedEquipmentId.value='';
}
async function loadEquipment() {
  selectedEquipmentId.value='';visits.value=[];
  equipments.value=[];
  if(!selectedCustomerId.value)return;
  const result=await listNeonEquipment(selectedCustomerId.value);
  equipments.value=Array.isArray(result?.items)?result.items:[];
}
async function loadVisits() {
  visits.value=[];
  if(!selectedEquipmentId.value)return;
  const result=await listNeonVisits(selectedEquipmentId.value);
  visits.value=Array.isArray(result?.items)?result.items:[];
}
async function loadReminders() {
  const result=await listNeonReminders();
  reminders.value=Array.isArray(result?.items)?result.items:[];
}
watch(selectedCustomerId,async()=> {
  if(!signedIn.value)return;
  try {await loadEquipment();}catch(error){message.value=error.message;}
});
watch(selectedEquipmentId,async()=> {
  if(!signedIn.value)return;
  try {await loadVisits();}catch(error){message.value=error.message;}
});
async function saveEquipment(){
  if(!selectedCustomerId.value||!newEquipment.value.trim())return;
  busy.value=true;message.value='';
  try {
    await createNeonEquipment({customer_id:selectedCustomerId.value,
      label:newEquipment.value.trim(),brand:newEquipmentBrand.value.trim()||null});
    newEquipment.value='';newEquipmentBrand.value='';
    await loadEquipment();message.value='Equipamento cadastrado.';
  }catch(error){message.value=error.message;}finally{busy.value=false;}
}
async function saveVisit(){
  if(!selectedEquipmentId.value)return;
  const measurements=[
    {phase:'antes',value:newVisitBefore.value},
    {phase:'depois',value:newVisitAfter.value},
  ].filter(item=>item.value!=='').map(item=>({
    phase:item.phase,air_velocity_ms:Number(item.value),
  }));
  busy.value=true;message.value='';
  try{
    await createNeonVisit({
      equipment_id:selectedEquipmentId.value,
      service_type:newVisitType.value,
      description:newVisitDescription.value.trim()||null,
      next_contact_on:newVisitReturnDate.value||null,
      measurements,
    });
    newVisitDescription.value='';newVisitReturnDate.value='';
    newVisitBefore.value='';newVisitAfter.value='';
    await Promise.all([loadVisits(),loadReminders()]);
    message.value='Atendimento registrado.';
  }catch(error){message.value=error.message;}finally{busy.value=false;}
}
async function finishReminder(id){
  busy.value=true;message.value='';
  try{
    await completeNeonReminder(id);
    reminders.value=reminders.value.filter(item=>item.id!==id);
    message.value='Contato concluído.';
  }catch(error){message.value=error.message;}finally{busy.value=false;}
}

async function refresh() {
  busy.value = true;
  try {
    const result = await listNeonCustomers(search.value);
    customers.value = Array.isArray(result?.items) ? result.items : [];
  } catch (error) { customers.value = []; message.value = error.message; }
  finally { busy.value = false; }
}
async function restore() {
  if (!configured) { loading.value = false; return; }
  try {
    const result = await getNeonSession();
    signedIn.value = Boolean(result?.user?.id);
    currentEmail.value = result?.user?.email ?? '';
    if (signedIn.value) await Promise.all([refresh(),loadReminders()]);
  } catch (error) { signedIn.value = false; message.value = error.message; }
  finally { loading.value = false; }
}
onMounted(restore);
async function submitAuth() {
  busy.value = true; message.value = '';
  try {
    if (registering) {
      if (!signupEnabled) throw new Error('Cadastro indisponível.');
      await signUpNeon(name.value, email.value, password.value);
    } else await signInNeon(email.value, password.value);
    password.value = ''; registering.value = false;
    const session = await getNeonSession();
    signedIn.value = Boolean(session?.user?.id);
    if (!signedIn.value) throw new Error('O servidor não confirmou a sessão.');
    currentEmail.value = session.user.email ?? '';
    await Promise.all([refresh(),loadReminders()]);
  } catch (error) { message.value = error.message; password.value = ''; }
  finally { busy.value = false; }
}
async function logout() {
  busy.value = true;
  try { await signOutNeon(); }
  catch (error) { message.value = error.message; }
  finally {
    signedIn.value = false; currentEmail.value = ''; clearPrivateData();
    password.value = ''; busy.value = false;
  }
}
async function saveCustomer() {
  if (!newCustomer.value) return;
  busy.value = true; message.value = '';
  try {
    await createNeonCustomer({full_name: newCustomer.value.trim(), contact_consent: false});
    newCustomer.value = ''; message.value = 'Cliente de homologação cadastrado.';
    await Promise.all([refresh(),loadReminders()]);
  } catch (error) { message.value = error.message; }
  finally { busy.value = false; }
}
</script>
<style scoped>
.neon-preview{background:#edf4f6;color:#15394a;min-height:80vh;padding:3rem 1rem}
.container{max-width:840px;margin:auto}.eyebrow{text-transform:uppercase;font-weight:700;color:#087e9b;letter-spacing:.1em}
.description{line-height:1.6}.panel{background:white;border:1px solid #d1e3e9;border-radius:14px;padding:24px;margin:22px 0;max-width:100%}
label{display:grid;gap:6px;margin:12px 0;font-weight:600}
input,select,textarea{padding:11px;border:1px solid #b9d1db;border-radius:6px;font:inherit;max-width:100%}
button{background:#087e9b;border:0;color:white;border-radius:6px;padding:11px 16px;margin:8px 8px 8px 0;cursor:pointer}
button:disabled{opacity:.65;cursor:wait}.secondary{background:#dce8ed;color:#15394a}
.notice{padding:12px;background:#fff7dd;border-radius:8px;overflow-wrap:anywhere}
.toolbar{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.inline{display:flex;align-items:end;gap:12px;flex-wrap:wrap}
</style>
