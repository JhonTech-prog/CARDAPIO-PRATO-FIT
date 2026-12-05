import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import axios from 'axios';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { ifoodService } from './ifoodService.js';
import { Ingredient, Recipe, StockMovement } from './ingredientModels.js';
import { ingredientService } from './ingredientService.js';

const SERVER_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ENV_PATH = path.join(SERVER_DIRECTORY, '.env');
const ROOT_ENV_PATH = path.join(SERVER_DIRECTORY, '..', '.env');
const hasMercadoPagoAccessToken = () => {
  const token = process.env.MP_ACCESS_TOKEN?.trim();
  return Boolean(token && !token.startsWith('[COLOQUE_'));
};

dotenv.config({ path: SERVER_ENV_PATH });
for (const name of ['MONGO_URI', 'ADMIN_PASSWORD']) {
  const value = process.env[name]?.trim();
  if (!value || value.startsWith('[')) delete process.env[name];
}
if (!hasMercadoPagoAccessToken()) delete process.env.MP_ACCESS_TOKEN;
dotenv.config({ path: ROOT_ENV_PATH });

const adminPassword = process.env.ADMIN_PASSWORD?.trim();
if (!adminPassword || adminPassword.startsWith('[') || adminPassword.length < 6) {
  console.error('ADMIN_PASSWORD não configurado em server/.env - coloque uma senha de 6 caracteres ou mais');
}

const configuredAdminSessionSecret = process.env.ADMIN_SESSION_SECRET?.trim();
const adminSessionSecret = configuredAdminSessionSecret
  && !configuredAdminSessionSecret.startsWith('[')
  && configuredAdminSessionSecret.length >= 32
  ? configuredAdminSessionSecret
  : crypto.randomBytes(32).toString('hex');
if (adminSessionSecret !== configuredAdminSessionSecret) {
  console.warn('ADMIN_SESSION_SECRET gerado automaticamente para esta sessão');
}

const app = express();
const PORT = process.env.PORT || 3001;

// Middlewares
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Conexão MongoDB
const MONGO_URI = process.env.MONGO_URI?.trim();
if (!MONGO_URI) {
  console.error('MONGO_URI não configurado em server/.env nem em .env');
} else {
  mongoose.connect(MONGO_URI, { dbName: 'pratofit' })
    .then(() => console.log('✅ Conectado ao MongoDB'))
    .catch(err => console.error('❌ Erro ao conectar ao MongoDB:', err));
}

// Schema do Produto
const productSchema = new mongoose.Schema({
  productId: { type: String, required: true, unique: true },
  title: String,
  stock: { type: Number, default: 0 },
  lastUpdated: { type: Date, default: Date.now }
});

const Product = mongoose.model('Product', productSchema);

const orderSchema = new mongoose.Schema({
  orderCode: { type: String, required: true, unique: true },
  code: { type: String, default: '', match: /^(?:|[0-9]{4})$/ },
  receiptToken: { type: String, required: true, unique: true },
  createdAt: { type: Date, default: Date.now },
  status: { type: String, default: 'aguardando_pagamento' },
  customerName: String,
  customerWhatsapp: String,
  customerPhone: String,
  customerEmail: String,
  customerAddress: String,
  fulfillmentType: String,
  cep: String,
  address: String,
  number: String,
  neighborhood: String,
  city: String,
  complement: String,
  reference: String,
  pickupTime: String,
  selectedKitName: String,
  selectedKitPrice: Number,
  deliveryFee: Number,
  totalPrice: Number,
  total: Number,
  paymentMethod: String,
  observation: String,
  lowStockWarning: Boolean,
  orderAlert: String,
  reservationId: String,
  reservationExpiresAt: String,
  items: [{
    title: String,
    quantity: Number,
    price: { type: Number, default: 0 },
    complements: { type: [mongoose.Schema.Types.Mixed], default: [] },
    details: String,
  }]
});

const Order = mongoose.model('Order', orderSchema);

const openOrderCodeSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },
  orderId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
}, { collection: 'open_order_codes' });

const OpenOrderCode = mongoose.model('OpenOrderCode', openOrderCodeSchema);

const menuEntrySchema = new mongoose.Schema({
  id: { type: String, required: true },
  title: { type: String, required: true },
  description: { type: String, default: '' },
  price: { type: Number, default: 0 },
  imageUrl: { type: String, default: '' },
  category: { type: String, default: '' },
  categories: { type: [String], default: undefined },
  complements: { type: [mongoose.Schema.Types.Mixed], default: [] },
  isActive: Boolean,
  available: { type: Boolean, default: true },
  isFeatured: Boolean,
  discountPrice: Number,
  externalProductId: String,
  serving: String,
  originalPrice: Number,
  tags: { type: [String], default: [] },
  stock: Number,
}, { _id: false, strict: false });

const highlightEntrySchema = new mongoose.Schema({
  id: { type: String, required: true },
  itemId: String,
  menuItemId: String,
  titulo: { type: String, default: '' },
  subtitulo: { type: String, default: '' },
  precoNormal: { type: Number, default: null },
  precoDesconto: { type: Number, default: null },
  ativo: { type: Boolean, default: false },
  ordem: Number,
  foto: String,
  usarFotoPrato: Boolean,
}, { _id: false, strict: false });

const adminCatalogSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  menuItems: { type: [menuEntrySchema], default: [] },
  excludedMenuIds: { type: [String], default: [] },
  menuInitialized: { type: Boolean, default: false },
  highlights: { type: [highlightEntrySchema], default: [] },
  highlightsInitialized: { type: Boolean, default: false },
  updatedAt: { type: Date, default: Date.now },
}, { collection: 'admin_catalog' });

const AdminCatalog = mongoose.model('AdminCatalog', adminCatalogSchema);

const customerSchema = new mongoose.Schema({
  nome: { type: String, required: true, trim: true },
  whatsapp: { type: String, required: true, unique: true, index: true },
  email: { type: String, required: true, trim: true, lowercase: true },
  endereco: {
    rua: { type: String, default: '' },
    numero: { type: String, default: '' },
    bairro: { type: String, default: '' },
    cidade: { type: String, default: '' },
    cep: { type: String, default: '' },
    complemento: { type: String, default: '' },
    referencia: { type: String, default: '' },
  },
  data_cadastro: { type: Date, default: Date.now },
  ultima_compra: { type: Date, default: null },
  total_pedidos: { type: Number, default: 0 },
  pedidos_processados: { type: [String], default: [], select: false },
  pin_hash: { type: String, select: false },
  pin_setup_order_code: { type: String, select: false },
  cartao_bandeira: { type: String, default: '' },
  cartao_ultimos4: { type: String, default: '' },
}, { collection: 'clientes' });

const Customer = mongoose.model('Cliente', customerSchema);

const MERCADO_PAGO_API = 'https://api.mercadopago.com/v1/payments';
const MP_ACCESS_TOKEN_CONFIG_ERROR =
  'MP_ACCESS_TOKEN não configurado em server/.env - verifique se o arquivo server/.env existe e tem MP_ACCESS_TOKEN=TEST-...';

const getMercadoPagoToken = () => {
  const token = process.env.MP_ACCESS_TOKEN?.trim();
  if (!token || token.startsWith('[COLOQUE_')) {
    console.error(MP_ACCESS_TOKEN_CONFIG_ERROR);
    const error = new Error('Pagamento temporariamente indisponível. Confira as credenciais do Mercado Pago no backend.');
    error.statusCode = 503;
    throw error;
  }
  return token;
};

const normalizeMercadoPagoStatus = (status) => {
  if (status === 'approved') return 'approved';
  if (status === 'rejected' || status === 'cancelled' || status === 'refunded') return 'rejected';
  return 'pending';
};

const requestMercadoPago = async (method, body, idempotencyKey, endpoint = '') => {
  const response = await fetch(`${MERCADO_PAGO_API}${endpoint}`, {
    method: method || 'POST',
    headers: {
      Authorization: `Bearer ${getMercadoPagoToken()}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('O Mercado Pago retornou uma resposta inválida.');
  }

  if (!response.ok) {
    const error = new Error(result.message || 'Não foi possível criar o pagamento.');
    error.statusCode = response.status >= 400 && response.status < 500 ? 400 : 502;
    throw error;
  }

  return result;
};

const validatePaymentRequest = async (pedido, total, cliente) => {
  if (!pedido || typeof pedido !== 'object' || !mongoose.isValidObjectId(pedido.orderId)) {
    const error = new Error('Pedido inválido para pagamento.');
    error.statusCode = 400;
    throw error;
  }

  const amount = Number(total);
  if (!Number.isFinite(amount) || amount <= 0) {
    const error = new Error('Valor de pagamento inválido.');
    error.statusCode = 400;
    throw error;
  }

  if (!cliente || typeof cliente.nome !== 'string' || typeof cliente.email !== 'string') {
    const error = new Error('Dados do cliente incompletos.');
    error.statusCode = 400;
    throw error;
  }

  const email = cliente.email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const error = new Error('E-mail do cliente inválido.');
    error.statusCode = 400;
    throw error;
  }

  const order = await Order.findById(pedido.orderId);
  if (!order) {
    const error = new Error('Pedido não encontrado.');
    error.statusCode = 404;
    throw error;
  }

  if (Math.abs(Number(order.totalPrice) - amount) > 0.01) {
    const error = new Error('O total informado não corresponde ao pedido.');
    error.statusCode = 400;
    throw error;
  }

  return { order, amount, email, name: cliente.nome.trim() };
};

const normalizeCustomerWhatsapp = (value) => String(value ?? '').replace(/\D/g, '');
const otpChallenges = new Map();
const otpRequestTimes = new Map();
const pinResetChallenges = new Map();
const pinResetRequestTimes = new Map();
const pinLoginAttempts = new Map();
const adminLoginAttempts = new Map();
const CUSTOMER_OTP_TTL_MS = 10 * 60 * 1000;
const CUSTOMER_OTP_COOLDOWN_MS = 60 * 1000;
const PIN_ATTEMPT_WINDOW_MS = 5 * 60 * 1000;
const PIN_LOCKOUT_MS = 5 * 60 * 1000;
const PIN_MAX_ATTEMPTS = 3;
const PIN_HASH_ROUNDS = 12;
const DUMMY_PIN_HASH = bcrypt.hashSync(String(crypto.randomInt(100000000, 1000000000)), PIN_HASH_ROUNDS);
const hasSecureSecret = (secret) => Boolean(secret && !secret.startsWith('[') && secret.length >= 32);

const signSessionToken = (claims, secret) => {
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
};

const verifySessionToken = (token, secret, expectedRole) => {
  if (!token || !hasSecureSecret(secret)) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expectedSignature = crypto.createHmac('sha256', secret).update(payload).digest();
  let actualSignature;
  try {
    actualSignature = Buffer.from(signature, 'base64url');
  } catch {
    return null;
  }
  if (actualSignature.length !== expectedSignature.length
    || !crypto.timingSafeEqual(actualSignature, expectedSignature)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (claims.role !== expectedRole || !claims.sub || claims.exp <= Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
};

const bearerToken = (req) => {
  const authorization = req.get('authorization') || '';
  return authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
};

const getCustomerSession = (req) => verifySessionToken(
  bearerToken(req),
  process.env.CUSTOMER_AUTH_SECRET?.trim(),
  'customer',
);

const getAdminSession = (req) => verifySessionToken(
  bearerToken(req),
  adminSessionSecret,
  'admin',
);

const sendCustomerOtpEmail = async (email, code) => {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.CUSTOMER_OTP_FROM_EMAIL?.trim();
  if (!apiKey || apiKey.startsWith('[') || !from || from.startsWith('[')) {
    const error = new Error('Verificação por e-mail indisponível. Configure RESEND_API_KEY e CUSTOMER_OTP_FROM_EMAIL no server/.env.');
    error.statusCode = 503;
    throw error;
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: 'Código de verificação PratoFIT',
      text: `Seu código de verificação PratoFIT é ${code}. Ele expira em 10 minutos.`,
    }),
  });
  if (!response.ok) {
    const error = new Error('Não foi possível enviar o código de verificação.');
    error.statusCode = 502;
    throw error;
  }
};

const customerAddressFrom = (value) => {
  const address = value && typeof value === 'object' ? value : {};
  const field = (name, maxLength = 120) => typeof address[name] === 'string'
    ? address[name].trim().slice(0, maxLength)
    : '';
  return {
    rua: field('rua'),
    numero: field('numero', 30),
    bairro: field('bairro'),
    cidade: field('cidade'),
    cep: field('cep', 12),
    complemento: field('complemento'),
    referencia: field('referencia'),
  };
};

const customerForResponse = (customer) => ({
  nome: customer.nome,
  whatsapp: customer.whatsapp,
  email: customer.email,
  endereco: customerAddressFrom(customer.endereco),
  cartao: /^\d{4}$/.test(customer.cartao_ultimos4 || '')
    ? { bandeira: customer.cartao_bandeira || '', ultimos4: customer.cartao_ultimos4 }
    : null,
});

// Login administrativo: o segredo permanece no backend e o token tem validade limitada.
app.post('/api/admin/login', (req, res) => {
  if (!adminPassword || adminPassword.startsWith('[') || adminPassword.length < 6) {
    return res.status(503).json({ error: 'A autenticação administrativa não está configurada no servidor.' });
  }

  const now = Date.now();
  const attemptWindow = adminLoginAttempts.get(req.ip);
  if (attemptWindow && now - attemptWindow.startedAt < 10 * 60 * 1000 && attemptWindow.count >= 10) {
    return res.status(429).json({ error: 'Muitas tentativas de acesso. Aguarde alguns minutos.' });
  }

  const submittedPassword = typeof req.body?.password === 'string' ? req.body.password : '';
  const expectedBuffer = Buffer.from(adminPassword);
  const submittedBuffer = Buffer.from(submittedPassword);
  if (expectedBuffer.length !== submittedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, submittedBuffer)) {
    const currentWindow = attemptWindow && now - attemptWindow.startedAt < 10 * 60 * 1000
      ? attemptWindow
      : { startedAt: now, count: 0 };
    currentWindow.count += 1;
    adminLoginAttempts.set(req.ip, currentWindow);
    return res.status(401).json({ error: 'Senha administrativa inválida.' });
  }
  adminLoginAttempts.delete(req.ip);

  const token = signSessionToken({
    sub: 'admin',
    role: 'admin',
    exp: Date.now() + 8 * 60 * 60 * 1000,
  }, adminSessionSecret);
  res.json({ access_token: token });
});

app.get('/api/menu', async (req, res) => {
  try {
    const catalog = await AdminCatalog.findOne({ key: 'main' }).lean();
    return res.json({
      success: true,
      initialized: catalog?.menuInitialized === true,
      items: catalog?.menuItems || [],
      excludedMenuIds: catalog?.excludedMenuIds || [],
    });
  } catch (error) {
    console.error('Erro ao carregar cardápio compartilhado:', error);
    return res.status(500).json({ error: 'Não foi possível carregar o cardápio compartilhado.' });
  }
});

app.post('/api/admin/menu', async (req, res) => {
  if (!getAdminSession(req)) {
    return res.status(401).json({ error: 'Sessão administrativa inválida ou expirada.' });
  }
  const { items, excludedMenuIds } = req.body || {};
  if (!Array.isArray(items) || items.length > 1000
    || !Array.isArray(excludedMenuIds)
    || items.some((item) => !item || typeof item !== 'object' || Array.isArray(item)
      || typeof item.id !== 'string' || !item.id.trim()
      || typeof item.title !== 'string' || !item.title.trim()
      || !Number.isFinite(Number(item.price)) || Number(item.price) < 0)) {
    return res.status(400).json({ error: 'O cardápio enviado contém dados inválidos.' });
  }
  const ids = items.map((item) => item.id.trim());
  if (new Set(ids).size !== ids.length
    || excludedMenuIds.some((id) => typeof id !== 'string' || !id.trim())) {
    return res.status(400).json({ error: 'Os identificadores do cardápio são inválidos ou duplicados.' });
  }

  try {
    const catalog = await AdminCatalog.findOneAndUpdate(
      { key: 'main' },
      {
        $set: {
          menuItems: items,
          excludedMenuIds: [...new Set(excludedMenuIds.map((id) => id.trim()))],
          menuInitialized: true,
          updatedAt: new Date(),
        },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    return res.json({ success: true, count: catalog.menuItems.length });
  } catch (error) {
    console.error('Erro ao salvar cardápio compartilhado:', error);
    return res.status(500).json({ error: 'Não foi possível sincronizar o cardápio com o servidor.' });
  }
});

app.get('/api/highlights', async (req, res) => {
  try {
    const catalog = await AdminCatalog.findOne({ key: 'main' }).lean();
    return res.json({
      success: true,
      initialized: catalog?.highlightsInitialized === true,
      highlights: catalog?.highlights || [],
    });
  } catch (error) {
    console.error('Erro ao carregar destaques compartilhados:', error);
    return res.status(500).json({ error: 'Não foi possível carregar os destaques compartilhados.' });
  }
});

app.post('/api/admin/highlights', async (req, res) => {
  if (!getAdminSession(req)) {
    return res.status(401).json({ error: 'Sessão administrativa inválida ou expirada.' });
  }
  const { highlights } = req.body || {};
  if (!Array.isArray(highlights) || highlights.length > 8
    || highlights.some((highlight) => !highlight || typeof highlight !== 'object' || Array.isArray(highlight)
      || typeof highlight.id !== 'string' || !highlight.id.trim()
      || typeof highlight.menuItemId !== 'string')) {
    return res.status(400).json({ error: 'A lista de destaques enviada é inválida.' });
  }
  const ids = highlights.map((highlight) => highlight.id.trim());
  if (new Set(ids).size !== ids.length) {
    return res.status(400).json({ error: 'Os identificadores dos destaques são duplicados.' });
  }

  try {
    await AdminCatalog.findOneAndUpdate(
      { key: 'main' },
      {
        $set: {
          highlights,
          highlightsInitialized: true,
          updatedAt: new Date(),
        },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    return res.json({ success: true, count: highlights.length });
  } catch (error) {
    console.error('Erro ao salvar destaques compartilhados:', error);
    return res.status(500).json({ error: 'Não foi possível sincronizar os destaques com o servidor.' });
  }
});

// Envia código somente ao e-mail já cadastrado; a resposta não confirma se o WhatsApp existe.
app.post('/api/clientes/otp', async (req, res) => {
  const whatsapp = normalizeCustomerWhatsapp(req.body?.whatsapp);
  if (!/^\d{10,13}$/.test(whatsapp)) {
    return res.status(400).json({ error: 'Informe um WhatsApp válido.' });
  }
  const authSecret = process.env.CUSTOMER_AUTH_SECRET?.trim();
  const emailApiKey = process.env.RESEND_API_KEY?.trim();
  const emailFrom = process.env.CUSTOMER_OTP_FROM_EMAIL?.trim();
  if (!hasSecureSecret(authSecret) || !emailApiKey || emailApiKey.startsWith('[')
    || !emailFrom || emailFrom.startsWith('[')) {
    return res.status(503).json({ error: 'Verificação por e-mail não configurada no servidor.' });
  }

  const previousRequest = otpRequestTimes.get(whatsapp) || 0;
  if (Date.now() - previousRequest < CUSTOMER_OTP_COOLDOWN_MS) {
    return res.status(429).json({ error: 'Aguarde um minuto antes de solicitar outro código.' });
  }
  otpRequestTimes.set(whatsapp, Date.now());

  try {
    const customer = await Customer.findOne({ whatsapp }).select('email');
    if (customer?.email) {
      const code = String(crypto.randomInt(100000, 1000000));
      const codeHash = crypto.createHmac('sha256', authSecret).update(`${whatsapp}:${code}`).digest('hex');
      otpChallenges.set(whatsapp, { codeHash, expiresAt: Date.now() + CUSTOMER_OTP_TTL_MS, attempts: 0 });
      await sendCustomerOtpEmail(customer.email, code);
    }
    res.status(202).json({ message: 'Se houver cadastro para esse WhatsApp, enviaremos um código ao e-mail cadastrado.' });
  } catch (error) {
    otpChallenges.delete(whatsapp);
    otpRequestTimes.delete(whatsapp);
    console.error('Falha ao iniciar verificação de cliente:', error.message);
    res.status(502).json({ error: 'Não foi possível enviar o código agora. Tente novamente.' });
  }
});

app.post('/api/clientes/verificar', (req, res) => {
  const whatsapp = normalizeCustomerWhatsapp(req.body?.whatsapp);
  const code = typeof req.body?.codigo === 'string' ? req.body.codigo.trim() : '';
  const challenge = otpChallenges.get(whatsapp);
  if (!/^\d{10,13}$/.test(whatsapp) || !challenge || challenge.expiresAt < Date.now() || challenge.attempts >= 5) {
    otpChallenges.delete(whatsapp);
    return res.status(401).json({ error: 'Código inválido ou expirado. Solicite um novo código.' });
  }

  const secret = process.env.CUSTOMER_AUTH_SECRET?.trim();
  if (!hasSecureSecret(secret)) {
    otpChallenges.delete(whatsapp);
    return res.status(503).json({ error: 'A verificação de cliente não está configurada no servidor.' });
  }
  const submittedHash = crypto.createHmac('sha256', secret).update(`${whatsapp}:${code}`).digest();
  const expectedHash = Buffer.from(challenge.codeHash, 'hex');
  if (submittedHash.length !== expectedHash.length || !crypto.timingSafeEqual(submittedHash, expectedHash)) {
    challenge.attempts += 1;
    if (challenge.attempts >= 5) otpChallenges.delete(whatsapp);
    return res.status(401).json({ error: 'Código inválido ou expirado. Solicite um novo código.' });
  }

  otpChallenges.delete(whatsapp);
  const accessToken = signSessionToken({
    sub: whatsapp,
    role: 'customer',
    exp: Date.now() + 30 * 60 * 1000,
  }, secret);
  res.json({ access_token: accessToken });
});

app.post('/api/clientes/verificar-pin', async (req, res) => {
  const whatsapp = normalizeCustomerWhatsapp(req.body?.whatsapp);
  const pin = typeof req.body?.pin === 'string' ? req.body.pin : '';
  if (!/^\d{10,13}$/.test(whatsapp) || !/^\d{4}$/.test(pin)) {
    return res.status(400).json({ error: 'Informe o WhatsApp e um PIN de 4 dígitos.' });
  }
  const secret = process.env.CUSTOMER_AUTH_SECRET?.trim();
  if (!hasSecureSecret(secret)) {
    return res.status(503).json({ error: 'A verificação de cliente não está configurada no servidor.' });
  }

  const now = Date.now();
  const attempts = pinLoginAttempts.get(whatsapp);
  if (attempts?.blockedUntil > now) {
    return res.status(429).json({ error: 'Muitas tentativas. Tente novamente em 5 minutos ou clique em Esqueci meu PIN.' });
  }
  if (attempts?.blockedUntil && attempts.blockedUntil <= now) pinLoginAttempts.delete(whatsapp);

  try {
    const customer = await Customer.findOne({ whatsapp }).select('+pin_hash');
    const pinMatches = await bcrypt.compare(pin, customer?.pin_hash || DUMMY_PIN_HASH);
    if (!customer || !customer.pin_hash || !pinMatches) {
      const current = pinLoginAttempts.get(whatsapp);
      const windowState = current && now - current.startedAt < PIN_ATTEMPT_WINDOW_MS
        ? current
        : { startedAt: now, count: 0, blockedUntil: 0 };
      windowState.count += 1;
      if (windowState.count >= PIN_MAX_ATTEMPTS) {
        windowState.blockedUntil = now + PIN_LOCKOUT_MS;
        pinLoginAttempts.set(whatsapp, windowState);
        return res.status(429).json({ error: 'Muitas tentativas. Tente novamente em 5 minutos ou clique em Esqueci meu PIN.' });
      }
      pinLoginAttempts.set(whatsapp, windowState);
      return res.status(401).json({ error: 'WhatsApp ou PIN inválido.' });
    }

    pinLoginAttempts.delete(whatsapp);
    const accessToken = signSessionToken({
      sub: whatsapp,
      role: 'customer',
      exp: Date.now() + 60 * 60 * 1000,
    }, secret);
    res.json({ access_token: accessToken, cliente: customerForResponse(customer) });
  } catch (error) {
    console.error('Erro ao verificar PIN do cliente:', error.message);
    res.status(500).json({ error: 'Não foi possível verificar o PIN agora.' });
  }
});

app.post('/api/clientes/esqueci-pin', async (req, res) => {
  const whatsapp = normalizeCustomerWhatsapp(req.body?.whatsapp);
  if (!/^\d{10,13}$/.test(whatsapp)) {
    return res.status(400).json({ error: 'Informe um WhatsApp válido.' });
  }
  const secret = process.env.CUSTOMER_AUTH_SECRET?.trim();
  if (!hasSecureSecret(secret)) {
    return res.status(503).json({ error: 'A recuperação de PIN não está configurada no servidor.' });
  }
  const previousRequest = pinResetRequestTimes.get(whatsapp) || 0;
  if (Date.now() - previousRequest < CUSTOMER_OTP_COOLDOWN_MS) {
    return res.status(429).json({ error: 'Aguarde um minuto antes de solicitar outro código.' });
  }
  pinResetRequestTimes.set(whatsapp, Date.now());
  try {
    const customer = await Customer.findOne({ whatsapp }).select('email');
    if (customer?.email) {
      const code = String(crypto.randomInt(100000, 1000000));
      const codeHash = crypto.createHmac('sha256', secret).update(`${whatsapp}:${code}`).digest('hex');
      pinResetChallenges.set(whatsapp, {
        codeHash,
        expiresAt: Date.now() + CUSTOMER_OTP_TTL_MS,
        attempts: 0,
      });
      await sendCustomerOtpEmail(customer.email, code);
    }
    res.status(202).json({
      message: 'Se houver cadastro para esse WhatsApp, enviaremos um código ao e-mail cadastrado.',
    });
  } catch (error) {
    pinResetChallenges.delete(whatsapp);
    pinResetRequestTimes.delete(whatsapp);
    console.error('Falha ao iniciar recuperação do PIN:', error.message);
    res.status(502).json({ error: 'Não foi possível enviar o código agora. Tente novamente.' });
  }
});

app.post('/api/clientes/redefinir-pin', async (req, res) => {
  const whatsapp = normalizeCustomerWhatsapp(req.body?.whatsapp);
  const code = typeof req.body?.codigo === 'string' ? req.body.codigo.trim() : '';
  const newPin = typeof req.body?.novo_pin === 'string' ? req.body.novo_pin : '';
  if (!/^\d{10,13}$/.test(whatsapp) || !/^\d{6}$/.test(code) || !/^\d{4}$/.test(newPin)) {
    return res.status(400).json({ error: 'WhatsApp, código e novo PIN são obrigatórios.' });
  }

  const challenge = pinResetChallenges.get(whatsapp);
  if (!challenge || challenge.expiresAt < Date.now() || challenge.attempts >= 5) {
    pinResetChallenges.delete(whatsapp);
    return res.status(401).json({ error: 'Código inválido ou expirado. Solicite um novo código.' });
  }
  const secret = process.env.CUSTOMER_AUTH_SECRET?.trim();
  if (!hasSecureSecret(secret)) {
    pinResetChallenges.delete(whatsapp);
    return res.status(503).json({ error: 'A recuperação de PIN não está configurada no servidor.' });
  }
  const submittedHash = crypto.createHmac('sha256', secret).update(`${whatsapp}:${code}`).digest();
  const expectedHash = Buffer.from(challenge.codeHash, 'hex');
  if (submittedHash.length !== expectedHash.length || !crypto.timingSafeEqual(submittedHash, expectedHash)) {
    challenge.attempts += 1;
    if (challenge.attempts >= 5) pinResetChallenges.delete(whatsapp);
    return res.status(401).json({ error: 'Código inválido ou expirado. Solicite um novo código.' });
  }

  try {
    const pinHash = await bcrypt.hash(newPin, PIN_HASH_ROUNDS);
    const update = await Customer.updateOne(
      { whatsapp },
      { $set: { pin_hash: pinHash }, $unset: { pin_setup_order_code: 1 } },
    );
    if (update.matchedCount === 0) {
      pinResetChallenges.delete(whatsapp);
      return res.status(401).json({ error: 'Código inválido ou expirado. Solicite um novo código.' });
    }
    pinResetChallenges.delete(whatsapp);
    pinResetRequestTimes.delete(whatsapp);
    pinLoginAttempts.delete(whatsapp);
    const accessToken = signSessionToken({
      sub: whatsapp,
      role: 'customer',
      exp: Date.now() + 60 * 60 * 1000,
    }, secret);
    res.json({ success: true, access_token: accessToken });
  } catch (error) {
    console.error('Erro ao redefinir PIN do cliente:', error.message);
    res.status(500).json({ error: 'Não foi possível redefinir o PIN agora.' });
  }
});

app.get('/api/clientes/:whatsapp', async (req, res) => {
  const whatsapp = normalizeCustomerWhatsapp(req.params.whatsapp);
  const session = getCustomerSession(req);
  if (!session || session.sub !== whatsapp) {
    return res.status(401).json({ error: 'Entre com seu PIN para acessar os dados salvos.' });
  }

  try {
    const customer = await Customer.findOne({ whatsapp }).select('-pedidos_processados -pin_hash -pin_setup_order_code').lean();
    if (!customer) return res.status(404).json({ error: 'Cliente não encontrado.' });
    res.json(customerForResponse(customer));
  } catch (error) {
    console.error('Erro ao buscar cadastro do cliente:', error.message);
    res.status(500).json({ error: 'Não foi possível buscar os dados do cliente.' });
  }
});

app.post('/api/clientes/criar-pin', async (req, res) => {
  const whatsapp = normalizeCustomerWhatsapp(req.body?.whatsapp);
  const pin = typeof req.body?.pin === 'string' ? req.body.pin : '';
  const orderCode = typeof req.body?.order_code === 'string' ? req.body.order_code.trim() : '';
  const paymentId = typeof req.body?.payment_id === 'string' ? req.body.payment_id.trim() : '';
  if (!/^\d{10,13}$/.test(whatsapp) || !/^\d{4}$/.test(pin)) {
    return res.status(400).json({ error: 'Informe o WhatsApp e um PIN de 4 dígitos.' });
  }
  const sessionSecret = process.env.CUSTOMER_AUTH_SECRET?.trim();
  if (!hasSecureSecret(sessionSecret)) {
    return res.status(503).json({ error: 'A criação de PIN não está configurada no servidor.' });
  }

  const session = getCustomerSession(req);
  if (session && session.sub !== whatsapp) {
    return res.status(403).json({ error: 'A sessão verificada não corresponde a este WhatsApp.' });
  }

  try {
    const customer = await Customer.findOne({ whatsapp }).select('+pin_hash +pin_setup_order_code');
    if (!customer) return res.status(401).json({ error: 'Não foi possível validar o cadastro para criar o PIN.' });

    if (!session) {
      if (customer.pin_hash || !orderCode || !/^\d+$/.test(paymentId)
        || customer.pin_setup_order_code !== orderCode) {
        return res.status(401).json({ error: 'Verifique o WhatsApp ou conclua o primeiro pagamento aprovado para criar o PIN.' });
      }

      const order = await Order.findOne({ orderCode, customerWhatsapp: whatsapp });
      if (!order) return res.status(403).json({ error: 'Não foi possível validar o pedido para criar o PIN.' });
      const payment = await requestMercadoPago('GET', null, null, `/${encodeURIComponent(paymentId)}`);
      const paymentMatchesOrder = payment.status === 'approved'
        && payment.external_reference === orderCode
        && String(payment.metadata?.order_id ?? '') === String(order._id)
        && Math.abs(Number(payment.transaction_amount) - Number(order.totalPrice)) <= 0.01;
      if (!paymentMatchesOrder) {
        return res.status(403).json({ error: 'O pagamento ainda não foi aprovado para este pedido.' });
      }
    }

    const pinHash = await bcrypt.hash(pin, PIN_HASH_ROUNDS);
    const filter = session
      ? { _id: customer._id }
      : { _id: customer._id, pin_setup_order_code: orderCode, pin_hash: { $exists: false } };
    const update = await Customer.updateOne(
      filter,
      { $set: { pin_hash: pinHash }, $unset: { pin_setup_order_code: 1 } },
    );
    if (update.matchedCount === 0) {
      return res.status(409).json({ error: 'O PIN já foi configurado. Entre ou recupere o PIN para alterá-lo.' });
    }
    pinLoginAttempts.delete(whatsapp);
    res.status(201).json({ success: true });
  } catch (error) {
    console.error('Erro ao criar ou atualizar PIN do cliente:', error.message);
    res.status(error.statusCode || 500).json({ error: error.message || 'Não foi possível salvar o PIN.' });
  }
});

app.post('/api/clientes/salvar', async (req, res) => {
  try {
    const nome = typeof req.body?.nome === 'string' ? req.body.nome.trim().slice(0, 120) : '';
    const whatsapp = normalizeCustomerWhatsapp(req.body?.whatsapp);
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    const endereco = customerAddressFrom(req.body?.endereco);
    const orderCode = typeof req.body?.order_code === 'string' ? req.body.order_code.trim() : '';
    const paymentId = typeof req.body?.payment_id === 'string' ? req.body.payment_id.trim() : '';

    if (!nome || !/^\d{10,13}$/.test(whatsapp) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Nome, WhatsApp e e-mail válidos são obrigatórios.' });
    }

    const session = getCustomerSession(req);
    if (session && session.sub !== whatsapp) {
      return res.status(403).json({ error: 'A sessão verificada não corresponde a este WhatsApp.' });
    }
    const existing = await Customer.findOne({ whatsapp }).select('+pedidos_processados +pin_setup_order_code');
    let confirmedPurchase = false;
    let confirmedPayment = false;
    let confirmedPaymentDetails = null;
    let order = null;

    if (orderCode) {
      order = await Order.findOne({ orderCode, customerWhatsapp: whatsapp });
      if (!order) return res.status(400).json({ error: 'Pedido não corresponde ao WhatsApp informado.' });

      if (paymentId) {
        if (!/^\d+$/.test(paymentId)) return res.status(400).json({ error: 'Pagamento inválido.' });
        const payment = await requestMercadoPago('GET', null, null, `/${encodeURIComponent(paymentId)}`);
        const paymentMatchesOrder = payment.status === 'approved'
          && payment.external_reference === orderCode
          && String(payment.metadata?.order_id ?? '') === String(order._id)
          && Math.abs(Number(payment.transaction_amount) - Number(order.totalPrice)) <= 0.01;
        if (!paymentMatchesOrder) {
          return res.status(403).json({ error: 'O pagamento ainda não foi aprovado para este pedido.' });
        }
        confirmedPurchase = true;
        confirmedPayment = true;
        confirmedPaymentDetails = payment;
      } else if (order.paymentMethod === 'link') {
        confirmedPurchase = true;
      } else {
        return res.status(400).json({ error: 'É necessário confirmar o pagamento para registrar a compra.' });
      }
    }

    if (existing && !session && !confirmedPurchase) {
      return res.status(401).json({ error: 'Entre com seu PIN antes de atualizar os dados salvos.' });
    }
    if (!existing && !session && !confirmedPayment) {
      return res.status(403).json({ error: 'Para cadastrar seus dados no servidor, conclua um pagamento aprovado. A cópia deste navegador pode ser usada enquanto isso.' });
    }

    const alreadyCounted = Boolean(confirmedPurchase && existing?.pedidos_processados?.includes(orderCode));
    const update = {
      $setOnInsert: { whatsapp, data_cadastro: new Date() },
    };
    if (!existing) {
      update.$setOnInsert.total_pedidos = confirmedPurchase ? 1 : 0;
      if (confirmedPayment) update.$setOnInsert.pin_setup_order_code = orderCode;
    }
    if (!existing || session) update.$set = { nome, email, endereco };
    const paymentCardLastFour = String(confirmedPaymentDetails?.card?.last_four_digits ?? '');
    if (confirmedPaymentDetails?.status === 'approved'
      && confirmedPaymentDetails.payment_type_id === 'credit_card'
      && /^\d{4}$/.test(paymentCardLastFour)) {
      const cardBrand = String(
        confirmedPaymentDetails.payment_method_id ?? confirmedPaymentDetails.payment_method?.id ?? '',
      ).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
      if (cardBrand) {
        update.$set = {
          ...update.$set,
          cartao_bandeira: cardBrand,
          cartao_ultimos4: paymentCardLastFour,
        };
      }
    }
    if (confirmedPurchase && !alreadyCounted) {
      update.$set = { ...update.$set, ultima_compra: new Date() };
      if (existing) update.$inc = { total_pedidos: 1 };
      update.$addToSet = { pedidos_processados: orderCode };
    }

    const savedCustomer = await Customer.findOneAndUpdate(
      { whatsapp },
      update,
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    res.status(existing ? 200 : 201).json({
      success: true,
      profile_updated: !existing || Boolean(session),
      cartao: /^\d{4}$/.test(savedCustomer?.cartao_ultimos4 || '')
        ? { bandeira: savedCustomer.cartao_bandeira || '', ultimos4: savedCustomer.cartao_ultimos4 }
        : null,
    });
  } catch (error) {
    console.error('Erro ao salvar cadastro do cliente:', error.message);
    res.status(error.statusCode || 500).json({ error: error.message || 'Não foi possível salvar os dados do cliente.' });
  }
});

app.delete('/api/clientes/:whatsapp', async (req, res) => {
  const whatsapp = normalizeCustomerWhatsapp(req.params.whatsapp);
  const session = getCustomerSession(req);
  if (!session || session.sub !== whatsapp) {
    return res.status(401).json({ error: 'Entre com seu PIN antes de excluir os dados.' });
  }
  try {
    await Customer.deleteOne({ whatsapp });
    res.json({ success: true });
  } catch (error) {
    console.error('Erro ao excluir cadastro do cliente:', error.message);
    res.status(500).json({ error: 'Não foi possível excluir os dados do cliente.' });
  }
});

app.get('/api/clientes', async (req, res) => {
  if (!getAdminSession(req)) {
    return res.status(401).json({ error: 'Autenticação administrativa necessária.' });
  }
  try {
    const customers = await Customer.find({})
      .select('nome whatsapp email endereco.bairro total_pedidos ultima_compra')
      .sort({ ultima_compra: -1 })
      .lean();
    res.json({ clientes: customers });
  } catch (error) {
    console.error('Erro ao listar clientes no Admin:', error.message);
    res.status(500).json({ error: 'Não foi possível listar os clientes.' });
  }
});

// ================== ROTAS ==================

// GET - Health check (para manter servidor ativo)
app.get('/', (req, res) => {
  res.json({ 
    status: 'online', 
    message: 'PratoFit API - Sistema de Gestão de Estoque',
    version: '2.0',
    timestamp: new Date().toISOString()
  });
});

app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy',
    mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    uptime: process.uptime()
  });
});

// GET - Buscar todos os produtos (retorna apenas estoque)
app.get('/api/products', async (req, res) => {
  try {
    const products = await Product.find();
    const stockMap = {};
    products.forEach(p => {
      stockMap[p.productId] = p.stock;
    });
    res.json({ success: true, data: stockMap });
  } catch (error) {
    console.error('Erro ao buscar produtos:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Atualizar estoque (batch)
app.post('/api/products/stock', async (req, res) => {
  try {
    const { items } = req.body;
    
    if (!items || !Array.isArray(items)) {
      return res.status(400).json({ success: false, error: 'Items inválidos' });
    }

    const bulkOps = items.map(item => ({
      updateOne: {
        filter: { productId: item.id },
        update: { 
          $set: { 
            productId: item.id,
            title: item.title,
            stock: item.stock,
            lastUpdated: new Date()
          }
        },
        upsert: true
      }
    }));

    await Product.bulkWrite(bulkOps);

    // 🔄 SINCRONIZA AUTOMATICAMENTE COM O IFOOD
    if (process.env.IFOOD_ENABLED === 'true') {
      console.log('🔄 Sincronizando estoque com iFood...');
      ifoodService.syncStockToIfood(items).catch(err => {
        console.error('Erro ao sincronizar com iFood:', err);
      });
    }

    res.json({ success: true, message: 'Estoque atualizado com sucesso!' });
  } catch (error) {
    console.error('Erro ao atualizar estoque:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT - Atualizar estoque de um produto específico
app.put('/api/products/:productId/stock', async (req, res) => {
  try {
    const { productId } = req.params;
    const { stock } = req.body;

    const product = await Product.findOneAndUpdate(
      { productId },
      { stock, lastUpdated: new Date() },
      { new: true, upsert: true }
    );

    res.json({ success: true, data: product });
  } catch (error) {
    console.error('Erro ao atualizar produto:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Criar pedido e gerar link de cupom único
app.post('/api/orders', async (req, res) => {
  try {
    const payload = req.body;
    const receiptToken = crypto.randomUUID();
    const orderCode = `PF${Date.now()}`;
    const catalog = await AdminCatalog.findOne({ key: 'main' }).select('menuItems').lean();
    const catalogItems = catalog?.menuItems || [];
    const items = (Array.isArray(payload.items) ? payload.items : []).map((item) => {
      const quantity = Math.max(1, Number(item.quantity) || 1);
      const details = typeof item.details === 'string' ? item.details : '';
      const subtotalMatch = details.match(/Subtotal do prato:\s*R\$\s*([\d.]+,\d{2})/i);
      const catalogItem = catalogItems.find((candidate) =>
        String(candidate.title || '').trim().toLocaleLowerCase('pt-BR')
        === String(item.title || '').trim().toLocaleLowerCase('pt-BR'),
      );
      const subtotal = subtotalMatch
        ? Number(subtotalMatch[1].replace(/\./g, '').replace(',', '.'))
        : NaN;
      const price = typeof item.price === 'number' && Number.isFinite(item.price)
        ? item.price
        : Number.isFinite(subtotal)
          ? subtotal / quantity
          : Number(catalogItem?.price) || 0;
      const complementLine = details.split(/\r?\n/).find((line) => /^\s*Complementos:/i.test(line));
      const complements = Array.isArray(item.complements)
        ? item.complements
        : complementLine
          ? complementLine.replace(/^\s*Complementos:\s*/i, '').split(/\s+\+\s+/).filter(Boolean)
          : [];
      return {
        title: String(item.title || 'Item').slice(0, 160),
        quantity,
        price,
        complements,
        details,
      };
    });
    const customerAddress = payload.fulfillmentType === 'pickup'
      ? `Retirada na loja${payload.pickupTime ? ` às ${payload.pickupTime}` : ''}`
      : [
        [payload.address, payload.number].filter(Boolean).join(', '),
        payload.neighborhood,
        payload.city,
        payload.cep ? `CEP ${payload.cep}` : '',
        payload.complement ? `Complemento: ${payload.complement}` : '',
        payload.reference ? `Referência: ${payload.reference}` : '',
      ].filter(Boolean).join(' - ');

    const order = new Order({
      orderCode,
      code: '',
      receiptToken,
      status: 'aguardando_pagamento',
      customerName: payload.customerName,
      customerWhatsapp: payload.customerWhatsapp,
      customerPhone: payload.customerPhone || payload.customerWhatsapp,
      customerEmail: payload.customerEmail,
      customerAddress,
      fulfillmentType: payload.fulfillmentType,
      cep: payload.cep,
      address: payload.address,
      number: payload.number,
      neighborhood: payload.neighborhood,
      city: payload.city,
      complement: payload.complement,
      reference: payload.reference,
      pickupTime: payload.pickupTime,
      selectedKitName: payload.selectedKitName,
      selectedKitPrice: payload.selectedKitPrice,
      deliveryFee: payload.deliveryFee,
      totalPrice: payload.totalPrice,
      total: payload.totalPrice,
      paymentMethod: payload.paymentMethod,
      observation: payload.observation,
      lowStockWarning: payload.lowStockWarning,
      orderAlert: payload.orderAlert,
      reservationId: payload.reservationId,
      reservationExpiresAt: payload.reservationExpiresAt,
      items
    });

    await order.save();

    const baseUrl = process.env.PUBLIC_URL || req.headers.origin || `http://localhost:${PORT}`;
    const receiptLink = `${baseUrl.replace(/\/$/, '')}/receipt?token=${encodeURIComponent(receiptToken)}`;

    res.status(201).json({ success: true, orderId: order._id, orderCode, receiptLink });
  } catch (error) {
    console.error('Erro ao criar pedido:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

const ORDER_MANAGER_STATUSES = ['novo', 'aceito', 'em_preparo', 'pronto', 'entregue'];
const ORDER_MANAGER_LEGACY_STATUSES = ['Novo', 'Aceito', 'Em preparo', 'Pronto', 'Entregue'];
const LEGACY_STATUS_BY_MANAGER_STATUS = {
  novo: 'Novo',
  aceito: 'Aceito',
  em_preparo: 'Em preparo',
  pronto: 'Pronto',
  entregue: 'Entregue',
};

const normalizeOrderManagerStatus = (status) => {
  const normalized = String(status || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (normalized === 'em_preparo') return 'em_preparo';
  return ORDER_MANAGER_STATUSES.includes(normalized) ? normalized : '';
};

const managerOrderResponse = (order) => {
  const plainOrder = typeof order.toObject === 'function' ? order.toObject() : order;
  const customerAddress = plainOrder.customerAddress || [
    [plainOrder.address, plainOrder.number].filter(Boolean).join(', '),
    plainOrder.neighborhood,
    plainOrder.city,
  ].filter(Boolean).join(' - ');
  const paymentMethod = plainOrder.paymentMethod === 'mercado_pago_credito' || plainOrder.paymentMethod === 'card'
    ? 'cartao'
    : plainOrder.paymentMethod === 'pix' || plainOrder.paymentMethod === 'mp-pix'
      ? 'pix'
      : plainOrder.paymentMethod;
  return {
    ...plainOrder,
    _id: String(plainOrder._id),
    code: plainOrder.code || '',
    status: normalizeOrderManagerStatus(plainOrder.status),
    customerPhone: plainOrder.customerPhone || plainOrder.customerWhatsapp || '',
    customerAddress,
    total: Number(plainOrder.total ?? plainOrder.totalPrice) || 0,
    paymentMethod,
    items: (plainOrder.items || []).map((item) => ({
      ...item,
      price: Number(item.price) || 0,
      complements: Array.isArray(item.complements) ? item.complements : [],
    })),
  };
};

const assignOpenOrderCode = async (orderId, paymentMethod) => {
  const order = await Order.findById(orderId);
  if (!order) throw new Error('Pedido não encontrado para gerar código.');
  if (['entregue', 'Entregue'].includes(order.status)) return order;

  const updateApprovedOrder = async (code) => {
    const fields = { code, status: 'novo' };
    if (paymentMethod === 'pix' || paymentMethod === 'cartao') fields.paymentMethod = paymentMethod;
    return Order.findByIdAndUpdate(orderId, { $set: fields }, { new: true, runValidators: true });
  };
  if (order.code) return updateApprovedOrder(order.code);

  await OpenOrderCode.init();
  const existingReservation = await OpenOrderCode.findOne({ orderId });
  if (existingReservation) return updateApprovedOrder(existingReservation.code);

  for (let attempt = 0; attempt < 9000; attempt += 1) {
    const code = String(crypto.randomInt(1000, 10000));
    try {
      await OpenOrderCode.create({ code, orderId });
    } catch (error) {
      if (error?.code === 11000) {
        const reservationForOrder = await OpenOrderCode.findOne({ orderId });
        if (reservationForOrder) return updateApprovedOrder(reservationForOrder.code);
        continue;
      }
      throw error;
    }

    try {
      const updatedOrder = await updateApprovedOrder(code);
      if (!updatedOrder) throw new Error('Pedido não encontrado ao atribuir código.');
      return updatedOrder;
    } catch (error) {
      await OpenOrderCode.deleteOne({ code, orderId });
      throw error;
    }
  }
  throw new Error('Não há códigos de pedido disponíveis no momento.');
};

const normalizedRequestedOrderStatus = (status) => {
  const normalized = String(status || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (normalized === 'em_preparo') return 'em_preparo';
  return ORDER_MANAGER_STATUSES.includes(normalized) ? normalized : '';
};

app.get('/api/orders', async (req, res) => {
  if (!getAdminSession(req)) {
    return res.status(401).json({ error: 'Sessão administrativa inválida ou expirada.' });
  }
  const requestedStatus = normalizedRequestedOrderStatus(req.query.status);
  if (req.query.status && !requestedStatus) {
    return res.status(400).json({ error: 'Filtro de status inválido.' });
  }
  try {
    const allowedStatuses = requestedStatus
      ? [requestedStatus, LEGACY_STATUS_BY_MANAGER_STATUS[requestedStatus]]
      : [...ORDER_MANAGER_STATUSES, ...ORDER_MANAGER_LEGACY_STATUSES];
    const orders = await Order.find({ status: { $in: allowedStatuses } })
      .select('orderCode code status customerName customerWhatsapp customerPhone customerAddress address number neighborhood city cep complement reference fulfillmentType pickupTime items total totalPrice paymentMethod createdAt')
      .sort({ createdAt: -1 })
      .limit(150)
      .lean();
    return res.json({ success: true, orders: orders.map(managerOrderResponse) });
  } catch (error) {
    console.error('Erro ao carregar pedidos do gestor:', error);
    return res.status(500).json({ error: 'Não foi possível carregar os pedidos.' });
  }
});

app.post('/api/orders/:id/accept', async (req, res) => {
  if (!getAdminSession(req)) {
    return res.status(401).json({ error: 'Sessão administrativa inválida ou expirada.' });
  }
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Pedido inválido.' });
  }
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
    if (normalizeOrderManagerStatus(order.status) !== 'novo') {
      return res.status(409).json({ error: 'Somente pedidos novos podem ser aceitos.' });
    }
    const orderWithCode = order.code ? order : await assignOpenOrderCode(order._id, order.paymentMethod);
    const acceptedOrder = await Order.findByIdAndUpdate(
      orderWithCode._id,
      { $set: { status: 'aceito' } },
      { new: true },
    ).lean();
    if (!acceptedOrder) return res.status(404).json({ error: 'Pedido não encontrado.' });
    return res.json({ success: true, order: managerOrderResponse(acceptedOrder) });
  } catch (error) {
    console.error('Erro ao aceitar pedido:', error);
    return res.status(500).json({ error: 'Não foi possível aceitar o pedido.' });
  }
});

const updateManagerOrderStatus = async (req, res) => {
  if (!getAdminSession(req)) {
    return res.status(401).json({ error: 'Sessão administrativa inválida ou expirada.' });
  }
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Pedido inválido.' });
  }
  const status = normalizedRequestedOrderStatus(req.body?.status);
  if (!['em_preparo', 'pronto', 'entregue'].includes(status)) {
    return res.status(400).json({ error: 'Status inválido.' });
  }
  try {
    const order = await Order.findByIdAndUpdate(
      req.params.id,
      { $set: { status } },
      { new: true, runValidators: true },
    ).lean();
    if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
    if (status === 'entregue') {
      await OpenOrderCode.deleteOne({ orderId: order._id });
    }
    return res.json({ success: true, order: managerOrderResponse(order) });
  } catch (error) {
    console.error('Erro ao atualizar status do pedido:', error);
    return res.status(500).json({ error: 'Não foi possível atualizar o pedido.' });
  }
};

app.post('/api/orders/:id/status', updateManagerOrderStatus);

// Mantém compatibilidade com clientes antigos do gestor.
app.patch('/api/orders/:id/status', async (req, res) => {
  const status = normalizedRequestedOrderStatus(req.body?.status);
  if (!status) return res.status(400).json({ error: 'Status inválido.' });
  req.body.status = status;
  return updateManagerOrderStatus(req, res);
});

const promoteOrderAfterApproval = async (orderId, status, paymentMethod) => {
  if (normalizeMercadoPagoStatus(status) !== 'approved' || !mongoose.isValidObjectId(orderId)) return;
  try {
    await assignOpenOrderCode(orderId, paymentMethod);
  } catch (error) {
    console.error('Pagamento aprovado, mas não foi possível enviar o pedido ao gestor:', error);
  }
};

// POST - Criar pagamento Pix no Mercado Pago
app.post('/api/pagamento/pix', async (req, res) => {
  try {
    const { pedido, total, cliente } = req.body;
    const validated = await validatePaymentRequest(pedido, total, cliente);
    const payment = await requestMercadoPago('POST', {
      transaction_amount: validated.amount,
      description: `Pedido PratoFit ${validated.order.orderCode}`,
      payment_method_id: 'pix',
      external_reference: validated.order.orderCode,
      payer: {
        email: validated.email,
        first_name: validated.name,
      },
      ...(process.env.MP_WEBHOOK_URL ? { notification_url: process.env.MP_WEBHOOK_URL } : {}),
      metadata: { order_id: String(validated.order._id) },
    }, crypto.createHash('sha256').update(`${validated.order.orderCode}:pix`).digest('hex'));

    await promoteOrderAfterApproval(validated.order._id, payment.status, 'pix');
    res.status(201).json({
      payment_id: payment.id,
      status: normalizeMercadoPagoStatus(payment.status),
      status_detail: payment.status_detail,
      qr_code_base64: payment.point_of_interaction?.transaction_data?.qr_code_base64,
      qr_code: payment.point_of_interaction?.transaction_data?.qr_code,
    });
  } catch (error) {
    console.error('Erro ao criar pagamento Pix:', error.message);
    res.status(error.statusCode || 502).json({ error: error.message || 'Não foi possível criar o pagamento Pix.' });
  }
});

// POST - Tokenizar o cartão no frontend e criar o pagamento com o token
app.post('/api/pagamento/cartao', async (req, res) => {
  try {
    const requestBody = req.body && typeof req.body === 'object' ? req.body : {};
    console.log('Backend recebeu:', {
      keys: Object.keys(requestBody),
      temToken: Boolean(requestBody.token),
      temCardToken: Boolean(requestBody.cardToken),
      temTokenCartao: Boolean(requestBody.token_cartao),
    });
    const {
      token_cartao: cardToken,
      payment_method_id: paymentMethodId,
      card_bin: cardBin,
      parcelas,
      pedido,
      total,
      cliente,
    } = requestBody;
    const installments = Number(parcelas);

    if (typeof cardToken !== 'string' || !cardToken.trim()) {
      return res.status(400).json({
        error: 'Token do cartão não gerado',
        detail: 'O token do Mercado Pago não foi recebido. Gere um token válido antes de enviar o pagamento.',
      });
    }
    if (!['1', '2', '3'].includes(String(installments))) {
      return res.status(400).json({ error: 'Dados do cartão inválidos.' });
    }
    const validated = await validatePaymentRequest(pedido, total, cliente);
    const normalizedCardBin = typeof cardBin === 'string' && /^\d{6}$/.test(cardBin) ? cardBin : '';
    const eloBin = /^(?:4011|4312|4389|4514|4576|5041|5067|5090|6277|6362|6504|6505|6516|6550)/.test(normalizedCardBin);
    const fallbackPaymentMethodId = eloBin
      ? 'elo'
      : /^606282/.test(normalizedCardBin)
        ? 'hipercard'
        : /^3[47]/.test(normalizedCardBin)
          ? 'amex'
          : /^4/.test(normalizedCardBin)
            ? 'visa'
            : /^(?:5[1-5]|2[2-7])/.test(normalizedCardBin)
              ? 'master'
              : undefined;
    const suppliedPaymentMethodId = typeof paymentMethodId === 'string'
      ? paymentMethodId.trim().toLowerCase().replace('mastercard', 'master').replace('american_express', 'amex')
      : '';
    const knownPaymentMethods = ['visa', 'master', 'elo', 'hipercard', 'amex'];
    const resolvedPaymentMethodId = knownPaymentMethods.includes(suppliedPaymentMethodId)
      ? suppliedPaymentMethodId
      : fallbackPaymentMethodId;
    console.log(`Pagamento cartão recebido - bandeira: ${resolvedPaymentMethodId || 'não identificada pelo app'}, parcelas: ${installments}`);

    const paymentPayload = {
      transaction_amount: validated.amount,
      token: cardToken,
      description: `Pedido PratoFit ${validated.order.orderCode}`,
      installments,
      ...(resolvedPaymentMethodId ? { payment_method_id: resolvedPaymentMethodId } : {}),
      external_reference: validated.order.orderCode,
      payer: {
        email: validated.email,
        first_name: validated.name,
      },
      ...(process.env.MP_WEBHOOK_URL ? { notification_url: process.env.MP_WEBHOOK_URL } : {}),
      metadata: { order_id: String(validated.order._id) },
    };
    const payment = await requestMercadoPago(
      'POST',
      paymentPayload,
      crypto.createHash('sha256').update(`${validated.order.orderCode}:card`).digest('hex'),
    );

    await promoteOrderAfterApproval(validated.order._id, payment.status, 'cartao');
    res.status(201).json({
      payment_id: payment.id,
      status: normalizeMercadoPagoStatus(payment.status),
      status_detail: payment.status_detail,
    });
  } catch (error) {
    console.error('Erro ao criar pagamento com cartão:', error.message);
    res.status(error.statusCode || 502).json({ error: error.message || 'Não foi possível processar o cartão.' });
  }
});

// GET - Consultar somente o estado do pagamento
app.get('/api/pagamento/status/:id', async (req, res) => {
  try {
    if (!/^\d+$/.test(req.params.id)) {
      return res.status(400).json({ error: 'Identificador de pagamento inválido.' });
    }
    const paymentById = await requestMercadoPago(
      'GET',
      null,
      null,
      `/${encodeURIComponent(req.params.id)}`,
    );

    if (normalizeMercadoPagoStatus(paymentById.status) === 'approved' && paymentById.external_reference) {
      try {
        const order = await Order.findOne({ orderCode: paymentById.external_reference }).select('_id');
        const method = paymentById.payment_method_id === 'pix'
          ? 'pix'
          : paymentById.payment_type_id === 'credit_card'
            ? 'cartao'
            : undefined;
        if (order) await promoteOrderAfterApproval(order._id, paymentById.status, method);
      } catch (error) {
        console.error('Pagamento aprovado, mas não foi possível enviar o pedido ao gestor:', error);
      }
    }

    res.json({
      payment_id: paymentById.id,
      status: normalizeMercadoPagoStatus(paymentById.status),
      status_detail: paymentById.status_detail,
    });
  } catch (error) {
    console.error('Erro ao consultar pagamento:', error.message);
    res.status(error.statusCode || 502).json({ error: error.message || 'Não foi possível consultar o pagamento.' });
  }
});

// POST - Receber notificação do Mercado Pago
app.post('/api/webhook-mercadopago', async (req, res) => {
  const paymentId = req.body?.data?.id ?? req.body?.id ?? req.query['data.id'];
  const eventType = req.body?.type ?? req.body?.topic ?? req.query.type;

  if (!paymentId || (eventType && eventType !== 'payment')) {
    console.info('Notificação Mercado Pago ignorada:', { eventType: eventType || 'desconhecido' });
    return res.sendStatus(200);
  }

  console.info('Notificação de pagamento Mercado Pago:', {
    paymentId: String(paymentId),
    eventType: eventType || 'payment',
  });
  // TODO: validar a assinatura, consultar o pagamento e atualizar o pedido no banco.
  return res.sendStatus(200);
});

// GET - Buscar pedido por token do cupom
app.get('/api/receipt', async (req, res) => {
  try {
    const token = req.query.token;
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ success: false, error: 'Token inválido' });
    }

    const order = await Order.findOne({ receiptToken: token }).lean();
    if (!order) {
      return res.status(404).json({ success: false, error: 'Pedido não encontrado' });
    }

    res.json({ success: true, order });
  } catch (error) {
    console.error('Erro ao buscar cupom:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Decrementar estoque (quando cliente faz pedido)
app.post('/api/products/decrement', async (req, res) => {
  try {
    const { items } = req.body; // [{ id, quantity }]

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      for (const item of items) {
        const product = await Product.findOne({ productId: item.id }).session(session);
        
        if (!product || product.stock < item.quantity) {
          throw new Error(`Estoque insuficiente para ${item.id}`);
        }

        await Product.updateOne(
          { productId: item.id },
          { 
            $inc: { stock: -item.quantity },
            $set: { lastUpdated: new Date() }
          }
        ).session(session);

        // 🔄 DECREMENTA INSUMOS AUTOMATICAMENTE
        await ingredientService.decrementIngredientsForProduct(item.id, item.quantity);
      }

      await session.commitTransaction();
      res.json({ success: true, message: 'Estoque atualizado!' });
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      session.endSession();
    }
  } catch (error) {
    console.error('Erro ao decrementar estoque:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============== ROTAS DO IFOOD ==============

// POST - Webhook do iFood (recebe notificações de pedidos)
app.post('/api/ifood/webhook', async (req, res) => {
  try {
    const { eventType, orderId, items } = req.body;
    
    console.log(`📦 Webhook iFood recebido: ${eventType} - Pedido: ${orderId}`);
    
    // Quando há um pedido confirmado no iFood
    if (eventType === 'ORDER_CONFIRMED' || eventType === 'ORDER_PLACED') {
      const itemsToDecrement = await ifoodService.processIfoodOrder(req.body);
      
      // Decrementa o estoque local
      const session = await mongoose.startSession();
      session.startTransaction();
      
      try {
        for (const item of itemsToDecrement) {
          await Product.updateOne(
            { productId: item.id },
            { 
              $inc: { stock: -item.quantity },
              $set: { lastUpdated: new Date() }
            }
          ).session(session);
          
          console.log(`📉 Estoque decrementado: ${item.id} -${item.quantity}`);
        }
        
        await session.commitTransaction();
      } catch (error) {
        await session.abortTransaction();
        throw error;
      } finally {
        session.endSession();
      }
    }
    
    res.json({ success: true, message: 'Webhook processado' });
  } catch (error) {
    console.error('Erro ao processar webhook iFood:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Sincronizar estoque com o iFood manualmente
app.post('/api/ifood/sync', async (req, res) => {
  try {
    const products = await Product.find();
    
    const items = products.map(p => ({
      id: p.productId,
      stock: p.stock
    }));
    
    const results = await ifoodService.syncStockToIfood(items);
    
    res.json({ 
      success: true, 
      message: 'Sincronização com iFood concluída',
      results 
    });
  } catch (error) {
    console.error('Erro ao sincronizar com iFood:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET - Buscar catálogo do iFood
app.get('/api/ifood/catalog', async (req, res) => {
  try {
    const catalog = await ifoodService.getIfoodCatalog();
    res.json({ success: true, data: catalog });
  } catch (error) {
    console.error('Erro ao buscar catálogo iFood:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Criar mapeamento produto local <-> iFood
app.post('/api/ifood/mapping', async (req, res) => {
  try {
    const { localId, ifoodId } = req.body;
    await ifoodService.setProductMapping(localId, ifoodId);
    res.json({ success: true, message: 'Mapeamento criado' });
  } catch (error) {
    console.error('Erro ao criar mapeamento:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============== ROTAS DE GESTÃO DE INSUMOS ==============

// GET - Listar todos os ingredientes
app.get('/api/ingredients', async (req, res) => {
  try {
    const ingredients = await Ingredient.find().sort({ name: 1 });
    res.json({ success: true, data: ingredients });
  } catch (error) {
    console.error('Erro ao buscar ingredientes:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Criar novo ingrediente
app.post('/api/ingredients', async (req, res) => {
  try {
    const ingredient = await Ingredient.create(req.body);
    console.log(`✅ Ingrediente criado: ${ingredient.name}`);
    res.json({ success: true, data: ingredient });
  } catch (error) {
    console.error('Erro ao criar ingrediente:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT - Atualizar ingrediente
app.put('/api/ingredients/:id', async (req, res) => {
  try {
    const ingredient = await Ingredient.findByIdAndUpdate(
      req.params.id,
      { ...req.body, lastUpdated: new Date() },
      { new: true }
    );
    res.json({ success: true, data: ingredient });
  } catch (error) {
    console.error('Erro ao atualizar ingrediente:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE - Limpar todos os ingredientes (resetar banco) - DEVE VIR ANTES DE :id
app.delete('/api/ingredients/clear/all', async (req, res) => {
  try {
    const deletedIngredients = await Ingredient.deleteMany({});
    const deletedRecipes = await Recipe.deleteMany({});
    const deletedMovements = await StockMovement.deleteMany({});
    
    res.json({ 
      success: true, 
      message: 'Banco de dados limpo com sucesso',
      deleted: {
        ingredients: deletedIngredients.deletedCount,
        recipes: deletedRecipes.deletedCount,
        movements: deletedMovements.deletedCount
      }
    });
  } catch (error) {
    console.error('Erro ao limpar banco:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE - Deletar ingrediente
app.delete('/api/ingredients/:id', async (req, res) => {
  try {
    await Ingredient.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Ingrediente deletado' });
  } catch (error) {
    console.error('Erro ao deletar ingrediente:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Adicionar estoque de ingrediente (entrada/compra)
app.post('/api/ingredients/:id/add-stock', async (req, res) => {
  try {
    const { quantity, reason, unitCost, totalCost, source, supplier, invoiceNumber } = req.body;
    
    const ingredient = await Ingredient.findById(req.params.id);
    if (!ingredient) {
      return res.status(404).json({ success: false, error: 'Ingrediente não encontrado' });
    }

    // Atualiza estoque
    ingredient.currentStock += quantity;
    
    // Atualiza custo médio ponderado se fornecido
    if (unitCost && unitCost > 0) {
      const oldStock = ingredient.currentStock - quantity;
      const oldValue = oldStock * (ingredient.cost || 0);
      const newValue = quantity * unitCost;
      ingredient.cost = (oldValue + newValue) / ingredient.currentStock;
    }
    
    ingredient.lastUpdated = new Date();
    await ingredient.save();

    // Registra movimentação no histórico
    await StockMovement.create({
      ingredientId: ingredient._id,
      ingredientName: ingredient.name,
      type: 'entrada',
      quantity,
      unitCost: unitCost || 0,
      totalCost: totalCost || (quantity * (unitCost || 0)),
      source: source || 'manual',
      supplier,
      invoiceNumber,
      reason,
      timestamp: new Date()
    });

    console.log(`✅ Estoque atualizado: ${ingredient.name} +${quantity}${ingredient.unit}`);
    res.json({ success: true, data: ingredient });
  } catch (error) {
    console.error('Erro ao adicionar estoque:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET - Alertas de estoque baixo
app.get('/api/ingredients/alerts', async (req, res) => {
  try {
    const alerts = await ingredientService.checkLowStockAlerts();
    res.json({ success: true, data: alerts });
  } catch (error) {
    console.error('Erro ao buscar alertas:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Registrar entrada em lote (nota fiscal completa)
app.post('/api/stock-entries/bulk', async (req, res) => {
  try {
    const { supplier, invoiceNumber, date, items, source } = req.body;
    
    if (!items || items.length === 0) {
      return res.status(400).json({ success: false, error: 'Nenhum item fornecido' });
    }

    const results = [];
    
    for (const item of items) {
      try {
        // Normaliza nome do ingrediente
        const normalizedName = item.name.toLowerCase().trim();
        
        // Extrai primeira palavra para busca inteligente (ex: "arroz chines" -> "arroz")
        const firstWord = normalizedName.split(/\s+/)[0];
        
        // Busca ingrediente de 3 formas (da mais específica para mais genérica):
        // 1. Nome exato
        let ingredient = await Ingredient.findOne({ 
          name: { $regex: new RegExp(`^${normalizedName}$`, 'i') } 
        });
        
        // 2. Se não encontrou, busca pela primeira palavra
        if (!ingredient && firstWord.length >= 3) {
          ingredient = await Ingredient.findOne({ 
            name: { $regex: new RegExp(`^${firstWord}`, 'i') } 
          });
          
          if (ingredient) {
            console.log(`🔗 Match inteligente: "${item.name}" -> "${ingredient.name}"`);
          }
        }
        
        // 3. Se ainda não encontrou, busca se o nome contém a primeira palavra
        if (!ingredient && firstWord.length >= 3) {
          ingredient = await Ingredient.findOne({ 
            name: { $regex: new RegExp(firstWord, 'i') } 
          });
          
          if (ingredient) {
            console.log(`🔗 Match parcial: "${item.name}" -> "${ingredient.name}"`);
          }
        }

        if (!ingredient) {
          // Cria novo ingrediente
          ingredient = await Ingredient.create({
            name: item.name,
            category: 'outro',
            unit: (item.unit || 'unidade').toLowerCase(),
            currentStock: 0,
            minStock: 1,
            cost: 0,
            lastUpdated: new Date()
          });
          console.log(`📦 Novo ingrediente criado: ${ingredient.name}`);
        }

        // Atualiza estoque
        const oldStock = ingredient.currentStock;
        
        // Converte quantidade para a unidade do ingrediente
        let quantityToAdd = item.quantity;
        const itemUnit = (item.unit || 'unidade').toLowerCase();
        const ingredientUnit = ingredient.unit.toLowerCase();
        
        // Conversão kg <-> g
        if (itemUnit === 'kg' && ingredientUnit === 'g') {
          quantityToAdd = item.quantity * 1000;
          console.log(`🔄 Conversão: ${item.quantity}kg -> ${quantityToAdd}g`);
        } else if (itemUnit === 'g' && ingredientUnit === 'kg') {
          quantityToAdd = item.quantity / 1000;
          console.log(`🔄 Conversão: ${item.quantity}g -> ${quantityToAdd}kg`);
        }
        // Conversão l <-> ml
        else if (itemUnit === 'l' && ingredientUnit === 'ml') {
          quantityToAdd = item.quantity * 1000;
          console.log(`🔄 Conversão: ${item.quantity}l -> ${quantityToAdd}ml`);
        } else if (itemUnit === 'ml' && ingredientUnit === 'l') {
          quantityToAdd = item.quantity / 1000;
          console.log(`🔄 Conversão: ${item.quantity}ml -> ${quantityToAdd}l`);
        }
        
        ingredient.currentStock += quantityToAdd;
        
        // Atualiza custo médio ponderado
        if (item.unitCost && item.unitCost > 0) {
          const oldValue = oldStock * (ingredient.cost || 0);
          const newValue = item.quantity * item.unitCost;
          ingredient.cost = (oldValue + newValue) / ingredient.currentStock;
        }
        
        ingredient.lastUpdated = new Date();
        await ingredient.save();

        // Registra movimentação
        await StockMovement.create({
          ingredientId: ingredient._id,
          ingredientName: ingredient.name,
          type: 'entrada',
          quantity: quantityToAdd,
          unitCost: item.unitCost || 0,
          totalCost: item.totalCost || (item.quantity * (item.unitCost || 0)),
          source: source || 'cupom_fiscal',
          supplier,
          invoiceNumber,
          reason: `Entrada via nota fiscal ${invoiceNumber}`,
          timestamp: new Date()
        });

        results.push({
          success: true,
          ingredient: ingredient.name,
          quantity: item.quantity
        });
        
        console.log(`✅ ${ingredient.name}: +${item.quantity}${ingredient.unit}`);
      } catch (itemError) {
        console.error(`❌ Erro ao processar ${item.name}:`, itemError);
        results.push({
          success: false,
          ingredient: item.name,
          error: itemError.message
        });
      }
    }

    const successCount = results.filter(r => r.success).length;
    console.log(`📋 Entrada registrada: ${successCount}/${items.length} itens | ${supplier}`);
    
    res.json({ 
      success: true, 
      message: `${successCount} de ${items.length} itens registrados`,
      results 
    });
  } catch (error) {
    console.error('Erro ao registrar entrada em lote:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET - Alertas de estoque baixo (duplicado removido)
app.get('/api/ingredients/alerts-old', async (req, res) => {
  try {
    const alerts = await ingredientService.checkLowStockAlerts();
    res.json({ success: true, data: alerts });
  } catch (error) {
    console.error('Erro ao buscar alertas:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============== ROTAS DE RECEITAS ==============

// GET - Listar todas as receitas
app.get('/api/recipes', async (req, res) => {
  try {
    const recipes = await Recipe.find().populate('ingredients.ingredientId');
    res.json({ success: true, data: recipes });
  } catch (error) {
    console.error('Erro ao buscar receitas:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET - Buscar receita de um produto específico
app.get('/api/recipes/:productId', async (req, res) => {
  try {
    const recipe = await Recipe.findOne({ productId: req.params.productId })
      .populate('ingredients.ingredientId');
    
    if (!recipe) {
      return res.status(404).json({ success: false, message: 'Receita não encontrada' });
    }
    
    res.json({ success: true, data: recipe });
  } catch (error) {
    console.error('Erro ao buscar receita:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Criar nova receita
app.post('/api/recipes', async (req, res) => {
  try {
    const recipe = await Recipe.create(req.body);
    console.log(`✅ Receita criada para: ${recipe.productName}`);
    res.json({ success: true, data: recipe });
  } catch (error) {
    console.error('Erro ao criar receita:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT - Atualizar receita
app.put('/api/recipes/:productId', async (req, res) => {
  try {
    const recipe = await Recipe.findOneAndUpdate(
      { productId: req.params.productId },
      { ...req.body, lastUpdated: new Date() },
      { new: true, upsert: true }
    );
    res.json({ success: true, data: recipe });
  } catch (error) {
    console.error('Erro ao atualizar receita:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET - Calcular custo de produção
app.get('/api/recipes/:productId/cost', async (req, res) => {
  try {
    const result = await ingredientService.calculateProductionCost(req.params.productId);
    res.json(result);
  } catch (error) {
    console.error('Erro ao calcular custo:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Verificar disponibilidade de insumos
app.post('/api/recipes/:productId/check-availability', async (req, res) => {
  try {
    const { quantity } = req.body;
    const result = await ingredientService.checkIngredientsAvailability(
      req.params.productId,
      quantity || 1
    );
    res.json(result);
  } catch (error) {
    console.error('Erro ao verificar disponibilidade:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============== ROTAS DE HISTÓRICO ==============

// GET - Histórico de movimentações
app.get('/api/stock-movements', async (req, res) => {
  try {
    const { ingredientId, startDate, endDate, limit = 100 } = req.query;
    
    const query = {};
    if (ingredientId) query.ingredientId = ingredientId;
    if (startDate || endDate) {
      query.timestamp = {};
      if (startDate) query.timestamp.$gte = new Date(startDate);
      if (endDate) query.timestamp.$lte = new Date(endDate);
    }
    
    const movements = await StockMovement.find(query)
      .sort({ timestamp: -1 })
      .limit(parseInt(limit))
      .populate('ingredientId');
    
    res.json({ success: true, data: movements });
  } catch (error) {
    console.error('Erro ao buscar histórico:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Proxy para buscar NFC-e da SEFAZ (evita CORS)
app.post('/api/nfce/fetch', async (req, res) => {
  try {
    const { accessKey, state } = req.body;
    
    if (!accessKey || accessKey.length !== 44) {
      return res.status(400).json({ success: false, error: 'Chave de acesso inválida' });
    }

    console.log(`🔍 Buscando NFC-e: ${accessKey}`);
    
    // Detecta o estado pela chave de acesso (posições 0-1)
    const stateCode = accessKey.substring(0, 2);
    console.log(`📍 Estado detectado: ${stateCode}`);
    
    // Para Paraíba (25), usar formato específico
    if (stateCode === '25') {
      const chave = accessKey;
      
      // URLs para tentar na Paraíba
      const pbUrls = [
        `https://www.sefaz.pb.gov.br/nfce/qrcode?p=${chave}|2|1|1|`,
        `http://www.sefaz.pb.gov.br/nfce/qrcode?p=${chave}|2|1|1|`,
        `https://www.sefaz.pb.gov.br/nfceweb/consultarNFCe.xhtml?p=${chave}`,
        `https://www19.receita.fazenda.pb.gov.br/nfceweb/consultarNFCe.xhtml?chNFe=${chave}`
      ];
      
      let lastError = null;
      
      for (const url of pbUrls) {
        try {
          console.log(`🔗 Tentando PB: ${url.substring(0, 60)}...`);
          
          const response = await axios.get(url, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
              'Accept-Language': 'pt-BR,pt;q=0.9',
              'Accept-Encoding': 'gzip, deflate, br',
              'Connection': 'keep-alive',
              'Upgrade-Insecure-Requests': '1'
            },
            timeout: 60000, // 60 segundos
            maxRedirects: 5,
            validateStatus: (status) => status < 500 // Aceita redirects
          });
          
          console.log(`📊 Status: ${response.status}, Tamanho: ${response.data?.length || 0} bytes`);
          
          if (response.data && response.data.length > 100) {
            console.log(`✅ Sucesso com: ${url}`);
            return res.json({ 
              success: true, 
              html: response.data, 
              url: url,
              stateCode: stateCode
            });
          }
        } catch (err) {
          lastError = err;
          console.log(`❌ Falhou: ${err.message}`);
        }
      }
      
      // Se nenhuma URL funcionou
      throw new Error(`Não foi possível acessar a SEFAZ-PB. Último erro: ${lastError?.message || 'Desconhecido'}`);
    }
    
    // Para outros estados
    const sefazUrls = {
      '26': 'https://www.sefaz.pe.gov.br/nfce/consulta',
      '35': 'https://www.fazenda.sp.gov.br/nfce/consulta',
      '53': 'https://www.nfce.fazenda.df.gov.br/consulta',
      '33': 'https://www.nfce.fazenda.rj.gov.br/consulta',
      '41': 'https://www.fazenda.pr.gov.br/nfce/consulta',
      '43': 'https://www.sefaz.rs.gov.br/nfce/consulta',
      '31': 'https://www.fazenda.mg.gov.br/nfce/consulta',
      '29': 'https://www.sefaz.ba.gov.br/nfce/consulta',
      '23': 'https://www.sefaz.ce.gov.br/nfce/consulta'
    };
    
    const baseUrl = sefazUrls[stateCode];
    
    if (!baseUrl) {
      throw new Error(`Estado ${stateCode} não suportado ainda`);
    }
    
    const response = await axios.get(`${baseUrl}?chNFe=${accessKey}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      timeout: 15000
    });

    res.json({ 
      success: true, 
      html: response.data, 
      url: `${baseUrl}?chNFe=${accessKey}`,
      stateCode 
    });
    
  } catch (error) {
    console.error('❌ Erro completo:', error.message);
    console.error('Stack:', error.stack);
    
    res.status(500).json({ 
      success: false, 
      error: `Erro ao buscar nota: ${error.message}`,
      details: error.response?.data || error.message,
      code: error.code
    });
  }
});

// GET - Teste de busca NFC-e (debug)
app.get('/api/nfce/test/:chave?', async (req, res) => {
  const chave = req.params.chave || '25260112919734000310631130004299751631829541';
  
  try {
    const url = `https://www.sefaz.pb.gov.br/nfce/qrcode?p=${chave}|2|1|1|`;
    console.log('🧪 Testando:', url);
    
    const response = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Connection': 'keep-alive',
        'Upgrade-Insecure-Requests': '1'
      },
      timeout: 60000, // 60 segundos
      maxRedirects: 5
    });
    
    res.json({
      success: true,
      status: response.status,
      tamanho: response.data?.length,
      primeiros200: response.data?.substring(0, 200),
      contemNFCe: response.data?.includes('NFC-e') || response.data?.includes('nfce'),
      contemErro: response.data?.includes('erro') || response.data?.includes('inválid')
    });
  } catch (error) {
    res.json({
      success: false,
      error: error.message,
      code: error.code,
      status: error.response?.status
    });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date() });
});

app.listen(PORT, () => {
  console.log(`🚀 Servidor rodando na porta ${PORT}`);
});
