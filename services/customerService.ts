export interface CustomerAddress {
  rua: string;
  numero: string;
  bairro: string;
  cidade: string;
  cep: string;
  complemento: string;
  referencia: string;
}

export interface CustomerProfile {
  nome: string;
  whatsapp: string;
  email: string;
  endereco: CustomerAddress;
}

export interface SavedCard {
  bandeira: string;
  ultimos4: string;
}

export interface AdminCustomer {
  nome: string;
  whatsapp: string;
  email: string;
  endereco: Pick<CustomerAddress, 'bairro'>;
  total_pedidos: number;
  ultima_compra: string | null;
}

const API_URL = import.meta.env.DEV
  ? window.location.origin
  : import.meta.env.VITE_API_URL || window.location.origin;
const CUSTOMER_STORAGE_KEY = 'pratofit_cliente';
const CUSTOMER_CARD_STORAGE_KEY = 'pratofit_cartao_mascarado';
const CUSTOMER_SESSION_KEY = 'pratofit_cliente_session';
const CUSTOMER_DEVICE_KEY = 'pratofit_cliente_dispositivo_autorizado';
const ADMIN_SESSION_KEY = 'pratofit_admin_session';

const digitsOnly = (value: string) => value.replace(/\D/g, '');

export const isObviousPin = (pin: string) => pin === '1234' || pin === '4321' || /^(\d)\1{3}$/.test(pin);

const customerFrom = (value: unknown): CustomerProfile | null => {
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<CustomerProfile>;
  if (typeof record.nome !== 'string' || typeof record.whatsapp !== 'string'
    || typeof record.email !== 'string' || !record.endereco || typeof record.endereco !== 'object') return null;
  const address = record.endereco as Partial<CustomerAddress>;
  return {
    nome: record.nome,
    whatsapp: digitsOnly(record.whatsapp),
    email: record.email,
    endereco: {
      rua: address.rua ?? '',
      numero: address.numero ?? '',
      bairro: address.bairro ?? '',
      cidade: address.cidade ?? '',
      cep: address.cep ?? '',
      complemento: address.complemento ?? '',
      referencia: address.referencia ?? '',
    },
  };
};

const readResponse = async <T,>(response: Response): Promise<T> => {
  let payload: T & { error?: string };
  try {
    payload = await response.json() as T & { error?: string };
  } catch {
    throw new Error('O servidor retornou uma resposta inválida.');
  }
  if (!response.ok) throw new Error(payload.error || `A solicitação falhou (${response.status}).`);
  return payload;
};

export const loadLocalCustomer = (whatsapp?: string): CustomerProfile | null => {
  try {
    const raw = window.localStorage.getItem(CUSTOMER_STORAGE_KEY);
    if (!raw) return null;
    const customer = customerFrom(JSON.parse(raw));
    if (!customer || (whatsapp && customer.whatsapp !== digitsOnly(whatsapp))) return null;
    const authorizedRaw = window.localStorage.getItem(CUSTOMER_DEVICE_KEY);
    if (authorizedRaw) {
      const device = JSON.parse(authorizedRaw) as { whatsapp?: string; autorizado?: boolean };
      if (device.whatsapp !== customer.whatsapp || device.autorizado !== true) return null;
    } else {
      authorizeCustomerDevice(customer.whatsapp);
    }
    return customer;
  } catch (error) {
    console.error('Não foi possível carregar os dados locais do cliente:', error);
    return null;
  }
};

export const saveLocalCustomer = (profile: CustomerProfile) => {
  const safeProfile = customerFrom(profile);
  if (!safeProfile) throw new Error('Os dados do cliente estão incompletos.');
  window.localStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify(safeProfile));
  authorizeCustomerDevice(safeProfile.whatsapp);
};

export const authorizeCustomerDevice = (whatsapp: string) => {
  window.localStorage.setItem(CUSTOMER_DEVICE_KEY, JSON.stringify({
    whatsapp: digitsOnly(whatsapp),
    autorizado: true,
  }));
};

export const clearLocalCustomer = () => {
  window.localStorage.removeItem(CUSTOMER_STORAGE_KEY);
  window.localStorage.removeItem(CUSTOMER_CARD_STORAGE_KEY);
  window.localStorage.removeItem(CUSTOMER_DEVICE_KEY);
};

export const loadLocalSavedCard = (): SavedCard | null => {
  try {
    const raw = window.localStorage.getItem(CUSTOMER_CARD_STORAGE_KEY);
    if (!raw) return null;
    const card = JSON.parse(raw) as Partial<SavedCard>;
    if (typeof card.bandeira !== 'string' || typeof card.ultimos4 !== 'string' || !/^\d{4}$/.test(card.ultimos4)) {
      return null;
    }
    return { bandeira: card.bandeira, ultimos4: card.ultimos4 };
  } catch (error) {
    console.error('Não foi possível carregar o cartão mascarado:', error);
    return null;
  }
};

export const saveLocalSavedCard = (card: SavedCard | null) => {
  if (!card || !/^\d{4}$/.test(card.ultimos4)) {
    window.localStorage.removeItem(CUSTOMER_CARD_STORAGE_KEY);
    return;
  }
  window.localStorage.setItem(CUSTOMER_CARD_STORAGE_KEY, JSON.stringify({
    bandeira: card.bandeira,
    ultimos4: card.ultimos4,
  }));
};

export const getCustomerSession = (whatsapp: string): string | null => {
  try {
    const raw = window.sessionStorage.getItem(CUSTOMER_SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as { whatsapp?: string; accessToken?: string };
    if (session.whatsapp !== digitsOnly(whatsapp) || !session.accessToken) return null;
    return session.accessToken;
  } catch (error) {
    console.error('Não foi possível ler a sessão de verificação do cliente:', error);
    return null;
  }
};

export const clearCustomerSession = () => {
  window.sessionStorage.removeItem(CUSTOMER_SESSION_KEY);
};

export const requestCustomerCode = async (whatsapp: string) => {
  const response = await fetch(`${API_URL}/api/clientes/otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ whatsapp: digitsOnly(whatsapp) }),
  });
  return readResponse<{ message: string }>(response);
};

export const verifyCustomerCode = async (whatsapp: string, codigo: string) => {
  const normalizedWhatsapp = digitsOnly(whatsapp);
  const response = await fetch(`${API_URL}/api/clientes/verificar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ whatsapp: normalizedWhatsapp, codigo }),
  });
  const result = await readResponse<{ access_token: string }>(response);
  window.sessionStorage.setItem(CUSTOMER_SESSION_KEY, JSON.stringify({
    whatsapp: normalizedWhatsapp,
    accessToken: result.access_token,
  }));
  return result.access_token;
};

export const verifyCustomerPin = async (whatsapp: string, pin: string) => {
  const normalizedWhatsapp = digitsOnly(whatsapp);
  const response = await fetch(`${API_URL}/api/clientes/verificar-pin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ whatsapp: normalizedWhatsapp, pin }),
  });
  const result = await readResponse<{
    access_token: string;
    cliente: unknown;
    cartao: SavedCard | null;
  }>(response);
  const customer = customerFrom(result.cliente);
  if (!customer || customer.whatsapp !== normalizedWhatsapp) {
    throw new Error('O cadastro retornado não corresponde ao WhatsApp informado.');
  }
  window.sessionStorage.setItem(CUSTOMER_SESSION_KEY, JSON.stringify({
    whatsapp: normalizedWhatsapp,
    accessToken: result.access_token,
  }));
  authorizeCustomerDevice(normalizedWhatsapp);
  saveLocalSavedCard(result.cartao);
  return { customer, savedCard: result.cartao };
};

export const createCustomerPin = async (
  whatsapp: string,
  pin: string,
  options: { accessToken?: string | null; orderCode?: string; paymentId?: string } = {},
) => {
  const response = await fetch(`${API_URL}/api/clientes/criar-pin`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(options.accessToken ? { Authorization: `Bearer ${options.accessToken}` } : {}),
    },
    body: JSON.stringify({
      whatsapp: digitsOnly(whatsapp),
      pin,
      ...(options.orderCode ? { order_code: options.orderCode } : {}),
      ...(options.paymentId ? { payment_id: options.paymentId } : {}),
    }),
  });
  await readResponse<{ success: boolean }>(response);
};

export const requestPinReset = async (whatsapp: string) => {
  const response = await fetch(`${API_URL}/api/clientes/esqueci-pin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ whatsapp: digitsOnly(whatsapp) }),
  });
  return readResponse<{ message: string }>(response);
};

export const resetCustomerPin = async (whatsapp: string, codigo: string, novoPin: string) => {
  const normalizedWhatsapp = digitsOnly(whatsapp);
  const response = await fetch(`${API_URL}/api/clientes/redefinir-pin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ whatsapp: normalizedWhatsapp, codigo, novo_pin: novoPin }),
  });
  const result = await readResponse<{ success: boolean; access_token: string }>(response);
  window.sessionStorage.setItem(CUSTOMER_SESSION_KEY, JSON.stringify({
    whatsapp: normalizedWhatsapp,
    accessToken: result.access_token,
  }));
};

export const fetchCustomer = async (whatsapp: string, accessToken: string) => {
  const response = await fetch(`${API_URL}/api/clientes/${encodeURIComponent(digitsOnly(whatsapp))}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const record = await readResponse<unknown>(response);
  const customer = customerFrom(record);
  if (!customer) throw new Error('O cadastro retornado pelo servidor é inválido.');
  return customer;
};

export const saveCustomer = async (
  profile: CustomerProfile,
  options: { accessToken?: string | null; orderCode?: string; paymentId?: string } = {},
) => {
  const safeProfile = customerFrom(profile);
  if (!safeProfile) throw new Error('Os dados do cliente estão incompletos.');
  const response = await fetch(`${API_URL}/api/clientes/salvar`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(options.accessToken ? { Authorization: `Bearer ${options.accessToken}` } : {}),
    },
    body: JSON.stringify({
      nome: safeProfile.nome,
      whatsapp: safeProfile.whatsapp,
      email: safeProfile.email,
      endereco: safeProfile.endereco,
      ...(options.orderCode ? { order_code: options.orderCode } : {}),
      ...(options.paymentId ? { payment_id: options.paymentId } : {}),
    }),
  });
  const result = await readResponse<{ profile_updated: boolean; cartao: SavedCard | null }>(response);
  return { profileUpdated: result.profile_updated, savedCard: result.cartao };
};

export const deleteCustomer = async (whatsapp: string, accessToken: string) => {
  const response = await fetch(`${API_URL}/api/clientes/${encodeURIComponent(digitsOnly(whatsapp))}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await readResponse<{ success: boolean }>(response);
};

export const adminLogin = async (password: string) => {
  const response = await fetch(`${API_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const result = await readResponse<{ access_token: string }>(response);
  window.sessionStorage.setItem(ADMIN_SESSION_KEY, result.access_token);
  return result.access_token;
};

export const clearAdminSession = () => {
  window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
};

export const fetchAdminCustomers = async (accessToken: string) => {
  const response = await fetch(`${API_URL}/api/clientes`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const result = await readResponse<{ clientes: AdminCustomer[] }>(response);
  return result.clientes;
};
