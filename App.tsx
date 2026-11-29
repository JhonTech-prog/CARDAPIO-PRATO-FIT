
import React, { useState, useMemo, useEffect } from 'react';
import { APP_NAME, MENU_ITEMS } from './constants';
import { MenuItem, CartItem, KitDefinition } from './types';
import { erpService } from './services/erpService';
import MenuCard from './components/MenuCard';
import CartSheet from './components/CartSheet';
import KitSelector from './components/KitSelector';
import AIChef from './components/AIChef';
import CheckoutModal from './components/CheckoutModal';
import ReceiptPage from './components/ReceiptPage';
import LimitReachedModal from './components/LimitReachedModal';
import AdminPanel from './components/AdminPanel';
import MobileStockEntry from './components/MobileStockEntry';
import OfertasDoDia from './components/OfertasDoDia';
import CustomerAccountModal from './components/CustomerAccountModal';
import { adminLogin, clearAdminSession } from './services/customerService';
import { KIT_5, KIT_20, PRATOS_PARA_KIT_20, PRATOS_QUENTES } from './data/ofertas';
import {
  loadAdminSettings,
  loadStoreStatus,
  mergeSavedMenuItems,
  saveAdminSettings,
  saveStoreStatus,
  StoreStatus,
} from './data/adminSettings';
import { ShoppingBag, Search, ArrowLeft, PackageCheck, Lock, ShieldCheck, UserRound } from 'lucide-react';

const OFERTAS_STORAGE_KEY = 'pratofit-ofertas-status';
const STATUS_OFERTAS_PADRAO: Record<string, boolean> = {
  [KIT_5.id]: KIT_5.ativo,
  [KIT_20.id]: KIT_20.ativo,
  ...Object.fromEntries(PRATOS_PARA_KIT_20.map((prato) => [prato.id, prato.ativo])),
  ...Object.fromEntries(PRATOS_QUENTES.map((prato) => [prato.id, prato.ativo])),
};

const App: React.FC = () => {
  // Detecta subdomínio de estoque mobile (estoque.pratofit.com.br)
  const isMobileStockDomain = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const host = window.location.hostname.toLowerCase();
    
    // Detecta subdomínio estoque.pratofit.com.br ou estoque-pratofit
    const isStockDomain = host.startsWith('estoque.') || host.includes('estoque-');
    
    // Para testes locais: acesse http://localhost:3000/?estoque=true
    const isStockParam = new URLSearchParams(window.location.search).get('estoque') === 'true';
    
    return isStockDomain || isStockParam;
  }, []);

  const isSubdomainAdmin = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const host = window.location.hostname.toLowerCase();
    const path = window.location.pathname.toLowerCase();
    
    // Detecta subdomínio admin.pratofit.com.br ou admin-pratofit
    const isAdminDomain = host.startsWith('admin.') || host.includes('admin-');
    
    // Para testes locais: acesse http://localhost:3000/?admin=true
    const isAdminParam = new URLSearchParams(window.location.search).get('admin') === 'true';
    
    // Para testes: acesse http://localhost:3000/admin
    const isAdminPath = path.startsWith('/admin');
    
    return isAdminDomain || isAdminParam || isAdminPath;
  }, []);

  const [isAdminMode, setIsAdminMode] = useState(false);
  const [adminPass, setAdminPass] = useState('');
  const [adminLoginError, setAdminLoginError] = useState('');
  const [adminSessionToken, setAdminSessionToken] = useState('');
  const [isCustomerAccountOpen, setIsCustomerAccountOpen] = useState(false);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [selectedKit, setSelectedKit] = useState<KitDefinition | null>(null);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [offerCartItems, setOfferCartItems] = useState<CartItem[]>([]);
  const [cartMode, setCartMode] = useState<'kit' | 'offers'>('offers');
  const [showFullMenu, setShowFullMenu] = useState(false);
  const [offerStatuses, setOfferStatuses] = useState<Record<string, boolean>>(() => {
    try {
      const saved = window.localStorage.getItem(OFERTAS_STORAGE_KEY);
      return saved ? { ...STATUS_OFERTAS_PADRAO, ...JSON.parse(saved) } : STATUS_OFERTAS_PADRAO;
    } catch (error) {
      console.error('Não foi possível carregar as pausas das ofertas:', error);
      return STATUS_OFERTAS_PADRAO;
    }
  });
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isLimitModalOpen, setIsLimitModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const isReceiptRoute = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return window.location.pathname.startsWith('/receipt');
  }, []);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [menuLoadError, setMenuLoadError] = useState('');
  const [storeStatus, setStoreStatus] = useState<StoreStatus>(loadStoreStatus);

  const loadMenu = async () => {
    setIsLoadingData(true);
    setMenuLoadError('');

    try {
      const onlineItems = await erpService.getOnlineMenu();
      const adminSettings = loadAdminSettings();
      setMenuItems(mergeSavedMenuItems(onlineItems, adminSettings.menuItems, adminSettings.excludedMenuIds));
    } catch (error) {
      console.error('Erro ao carregar cardápio do ERP:', error);
      setMenuItems([]);
      setMenuLoadError(error instanceof Error ? error.message : 'Não foi possível carregar o cardápio.');
    } finally {
      setIsLoadingData(false);
    }
  };

  useEffect(() => {
    void loadMenu();
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(OFERTAS_STORAGE_KEY, JSON.stringify(offerStatuses));
    } catch (error) {
      console.error('Não foi possível salvar as pausas das ofertas:', error);
    }
  }, [offerStatuses]);

  const categorizedItems = useMemo<Record<string, MenuItem[]>>(() => {
    const groups: Record<string, MenuItem[]> = {};
    const filtered = menuItems.filter(item => 
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.tags?.some(tag => tag.toLowerCase().includes(searchQuery.toLowerCase()))
    );
    filtered.forEach(item => {
      if (!groups[item.category]) groups[item.category] = [];
      groups[item.category].push(item);
    });
    return groups;
  }, [searchQuery, menuItems]);

  const totalSelectedItems = cartItems.reduce((acc, item) => acc + item.quantity, 0);
  const totalOfferCartItems = offerCartItems.reduce((acc, item) => acc + item.quantity, 0);
  const cartItemsForDisplay = cartMode === 'offers' ? offerCartItems : cartItems;
  const offerCartDefinition: KitDefinition = {
    id: 'ofertas-do-dia',
    name: 'Ofertas do Dia',
    totalMeals: totalOfferCartItems,
    price: offerCartItems.reduce((total, item) => total + item.price * item.quantity, 0),
    pricePerMeal: totalOfferCartItems
      ? offerCartItems.reduce((total, item) => total + item.price * item.quantity, 0) / totalOfferCartItems
      : 0,
  };
  const activeCartDefinition = cartMode === 'offers' ? offerCartDefinition : selectedKit;

  const addOfferToCart = (item: CartItem) => {
    setCartMode('offers');
    setOfferCartItems((previous) => {
      const existing = previous.find((cartItem) => cartItem.id === item.id);
      if (existing) {
        return previous.map((cartItem) => cartItem.id === item.id
          ? { ...cartItem, quantity: cartItem.quantity + item.quantity }
          : cartItem);
      }
      return [...previous, item];
    });
  };

  const updateOfferQuantity = (id: string, delta: number) => {
    setOfferCartItems((previous) =>
      previous
        .map((item) => item.id === id ? { ...item, quantity: Math.max(0, item.quantity + delta) } : item)
        .filter((item) => item.quantity > 0),
    );
  };

  const toggleOfferStatus = (id: string) => {
    setOfferStatuses((previous) => ({ ...previous, [id]: !(previous[id] ?? true) }));
  };

  const saveAdminMenuItems = (items: MenuItem[]) => {
    const itemIds = new Set(items.map((item) => item.id));
    const currentSettings = loadAdminSettings();
    const removedIds = [...MENU_ITEMS, ...menuItems, ...currentSettings.menuItems]
      .filter((item) => !itemIds.has(item.id))
      .map((item) => item.id);
    const excludedMenuIds = [...new Set([...currentSettings.excludedMenuIds, ...removedIds])];
    saveAdminSettings({ ...currentSettings, menuItems: items, excludedMenuIds });
    setMenuItems(mergeSavedMenuItems(menuItems, items, excludedMenuIds));
  };

  const updateStoreStatus = (next: StoreStatus) => {
    try {
      saveStoreStatus(next);
      setStoreStatus(next);
    } catch (error) {
      console.error('Não foi possível salvar o status da loja:', error);
      alert('Não foi possível salvar o status da loja neste navegador.');
    }
  };

  const addToCart = (item: MenuItem) => {
    if (!selectedKit) return;
    
    // Verifica se o item está em estoque
    if (item.stock <= 0) {
        alert("😢 Desculpe! Este item está esgotado no momento.");
        return;
    }
    
    if (totalSelectedItems >= selectedKit.totalMeals) {
        setIsLimitModalOpen(true);
        return;
    }
    
    const currentQty = cartItems.find(i => i.id === item.id)?.quantity || 0;
    if (currentQty >= item.stock) {
        alert("Poxa! Você já adicionou todas as unidades disponíveis deste item.");
        return;
    }
    setCartItems(prev => {
      const existing = prev.find(i => i.id === item.id);
      if (existing) return prev.map(i => i.id === item.id ? { ...i, quantity: i.quantity + 1 } : i);
      return [...prev, { ...item, quantity: 1 }];
    });
    
    if (totalSelectedItems + 1 === selectedKit.totalMeals) {
      setTimeout(() => setIsLimitModalOpen(true), 300);
    }
  };

  const updateQuantity = (id: string, delta: number) => {
    if (!selectedKit) return;
    if (delta > 0) {
        const item = menuItems.find(i => i.id === id);
        if (!item || totalSelectedItems >= selectedKit.totalMeals) {
            if (totalSelectedItems >= selectedKit.totalMeals) setIsLimitModalOpen(true);
            return;
        }
        const currentQtyInCart = cartItems.find(i => i.id === id)?.quantity || 0;
        if (currentQtyInCart >= item.stock) return;
    }
    setCartItems(prev => prev.map(item => item.id === id ? { ...item, quantity: Math.max(0, item.quantity + delta) } : item).filter(item => item.quantity > 0));
  };

  const checkAdminPassword = async () => {
    setAdminLoginError('');
    try {
      const token = await adminLogin(adminPass);
      setAdminSessionToken(token);
      setIsAdminMode(true);
      setAdminPass('');
    } catch (error) {
      setAdminLoginError(error instanceof Error ? error.message : 'Não foi possível autenticar o administrador.');
      setAdminPass('');
    }
  };

  if (isLoadingData && showFullMenu) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-white">
        <div className="w-12 h-12 border-4 border-emerald-100 border-t-emerald-600 rounded-full animate-spin mb-4" />
        <p className="text-slate-400 font-bold uppercase tracking-widest text-[10px]">Carregando PratoFit...</p>
      </div>
    );
  }

  if (menuLoadError && showFullMenu) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-white p-6 text-center">
        <div className="max-w-md rounded-3xl border border-red-200 bg-red-50 p-8">
          <h1 className="text-xl font-black text-red-800">Não foi possível carregar o cardápio</h1>
          <p className="mt-3 text-sm text-red-700">{menuLoadError}</p>
          <button onClick={() => void loadMenu()} className="mt-6 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-black uppercase tracking-wider text-white hover:bg-emerald-700">
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  if (isReceiptRoute) {
    return <ReceiptPage />;
  }

  // Rota Mobile de Estoque
  if (isMobileStockDomain) {
    return <MobileStockEntry />;
  }

  if (isAdminMode) {
    return (
      <AdminPanel 
        items={menuItems} 
        adminToken={adminSessionToken}
        onSaveItems={saveAdminMenuItems}
        offerStatuses={offerStatuses}
        onToggleOffer={toggleOfferStatus}
        storeStatus={storeStatus}
        onStoreStatusChange={updateStoreStatus}
        onExit={() => {
            setIsAdminMode(false);
            setAdminSessionToken('');
            clearAdminSession();
            if (isSubdomainAdmin) {
                window.location.href = 'https://pratofit.com.br';
            }
        }} 
      />
    );
  }

  if (isSubdomainAdmin && !isAdminMode) {
    return (
      <div className="fixed inset-0 bg-[#0f172a] flex items-center justify-center p-6 z-[9999]">
        <div className="relative bg-white rounded-[3rem] shadow-2xl w-full max-w-md overflow-hidden animate-fade-in-up">
            <div className="p-12 text-center">
                <div className="mb-10">
                    <img src="https://i.postimg.cc/C1mfH4ML/LOGO-2.png" alt="Admin" className="h-16 mx-auto mb-6" />
                    <div className="inline-flex items-center gap-2 px-3 py-1 bg-slate-100 text-slate-500 rounded-full text-[9px] font-black uppercase tracking-widest mb-4">
                        <ShieldCheck size={12} className="text-emerald-600" /> Acesso Administrativo
                    </div>
                    <h3 className="text-2xl font-black text-slate-800">PratoFit Central</h3>
                </div>
                <div className="space-y-4">
                    <div className="relative group">
                        <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300" size={20} />
                        <input 
                            type="password" 
                            value={adminPass}
                            onChange={(e) => setAdminPass(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && checkAdminPassword()}
                            placeholder="Senha de acesso"
                            className="w-full pl-12 pr-6 py-4 border-2 border-slate-50 rounded-2xl outline-none focus:border-emerald-500 transition-all bg-slate-50 focus:bg-white text-center font-bold tracking-widest"
                            autoFocus
                        />
                    </div>
                    {adminLoginError && <p role="alert" className="text-sm font-semibold text-red-600">{adminLoginError}</p>}
                    <button onClick={checkAdminPassword} className="w-full bg-emerald-600 text-white py-4 rounded-2xl font-black uppercase tracking-widest hover:bg-emerald-700 transition-all shadow-xl active:scale-95">
                        Entrar no Painel
                    </button>
                    <a href="https://pratofit.com.br" className="text-slate-400 text-[10px] font-black uppercase tracking-widest hover:text-emerald-600 transition-colors pt-6 block text-center">
                        Voltar para a Loja Pública
                    </a>
                </div>
            </div>
        </div>
      </div>
    );
  }

  if (storeStatus.pausada) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-5 text-center">
        <section className="w-full max-w-lg rounded-3xl bg-white p-8 shadow-xl">
          <h1 className="text-3xl font-black text-slate-900">Loja temporariamente pausada</h1>
          {storeStatus.motivo && <p className="mt-4 text-slate-600">{storeStatus.motivo}</p>}
          {storeStatus.voltarAs && <p className="mt-2 font-bold text-emerald-700">Voltamos às {storeStatus.voltarAs}</p>}
          <a href="/?admin=true" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-emerald-700 px-5 font-bold text-white">Acesso administrativo</a>
        </section>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white flex flex-col relative overflow-x-hidden">
      {selectedKit && (
        <header className="bg-white shadow-sm sticky top-0 z-30">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between items-center py-4">
              <img 
                src="https://i.postimg.cc/C1mfH4ML/LOGO-2.png" 
                alt={APP_NAME} 
                className="h-12 w-auto object-contain cursor-pointer" 
                onClick={() => setSelectedKit(null)} 
              />
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setIsCustomerAccountOpen(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-50 px-3 text-sm font-bold text-slate-700" aria-label="Abrir Meus Dados">
                  <UserRound size={19} /><span className="hidden sm:inline">Meus Dados</span>
                </button>
                <button onClick={() => setIsCartOpen(true)} className="relative p-2 text-emerald-600 bg-emerald-50 rounded-full" aria-label="Abrir carrinho">
                  <ShoppingBag size={24} />
                  {totalSelectedItems > 0 && <span className="absolute top-0 right-0 inline-flex items-center justify-center px-2 py-1 text-[10px] font-bold text-white bg-orange-500 rounded-full translate-x-1/4 -translate-y-1/4">{totalSelectedItems}</span>}
                </button>
              </div>
            </div>
            <div className="pb-4 space-y-3">
              <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-3 flex justify-between items-center">
                  <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm"><PackageCheck size={18} /> {selectedKit.name}</div>
                  <div className="text-xs font-black text-emerald-700 bg-white px-2 py-1 rounded-full">{totalSelectedItems}/{selectedKit.totalMeals} pratos</div>
              </div>
              <div className="relative">
                  <Search className="absolute inset-y-0 left-3 flex items-center h-full text-slate-400" size={16} />
                  <input type="text" placeholder="Pesquisar marmitas..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full pl-10 pr-3 py-2 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500" />
              </div>
            </div>
          </div>
        </header>
      )}

      <main className={`flex-1 ${showFullMenu && selectedKit ? 'max-w-7xl mx-auto w-full px-4 pt-6' : ''}`}>
        {!showFullMenu ? (
            <OfertasDoDia
              statusOfertas={offerStatuses}
              onAdd={addOfferToCart}
              onOpenAccount={() => setIsCustomerAccountOpen(true)}
              onOpenCart={() => { setCartMode('offers'); setIsCartOpen(true); }}
              onVerCardapio={() => setShowFullMenu(true)}
              quantidadeCarrinho={totalOfferCartItems}
            />
        ) : !selectedKit ? (
            <>
              <div className="mx-auto mt-4 flex max-w-7xl items-center justify-between px-4">
                <button onClick={() => setShowFullMenu(false)} className="flex min-h-11 items-center gap-2 px-2 text-sm font-black text-emerald-700">
                  <ArrowLeft size={16} /> VOLTAR ÀS OFERTAS
                </button>
                <button type="button" onClick={() => setIsCustomerAccountOpen(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-100 px-3 text-sm font-bold text-slate-700">
                  <UserRound size={18} /> Meus Dados
                </button>
              </div>
              <KitSelector onSelect={(kit) => { setCartMode('kit'); setSelectedKit(kit); setCartItems([]); }} />
            </>
        ) : (
            <>
                <button onClick={() => setSelectedKit(null)} className="flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-emerald-600 transition-colors uppercase tracking-widest mb-6"><ArrowLeft size={14} /> Mudar meu plano</button>
                {(Object.entries(categorizedItems) as [string, MenuItem[]][]).map(([category, items]) => (
                <div key={category} className="mb-10 animate-fade-in-up">
                    <h2 className="text-xl font-black text-slate-800 mb-6 flex items-center gap-3"><span className="w-1.5 h-6 bg-emerald-500 rounded-full" /> {category}</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {items.map(item => (
                        <MenuCard 
                          key={item.id} 
                          item={item} 
                          onAdd={addToCart} 
                          onRemove={(it: MenuItem) => updateQuantity(it.id, -1)} 
                          isLimitReached={totalSelectedItems >= selectedKit.totalMeals} 
                          quantity={cartItems.find(i => i.id === item.id)?.quantity || 0} 
                        />
                    ))}
                    </div>
                </div>
                ))}
            </>
        )}
      </main>

      <footer className="py-20 bg-gray-50 border-t border-gray-100 text-center">
        <p className="text-slate-400 text-[10px] font-black uppercase tracking-[0.2em] mb-4">PratoFit Alimentação Saudável - Campina Grande/PB</p>
      </footer>

      <AIChef />
      <CartSheet
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cartItemsForDisplay}
        onUpdateQuantity={cartMode === 'offers' ? updateOfferQuantity : updateQuantity}
        selectedKit={activeCartDefinition}
        cartMode={cartMode}
        onChangeKit={() => { setSelectedKit(null); setShowFullMenu(true); }}
        onCheckout={() => { setIsCartOpen(false); setIsCheckoutOpen(true); }}
        onClearCart={() => cartMode === 'offers' ? setOfferCartItems([]) : setCartItems([])}
      />
      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        items={cartItemsForDisplay}
        selectedKit={activeCartDefinition}
        isOfferCheckout={cartMode === 'offers'}
        freeDelivery={cartMode === 'offers' && offerCartItems.some((item) => item.id === KIT_20.id)}
      />
      <CustomerAccountModal isOpen={isCustomerAccountOpen} onClose={() => setIsCustomerAccountOpen(false)} />
      {selectedKit && <LimitReachedModal isOpen={isLimitModalOpen} onClose={() => setIsLimitModalOpen(false)} onCheckout={() => { setIsLimitModalOpen(false); setIsCheckoutOpen(true); }} totalMeals={selectedKit.totalMeals} />}
    </div>
  );
};

export default App;