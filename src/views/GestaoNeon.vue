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
      </template>
      <p v-if="message" class="notice" role="status">{{ message }}</p>
    </div>
  </main>
</template>
<script setup>
import { ref, onMounted } from 'vue';
import {
  getNeonSession, signInNeon, signUpNeon, signOutNeon,
  listNeonCustomers, createNeonCustomer,
} from '../lib/neonPreviewApi.js';
const configured = import.meta.env.VITE_NEON_PREVIEW_ENABLED === 'true';
const signupEnabled = import.meta.env.VITE_NEON_SIGNUP_ENABLED === 'true';
const loading = ref(true), busy = ref(false), signedIn = ref(false), registering = ref(false);
const name = ref(''), email = ref(''), password = ref(''), currentEmail = ref('');
const customers = ref([]), search = ref(''), newCustomer = ref(''), message = ref('');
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
    if (signedIn.value) await refresh();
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
    await refresh();
  } catch (error) { message.value = error.message; password.value = ''; }
  finally { busy.value = false; }
}
async function logout() {
  busy.value = true;
  try { await signOutNeon(); }
  catch (error) { message.value = error.message; }
  finally {
    signedIn.value = false; currentEmail.value = ''; customers.value = [];
    password.value = ''; busy.value = false;
  }
}
async function saveCustomer() {
  if (!newCustomer.value) return;
  busy.value = true; message.value = '';
  try {
    await createNeonCustomer({full_name: newCustomer.value.trim(), contact_consent: false});
    newCustomer.value = ''; message.value = 'Cliente de homologação cadastrado.';
    await refresh();
  } catch (error) { message.value = error.message; }
  finally { busy.value = false; }
}
</script>
<style scoped>
.neon-preview{background:#edf4f6;color:#15394a;min-height:80vh;padding:3rem 1rem}
.container{max-width:840px;margin:auto}.eyebrow{text-transform:uppercase;font-weight:700;color:#087e9b;letter-spacing:.1em}
.description{line-height:1.6}.panel{background:white;border:1px solid #d1e3e9;border-radius:14px;padding:24px;margin:22px 0;max-width:100%}
label{display:grid;gap:6px;margin:12px 0;font-weight:600}
input{padding:11px;border:1px solid #b9d1db;border-radius:6px;font:inherit;max-width:100%}
button{background:#087e9b;border:0;color:white;border-radius:6px;padding:11px 16px;margin:8px 8px 8px 0;cursor:pointer}
button:disabled{opacity:.65;cursor:wait}.secondary{background:#dce8ed;color:#15394a}
.notice{padding:12px;background:#fff7dd;border-radius:8px;overflow-wrap:anywhere}
.toolbar{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.inline{display:flex;align-items:end;gap:12px;flex-wrap:wrap}
</style>
