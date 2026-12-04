import React, { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { adminLogin, clearAdminSession } from '../services/customerService';
import { getApiUrl } from '../services/apiUrl';
import { PICKUP_INFO } from '../constants';
import OrderReceipt, { ReceiptOrder } from './OrderReceipt';

const API_URL = getApiUrl();

type OrderStatus = 'novo' | 'aceito' | 'em_preparo' | 'pronto' | 'entregue';
type ManagerOrder = ReceiptOrder;

const ORDER_STATUSES: OrderStatus[] = ['novo', 'aceito', 'em_preparo', 'pronto', 'entregue'];
const STATUS_LABELS: Record<OrderStatus, string> = {
  novo: 'Novo',
  aceito: 'Aceito',
  em_preparo: 'Em preparo',
  pronto: 'Pronto',
  entregue: 'Entregue',
};

const formatCurrency = (value: number) =>
  Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const paymentLabel = (method: string) => method === 'cartao' ? 'Cartão' : 'Pix';

const requestOrders = async (token: string, status?: 'novo'): Promise<ManagerOrder[]> => {
  const query = status ? `?status=${status}` : '';
  const response = await fetch(`${API_URL}/api/orders${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const payload = await response.json() as { orders?: ManagerOrder[]; error?: string };
  if (!response.ok) throw new Error(payload.error || `Falha ao carregar pedidos (${response.status}).`);
  if (!Array.isArray(payload.orders)) throw new Error('O servidor retornou uma lista de pedidos inválida.');
  return payload.orders;
};

const OrderManager: React.FC = () => {
  const [adminToken, setAdminToken] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [error, setError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isSoundEnabled, setIsSoundEnabled] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [orders, setOrders] = useState<ManagerOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [activeStatus, setActiveStatus] = useState<OrderStatus>('novo');
  const [updatingOrderId, setUpdatingOrderId] = useState('');
  const audioContextRef = useRef<AudioContext | null>(null);
  const ordersRef = useRef<ManagerOrder[]>([]);
  const selectedOrderIdRef = useRef('');
  const knownOrderIdsRef = useRef(new Set<string>());
  const hasLoadedOrdersRef = useRef(false);
  const soundEnabledRef = useRef(false);

  const commitOrders = (nextOrders: ManagerOrder[]) => {
    ordersRef.current = nextOrders;
    setOrders(nextOrders);
  };

  const selectOrder = (orderId: string) => {
    selectedOrderIdRef.current = orderId;
    setSelectedOrderId(orderId);
  };

  useEffect(() => {
    soundEnabledRef.current = isSoundEnabled;
  }, [isSoundEnabled]);

  const playAlert = useCallback(async () => {
    try {
      if (!window.AudioContext) {
        setAudioError('Este navegador não oferece suporte ao alerta sonoro.');
        return;
      }
      const context = audioContextRef.current ?? new window.AudioContext();
      audioContextRef.current = context;
      if (context.state === 'suspended') await context.resume();

      let startAt = context.currentTime + 0.05;
      for (let repetition = 0; repetition < 3; repetition += 1) {
        const oscillator = context.createOscillator();
        const volume = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(880, startAt);
        volume.gain.setValueAtTime(0.001, startAt);
        volume.gain.exponentialRampToValueAtTime(0.18, startAt + 0.02);
        volume.gain.setValueAtTime(0.18, startAt + 0.46);
        volume.gain.exponentialRampToValueAtTime(0.001, startAt + 0.5);
        oscillator.connect(volume);
        volume.connect(context.destination);
        oscillator.start(startAt);
        oscillator.stop(startAt + 0.5);
        startAt += 0.8;
      }
      setAudioError('');
    } catch (playError) {
      console.error('Não foi possível tocar o alerta de pedidos:', playError);
      setAudioError('Não foi possível tocar o alerta. Verifique as permissões de áudio do navegador.');
    }
  }, []);

  useEffect(() => {
    if (!adminToken) return;
    let active = true;
    let intervalId = 0;
    let pollInFlight = false;

    const pollNewOrders = async () => {
      if (pollInFlight) return;
      pollInFlight = true;
      try {
        const latestNewOrders = await requestOrders(adminToken, 'novo');
        if (!active) return;
        const newArrivals = latestNewOrders.filter((order) => !knownOrderIdsRef.current.has(order._id));
        latestNewOrders.forEach((order) => knownOrderIdsRef.current.add(order._id));

        const latestIds = new Set(latestNewOrders.map((order) => order._id));
        const retainedOrders = ordersRef.current.filter((order) =>
          order.status !== 'novo' || latestIds.has(order._id),
        );
        const mergedOrders = new Map(retainedOrders.map((order) => [order._id, order]));
        latestNewOrders.forEach((order) => mergedOrders.set(order._id, order));
        const nextOrders = [...mergedOrders.values()].sort(
          (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
        );
        commitOrders(nextOrders);
        if (!nextOrders.some((order) => order._id === selectedOrderIdRef.current)) {
          selectOrder(latestNewOrders[0]?._id ?? '');
        }
        setError('');
        if (hasLoadedOrdersRef.current && newArrivals.length > 0 && soundEnabledRef.current) {
          void playAlert();
        }
      } catch (pollError) {
        if (active) {
          console.error('Não foi possível atualizar a lista de pedidos:', pollError);
          setError(pollError instanceof Error ? pollError.message : 'Não foi possível carregar os pedidos.');
        }
      } finally {
        pollInFlight = false;
      }
    };

    const loadInitialOrders = async () => {
      try {
        const initialOrders = await requestOrders(adminToken);
        if (!active) return;
        const sortedOrders = initialOrders.sort(
          (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
        );
        knownOrderIdsRef.current = new Set(sortedOrders.map((order) => order._id));
        hasLoadedOrdersRef.current = true;
        commitOrders(sortedOrders);
        const firstNewOrder = sortedOrders.find((order) => order.status === 'novo');
        selectOrder(firstNewOrder?._id ?? sortedOrders[0]?._id ?? '');
        setError('');
        intervalId = window.setInterval(() => void pollNewOrders(), 5000);
      } catch (loadError) {
        if (active) {
          console.error('Não foi possível carregar os pedidos:', loadError);
          setError(loadError instanceof Error ? loadError.message : 'Não foi possível carregar os pedidos.');
        }
      }
    };

    void loadInitialOrders();
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [adminToken, playAlert]);

  const newOrderCount = orders.filter((order) => order.status === 'novo').length;
  const selectedOrder = orders.find((order) => order._id === selectedOrderId) ?? null;

  useEffect(() => {
    if (!adminToken) return;
    const baseTitle = 'PratoFit - Gestor de pedidos';
    document.title = baseTitle;
    if (newOrderCount === 0) return;
    let showAlert = true;
    const titleInterval = window.setInterval(() => {
      document.title = showAlert
        ? `🔔 ${newOrderCount} novo${newOrderCount === 1 ? '' : 's'} pedido${newOrderCount === 1 ? '' : 's'}!`
        : baseTitle;
      showAlert = !showAlert;
    }, 750);
    return () => {
      window.clearInterval(titleInterval);
      document.title = baseTitle;
    };
  }, [adminToken, newOrderCount]);

  useEffect(() => () => {
    void audioContextRef.current?.close();
  }, []);

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoginError('');
    setIsLoggingIn(true);
    try {
      const token = await adminLogin(password);
      setAdminToken(token);
      setPassword('');
    } catch (loginFailure) {
      setLoginError(loginFailure instanceof Error ? loginFailure.message : 'Não foi possível entrar no gestor.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const updateOrder = async (order: ManagerOrder, nextStatus: OrderStatus) => {
    setUpdatingOrderId(order._id);
    setError('');
    try {
      const isAccepting = nextStatus === 'aceito';
      const endpoint = isAccepting
        ? `/api/orders/${encodeURIComponent(order._id)}/accept`
        : `/api/orders/${encodeURIComponent(order._id)}/status`;
      const response = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        ...(isAccepting ? {} : { body: JSON.stringify({ status: nextStatus }) }),
      });
      const payload = await response.json() as { order?: ManagerOrder; error?: string };
      if (!response.ok || !payload.order) {
        throw new Error(payload.error || `Não foi possível atualizar o pedido (${response.status}).`);
      }
      const updatedOrder = payload.order;
      commitOrders(ordersRef.current.map((item) => item._id === order._id ? updatedOrder : item));
      selectOrder(order._id);
      if (isAccepting) window.setTimeout(() => window.print(), 350);
    } catch (updateError) {
      console.error('Não foi possível atualizar o pedido:', updateError);
      setError(updateError instanceof Error ? updateError.message : 'Não foi possível atualizar o pedido.');
    } finally {
      setUpdatingOrderId('');
    }
  };

  const handleLogout = () => {
    clearAdminSession();
    setAdminToken('');
    commitOrders([]);
    selectOrder('');
    knownOrderIdsRef.current.clear();
    hasLoadedOrdersRef.current = false;
  };

  const visibleOrders = orders.filter((order) => order.status === activeStatus);
  const orderTime = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Horário indisponível' : date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  };

  if (!adminToken) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
        <form onSubmit={handleLogin} className="w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl sm:p-9">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-700">PratoFit</p>
          <h1 className="mt-2 text-3xl font-black text-slate-900">Gestor de pedidos</h1>
          <p className="mt-2 text-sm text-slate-600">Entre com a senha administrativa para acompanhar os pedidos.</p>
          <label htmlFor="manager-password" className="mt-6 block text-sm font-bold text-slate-800">Senha do administrador</label>
          <input
            id="manager-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
            className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 px-4 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
          />
          {loginError && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{loginError}</p>}
          <button type="submit" disabled={isLoggingIn} className="mt-5 min-h-12 w-full rounded-xl bg-emerald-700 px-5 font-black text-white hover:bg-emerald-800 disabled:opacity-60">
            {isLoggingIn ? 'Entrando...' : 'Entrar'}
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 px-3 py-5 sm:px-6 sm:py-8">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-col gap-4 rounded-2xl bg-slate-950 p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">PratoFit</p>
            <h1 className="mt-1 text-2xl font-black sm:text-3xl">Gestor de pedidos</h1>
            <p className="mt-1 text-sm text-slate-300">Atualização automática a cada 5 segundos.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {newOrderCount > 0 && <span className="rounded-full bg-red-600 px-3 py-2 text-sm font-black text-white">🔔 {newOrderCount} novo{newOrderCount === 1 ? '' : 's'}</span>}
            <button type="button" onClick={() => { setIsSoundEnabled(true); void playAlert(); }} className="min-h-11 rounded-xl bg-emerald-600 px-4 text-sm font-bold hover:bg-emerald-500">
              Ativar som
            </button>
            <button type="button" onClick={() => setIsSoundEnabled(false)} className="min-h-11 rounded-xl border border-slate-600 px-4 text-sm font-bold hover:bg-slate-800">
              Silenciar
            </button>
            <button type="button" onClick={() => void playAlert()} className="min-h-11 rounded-xl border border-slate-600 px-4 text-sm font-bold hover:bg-slate-800">
              Testar som
            </button>
            <button type="button" onClick={handleLogout} className="min-h-11 rounded-xl bg-white px-4 text-sm font-bold text-slate-900 hover:bg-slate-200">
              Sair
            </button>
          </div>
        </header>

        {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800">{error}</p>}
        {audioError && <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">{audioError}</p>}
        <p className={`mt-4 inline-flex rounded-full px-3 py-1 text-sm font-bold ${isSoundEnabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
          {isSoundEnabled ? 'Alerta sonoro ativado' : 'Alerta sonoro silenciado'}
        </p>

        <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.4fr)]">
          <section className="min-w-0">
            <nav aria-label="Filtrar pedidos por status" className="flex gap-2 overflow-x-auto pb-2">
              {ORDER_STATUSES.map((status) => {
                const count = orders.filter((order) => order.status === status).length;
                return (
                  <button
                    type="button"
                    key={status}
                    onClick={() => setActiveStatus(status)}
                    className={`min-h-11 shrink-0 rounded-xl px-3 text-sm font-bold ${activeStatus === status ? 'bg-emerald-700 text-white' : 'bg-white text-slate-700 shadow-sm'}`}
                  >
                    {STATUS_LABELS[status]} <span className="ml-1 opacity-80">{count}</span>
                  </button>
                );
              })}
            </nav>
            <div className="mt-2 space-y-3">
              {visibleOrders.length === 0 && (
                <p className="rounded-2xl bg-white p-7 text-center font-medium text-slate-600">
                  Nenhum pedido em “{STATUS_LABELS[activeStatus]}”.
                </p>
              )}
              {visibleOrders.map((order) => (
                <button
                  type="button"
                  key={order._id}
                  onClick={() => selectOrder(order._id)}
                  className={`w-full rounded-2xl border p-4 text-left shadow-sm ${selectedOrderId === order._id ? 'border-emerald-600 bg-emerald-50' : 'border-slate-200 bg-white hover:border-emerald-300'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-black text-slate-900">#{order.code || order.orderCode}</p>
                      <p className="mt-1 truncate font-semibold text-slate-800">{order.customerName || 'Cliente'}</p>
                      <p className="mt-1 text-xs text-slate-500">{orderTime(order.createdAt)} · {paymentLabel(order.paymentMethod)}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-black text-emerald-800">{formatCurrency(order.total)}</p>
                      <span className="mt-1 inline-block rounded-full bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600">{STATUS_LABELS[order.status as OrderStatus] ?? order.status}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="min-w-0">
            {selectedOrder ? (
              <article className="rounded-2xl bg-white p-4 shadow-sm sm:p-6">
                <header className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Pedido selecionado</p>
                    <h2 className="mt-1 text-2xl font-black text-slate-900">#{selectedOrder.code || selectedOrder.orderCode}</h2>
                    <span className="mt-2 inline-flex rounded-full bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-800">{STATUS_LABELS[selectedOrder.status as OrderStatus] ?? selectedOrder.status}</span>
                  </div>
                  <p className="text-xl font-black text-emerald-800">{formatCurrency(selectedOrder.total)}</p>
                </header>

                <div className="mt-5 grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
                  <p><strong>Cliente:</strong> {selectedOrder.customerName || 'Não informado'}</p>
                  <p><strong>Telefone:</strong> {selectedOrder.customerPhone || 'Não informado'}</p>
                  <p className="sm:col-span-2"><strong>Endereço:</strong> {selectedOrder.customerAddress || 'Retirada na loja'}</p>
                  <p><strong>Pagamento:</strong> {paymentLabel(selectedOrder.paymentMethod)} (Pago)</p>
                  <p><strong>Hora:</strong> {orderTime(selectedOrder.createdAt)}</p>
                </div>

                <h3 className="mt-5 font-black text-slate-900">Itens do pedido</h3>
                <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100 px-4">
                  {selectedOrder.items.map((item, index) => (
                    <li key={`${selectedOrder._id}-${index}`} className="py-3">
                      <div className="flex justify-between gap-3">
                        <p className="font-bold text-slate-800">{item.quantity}x {item.title}</p>
                        <p className="shrink-0 text-sm font-semibold text-slate-700">{formatCurrency(item.price * item.quantity)}</p>
                      </div>
                      {item.complements.map((complement, complementIndex) => {
                        const name = typeof complement === 'string'
                          ? complement
                          : complement.name || complement.nome || '';
                        return name ? <p key={`${name}-${complementIndex}`} className="mt-1 pl-3 text-sm text-slate-600">+ {name}</p> : null;
                      })}
                      {!item.complements.length && item.details && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{item.details}</p>}
                    </li>
                  ))}
                </ul>

                <div className="mt-5 flex flex-wrap gap-2">
                  {selectedOrder.status === 'novo' && (
                    <button type="button" disabled={updatingOrderId === selectedOrder._id} onClick={() => void updateOrder(selectedOrder, 'aceito')} className="min-h-12 rounded-xl bg-emerald-700 px-5 font-black text-white hover:bg-emerald-800 disabled:opacity-60">
                      {updatingOrderId === selectedOrder._id ? 'Aceitando...' : 'ACEITAR'}
                    </button>
                  )}
                  {selectedOrder.status === 'aceito' && (
                    <button type="button" disabled={updatingOrderId === selectedOrder._id} onClick={() => void updateOrder(selectedOrder, 'em_preparo')} className="min-h-12 rounded-xl bg-amber-600 px-5 font-black text-white disabled:opacity-60">
                      Iniciar preparo
                    </button>
                  )}
                  {selectedOrder.status === 'em_preparo' && (
                    <button type="button" disabled={updatingOrderId === selectedOrder._id} onClick={() => void updateOrder(selectedOrder, 'pronto')} className="min-h-12 rounded-xl bg-blue-700 px-5 font-black text-white disabled:opacity-60">
                      Marcar pronto
                    </button>
                  )}
                  {selectedOrder.status === 'pronto' && (
                    <button type="button" disabled={updatingOrderId === selectedOrder._id} onClick={() => void updateOrder(selectedOrder, 'entregue')} className="min-h-12 rounded-xl bg-slate-900 px-5 font-black text-white disabled:opacity-60">
                      Marcar entregue
                    </button>
                  )}
                  {selectedOrder.status === 'entregue' && <span className="self-center text-sm font-bold text-slate-500">Pedido entregue</span>}
                </div>

                <OrderReceipt
                  order={selectedOrder}
                  pickupAddress={`${PICKUP_INFO.address}, ${PICKUP_INFO.city}`}
                  onPrint={() => window.print()}
                />
              </article>
            ) : (
              <div className="flex min-h-64 items-center justify-center rounded-2xl bg-white p-8 text-center text-slate-500 shadow-sm">
                Selecione um pedido para ver os detalhes.
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
};

export default OrderManager;
