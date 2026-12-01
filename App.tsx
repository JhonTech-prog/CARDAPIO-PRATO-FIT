
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { APP_NAME, MENU_ITEMS } from './constants';
import { MenuItem, CartItem, KitDefinition } from './types';
import { erpService, isErpConfigured } from './services/erpService';
import MenuCard from './components/MenuCard';
import DishDetailsModal from './components/DishDetailsModal';
import CartSheet from './components/CartSheet';
import AddedToCartDialog from './components/AddedToCartDialog';
import KitSelector from './components/KitSelector';
import AIChef from './components/AIChef';
import CheckoutModal from './components/CheckoutModal';
import ReceiptPage from './components/ReceiptPage';
import LimitReachedModal from './components/LimitReachedModal';
import AdminPanel from './components/AdminPanel';
import MobileStockEntry from './components/MobileStockEntry';
import OfertasDoDia, { horarioAlmocoStatus } from './components/OfertasDoDia';
import CustomerAccountModal from './components/CustomerAccountModal';
import OrderManager from './components/OrderManager';
import { adminLogin, clearAdminSession } from './services/customerService';
import {
  fetchSharedHighlights,
  fetchSharedMenu,
  saveSharedHighlights,
  saveSharedMenu,
} from './services/adminCatalogService';
import { HORARIO_ALMOCO, KIT_5, KIT_20, PRATOS_PARA_KIT_20, PRATOS_QUENTES } from './data/ofertas';
import {
  DEFAULT_ADMIN_SETTINGS,
  MenuCategory,
  MenuHighlight,
  loadAdminSettings,
  loadStoreStatus,
  mergeSavedMenuItems,
  saveAdminSettings,
  saveStoreStatus,
  StoreStatus,
} from './data/adminSettings';
import { ShoppingBag, Search, ArrowLeft, PackageCheck, Lock, ShieldCheck, UserRound, ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';

const OFERTAS_STORAGE_KEY = 'pratofit-ofertas-status';
const CART_STORAGE_KEY = 'pratofit-carrinho';
const STATUS_OFERTAS_PADRAO: Record<string, boolean> = {
  [KIT_5.id]: KIT_5.ativo,
  [KIT_20.id]: KIT_20.ativo,
  ...Object.fromEntries(PRATOS_PARA_KIT_20.map((prato) => [prato.id, prato.ativo])),
  ...Object.fromEntries(PRATOS_QUENTES.map((prato) => [prato.id, prato.ativo])),
};

interface CheckoutSnapshot {
  items: CartItem[];
  selectedKit: KitDefinition | null;
  isOfferCheckout: boolean;
  freeDelivery: boolean;
}

const mergeCartItems = (current: CartItem[], nextItem: CartItem): CartItem[] => {
  const existing = current.find((item) => item.id === nextItem.id);
  if (existing) {
    return current.map((item) => item.id === nextItem.id
      ? { ...item, quantity: item.quantity + nextItem.quantity }
      : item);
  }
  return [...current, nextItem];
};

const offerDefinitionForItems = (items: CartItem[]): KitDefinition => {
  const totalMeals = items.reduce((total, item) => total + item.quantity, 0);
  const price = items.reduce((total, item) => total + (item.basePrice ?? item.price) * item.quantity, 0);
  return {
    id: 'ofertas-do-dia',
    name: 'Ofertas do Dia',
    totalMeals,
    price,
    pricePerMeal: totalMeals ? price / totalMeals : 0,
  };
};

const getLocalMenuItems = (): MenuItem[] => {
  const adminSettings = loadAdminSettings();
  return mergeSavedMenuItems(MENU_ITEMS, adminSettings.menuItems, adminSettings.excludedMenuIds);
};

const slugifyCategory = (name: string) =>
  name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const categorySectionId = (name: string) => `categoria-${slugifyCategory(name)}`;

const categoryUrl = (name: string) => `/categoria/${slugifyCategory(name)}`;

const categorySlugFromPath = () => {
  if (typeof window === 'undefined') return null;
  const match = window.location.pathname.match(/^\/categoria\/([^/]+)\/?$/i);
  if (!match) return null;
  try {
    return slugifyCategory(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
};

const horaDecimal = (valor: string) => {
  const [hora, minuto] = valor.split(':').map(Number);
  return (hora || 0) + (minuto || 0) / 60;
};

const moeda = (valor: number) =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const precoDestaque = (highlight: MenuHighlight, item: MenuItem) => {
  const normalPrice = highlight.precoNormal ?? item.price;
  const discountPrice = highlight.precoDesconto;
  const hasDiscount = typeof discountPrice === 'number'
    && discountPrice > 0
    && discountPrice < normalPrice;
  return {
    normalPrice,
    finalPrice: hasDiscount && typeof discountPrice === 'number' ? discountPrice : normalPrice,
    hasDiscount,
  };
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
  const [menuItems, setMenuItems] = useState<MenuItem[]>(getLocalMenuItems);
  const [adminSettings, setAdminSettings] = useState(() => {
    const localSettings = loadAdminSettings();
    return {
      ...DEFAULT_ADMIN_SETTINGS,
      ...localSettings,
      highlights: Array.isArray(localSettings.highlights) ? localSettings.highlights : DEFAULT_ADMIN_SETTINGS.highlights,
    };
  });
  const menuCategories = adminSettings.categories;
  const [selectedKit, setSelectedKit] = useState<KitDefinition | null>(null);
  const [selectedMenuCategory, setSelectedMenuCategory] = useState('Todas');
  const [selectedDish, setSelectedDish] = useState<MenuItem | null>(null);
  const [selectedDishContext, setSelectedDishContext] = useState<'kit' | 'catalog'>('kit');
  const [selectedDishPromotionLabel, setSelectedDishPromotionLabel] = useState<string | null>(null);
  const [dishMaxQuantity, setDishMaxQuantity] = useState(1);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [offerCartItems, setOfferCartItems] = useState<CartItem[]>([]);
  const featuredCarouselRef = useRef<HTMLDivElement>(null);
  const menuSyncQueue = useRef<Promise<void>>(Promise.resolve());
  const highlightsSyncQueue = useRef<Promise<void>>(Promise.resolve());
  const [adminSyncError, setAdminSyncError] = useState('');
  const [sharedMenuInitialized, setSharedMenuInitialized] = useState(false);
  const [sharedHighlightsInitialized, setSharedHighlightsInitialized] = useState(false);
  const [sharedCatalogLoaded, setSharedCatalogLoaded] = useState(false);
  const [cartMode, setCartMode] = useState<'kit' | 'offers'>('offers');
  const [showFullMenu, setShowFullMenu] = useState(false);
  const [categoryRouteSlug, setCategoryRouteSlug] = useState(categorySlugFromPath);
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
  const [addedItemName, setAddedItemName] = useState<string | null>(null);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [checkoutSnapshot, setCheckoutSnapshot] = useState<CheckoutSnapshot | null>(null);
  const [isLimitModalOpen, setIsLimitModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const isOrderManagerRoute = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return window.location.pathname.replace(/\/+$/, '') === '/gestor';
  }, []);
  const isReceiptRoute = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return window.location.pathname.startsWith('/receipt');
  }, []);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [isUsingLocalMenu, setIsUsingLocalMenu] = useState(false);
  const [storeStatus, setStoreStatus] = useState<StoreStatus>(loadStoreStatus);
  const [homeHotStatus, setHomeHotStatus] = useState(() => horarioAlmocoStatus({
    inicio: horaDecimal(adminSettings.horario.inicio),
    fim: horaDecimal(adminSettings.horario.fim),
    fusoHorario: HORARIO_ALMOCO.fusoHorario,
  }));

  const loadMenu = async () => {
    setIsLoadingData(true);
    setSharedCatalogLoaded(false);
    const localSettings = loadAdminSettings();
    let baseItems = MENU_ITEMS;
    try {
      if (isErpConfigured) {
        baseItems = await erpService.getOnlineMenu();
      }
    } catch (error) {
      console.error('ERP indisponível ao carregar a base do cardápio:', error);
    }

    let sharedMenu = null;
    try {
      sharedMenu = await fetchSharedMenu();
    } catch (error) {
      console.error('Não foi possível carregar o cardápio compartilhado:', error);
    }

    let sharedHighlights = null;
    try {
      sharedHighlights = await fetchSharedHighlights();
    } catch (error) {
      console.error('Não foi possível carregar os destaques compartilhados:', error);
    }

    const menuIsShared = sharedMenu?.initialized === true;
    const highlightsAreShared = sharedHighlights?.initialized === true;
    const nextSettings = {
      ...localSettings,
      menuItems: menuIsShared ? sharedMenu.items : localSettings.menuItems,
      excludedMenuIds: menuIsShared ? sharedMenu.excludedMenuIds : localSettings.excludedMenuIds,
      highlights: highlightsAreShared ? sharedHighlights.highlights : localSettings.highlights,
    };
    if (menuIsShared || highlightsAreShared) {
      try {
        saveAdminSettings(nextSettings);
      } catch (error) {
        console.warn('O catálogo foi carregado do servidor, mas não pôde ser armazenado em cache local:', error);
      }
    }
    setAdminSettings(nextSettings);
    setMenuItems(mergeSavedMenuItems(
      baseItems,
      menuIsShared ? sharedMenu.items : localSettings.menuItems,
      menuIsShared ? sharedMenu.excludedMenuIds : localSettings.excludedMenuIds,
    ));
    setSharedMenuInitialized(menuIsShared);
    setSharedHighlightsInitialized(highlightsAreShared);
    setSharedCatalogLoaded(true);
    setIsUsingLocalMenu(!menuIsShared);
    if (!menuIsShared) {
      console.warn('Cardápio compartilhado ainda não inicializado ou indisponível; usando dados locais.');
    }
    setIsLoadingData(false);
  };

  useEffect(() => {
    void loadMenu();
  }, []);

  useEffect(() => {
    const updateCategoryRoute = () => setCategoryRouteSlug(categorySlugFromPath());
    window.addEventListener('popstate', updateCategoryRoute);
    return () => window.removeEventListener('popstate', updateCategoryRoute);
  }, []);

  useEffect(() => {
    const updateHotStatus = () => setHomeHotStatus(horarioAlmocoStatus({
      inicio: horaDecimal(adminSettings.horario.inicio),
      fim: horaDecimal(adminSettings.horario.fim),
      fusoHorario: HORARIO_ALMOCO.fusoHorario,
    }));
    updateHotStatus();
    const timer = window.setInterval(updateHotStatus, 30_000);
    return () => window.clearInterval(timer);
  }, [adminSettings.horario.inicio, adminSettings.horario.fim]);

  useEffect(() => {
    try {
      window.localStorage.setItem(OFERTAS_STORAGE_KEY, JSON.stringify(offerStatuses));
    } catch (error) {
      console.error('Não foi possível salvar as pausas das ofertas:', error);
    }
  }, [offerStatuses]);

  const categorizedItems = useMemo<Record<string, MenuItem[]>>(() => {
    const groups: Record<string, MenuItem[]> = {};
    const pausedCategories = new Set(adminSettings.categories
      .filter((category) => !category.ativa && slugifyCategory(category.nome) !== 'destaques')
      .map((category) => category.nome));
    const filtered = menuItems.filter(item => 
      slugifyCategory(item.category) !== 'destaques'
      && !pausedCategories.has(item.category)
      && (selectedMenuCategory === 'Todas' || item.category === selectedMenuCategory)
      && (
        item.title.toLowerCase().includes(searchQuery.toLowerCase())
        || item.tags?.some(tag => tag.toLowerCase().includes(searchQuery.toLowerCase()))
      )
    );
    filtered.forEach(item => {
      if (!groups[item.category]) groups[item.category] = [];
      groups[item.category].push(item);
    });
    return Object.fromEntries(Object.entries(groups).sort(([left], [right]) => {
      const leftOrder = adminSettings.categories.find((category) => category.nome === left)?.ordem ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = adminSettings.categories.find((category) => category.nome === right)?.ordem ?? Number.MAX_SAFE_INTEGER;
      return leftOrder - rightOrder || left.localeCompare(right);
    }));
  }, [searchQuery, menuItems, adminSettings.categories, selectedMenuCategory]);

  const menuCategoryChips = useMemo(() => {
    const sortedCategories = adminSettings.categories
      .filter((category) => slugifyCategory(category.nome) !== 'destaques')
      .slice()
      .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome))
    const configured = sortedCategories.filter((category) => category.ativa).map((category) => category.nome);
    const known = new Set(sortedCategories.map((category) => category.nome));
    const legacy = [...new Set(menuItems.map((item) => item.category))]
      .filter((name) => !known.has(name) && slugifyCategory(name) !== 'destaques')
      .sort((a, b) => a.localeCompare(b));
    return [...new Set([...configured, ...legacy])];
  }, [adminSettings.categories, menuItems]);

  const activeCategorySections = adminSettings.categories
    .filter((category) => category.ativa && slugifyCategory(category.nome) !== 'destaques')
    .sort((left, right) => left.ordem - right.ordem || left.nome.localeCompare(right.nome))
    .map((category) => ({
      category,
      items: menuItems.filter((item) => item.category === category.nome && item.available && item.stock > 0),
    }))
    .filter((section) => section.items.length > 0);
  const normalizedName = (name: string) => slugifyCategory(name);
  const dessertsSection = activeCategorySections.find((section) => normalizedName(section.category.nome) === 'sobremesas');
  const beveragesSection = activeCategorySections.find((section) => normalizedName(section.category.nome) === 'bebidas');
  const orderedHomeCategorySections = [
    dessertsSection,
    beveragesSection,
    ...activeCategorySections.filter((section) => !['sobremesas', 'bebidas', 'pratos-quentes'].includes(normalizedName(section.category.nome))),
  ].filter((section): section is { category: MenuCategory; items: MenuItem[] } => Boolean(section));
  const kit20IsActive = !adminSettings.deletedComboIds.includes(adminSettings.kit20.id)
    && (offerStatuses[adminSettings.kit20.id] ?? KIT_20.ativo);
  const hotCategoryIsPaused = adminSettings.categories.some(
    (category) => normalizedName(category.nome) === 'pratos-quentes' && !category.ativa,
  );
  const activeHotOffers = (hotCategoryIsPaused ? [] : adminSettings.pratosQuentes)
    .filter((dish) => offerStatuses[dish.id] ?? dish.ativo)
    .slice(0, 3);
  const hotMenuItems = activeHotOffers.map((dish) => {
    const linkedItem = menuItems.find((item) => item.id === dish.menuItemId);
    const id = `hot-${dish.id}`;
    const active = offerStatuses[dish.id] ?? dish.ativo;
    const item: MenuItem = {
      id,
      externalProductId: linkedItem?.externalProductId ?? '',
      title: dish.nome,
      description: dish.descricao,
      price: dish.preco,
      serving: linkedItem?.serving ?? 'Prato quente',
      imageUrl: linkedItem?.imageUrl ?? '',
      category: 'Pratos Quentes',
      complements: linkedItem?.complements ?? [],
      tags: linkedItem?.tags ?? [],
      stock: linkedItem?.stock ?? 99,
      available: active && (linkedItem?.available ?? true),
    };
    return { offer: dish, item };
  });
  const hotDisplayItems = hotMenuItems.map(({ item }) => ({
    ...item,
    available: item.available && homeHotStatus === 'aberto',
  }));
  const pausedCategoryNames = new Set(adminSettings.categories
    .filter((category) => !category.ativa && slugifyCategory(category.nome) !== 'destaques')
    .map((category) => category.nome));
  const safeHighlights = Array.isArray(adminSettings.highlights)
    ? adminSettings.highlights
    : DEFAULT_ADMIN_SETTINGS.highlights;
  const featuredSlides = safeHighlights
    .map((highlight, index) => ({ highlight, defaultOrder: index + 1 }))
    .filter(({ highlight }) => Boolean(highlight?.ativo && highlight.menuItemId))
    .sort((a, b) => (a.highlight.ordem ?? a.defaultOrder) - (b.highlight.ordem ?? b.defaultOrder))
    .slice(0, 8)
    .flatMap(({ highlight }) => {
      const item = menuItems.find((menuItem) => menuItem.id === highlight.menuItemId);
      return item && item.available && item.stock > 0 && !pausedCategoryNames.has(item.category)
        ? [{ highlight, item }]
        : [];
    });
  const featuredItemIds = new Set<string>();
  const featuredItems = featuredSlides.flatMap(({ highlight, item }) => {
    if (featuredItemIds.has(item.id)) return [];
    featuredItemIds.add(item.id);
    return [{ highlight, item, ...precoDestaque(highlight, item) }];
  });
  const currentCategory = categoryRouteSlug
    ? adminSettings.categories.find((category) => category.ativa && slugifyCategory(category.nome) === categoryRouteSlug && categoryRouteSlug !== 'destaques')
    : undefined;
  const currentCategorySlug = currentCategory ? slugifyCategory(currentCategory.nome) : '';
  const currentCategoryItems = currentCategory
    ? menuItems.filter((item) => item.category === currentCategory.nome && item.available && item.stock > 0)
    : [];
  const showCurrentCategoryItems = currentCategorySlug !== 'pratos-quentes' || hotMenuItems.length === 0;
  const homeShortcuts: { label: string; icon: string; href: string; targetId: string }[] = [
    { label: 'Ofertas do Dia', icon: '🏷️', href: '#ofertas-do-dia', targetId: 'ofertas-do-dia' },
    ...(kit20IsActive ? [{ label: 'Entrega Grátis', icon: '🚚', href: '#entrega-gratis', targetId: 'entrega-gratis' }] : []),
    ...(hotMenuItems.length > 0 ? [{ label: 'Pratos Quentes', icon: '🍲', href: '#pratos-quentes', targetId: 'pratos-quentes' }] : []),
    ...(dessertsSection ? [{ label: dessertsSection.category.nome, icon: '🍰', href: categoryUrl(dessertsSection.category.nome), targetId: categorySectionId(dessertsSection.category.nome) }] : []),
    ...(beveragesSection ? [{ label: beveragesSection.category.nome, icon: '🥤', href: categoryUrl(beveragesSection.category.nome), targetId: categorySectionId(beveragesSection.category.nome) }] : []),
    {
      label: 'Kits',
      icon: '📦',
      href: categoryUrl('Kits'),
      targetId: activeCategorySections.some((section) => normalizedName(section.category.nome) === 'kits')
        ? categorySectionId('Kits')
        : 'ofertas-do-dia',
    },
    ...activeCategorySections
      .filter((section) => !['sobremesas', 'bebidas', 'pratos-quentes', 'kits'].includes(normalizedName(section.category.nome)))
      .map(({ category }) => ({
        label: category.nome,
        icon: '🍽️',
        href: categoryUrl(category.nome),
        targetId: categorySectionId(category.nome),
      })),
  ].filter((shortcut, index, list) =>
    list.findIndex((candidate) => normalizedName(candidate.label) === normalizedName(shortcut.label)) === index,
  );

  const totalSelectedItems = cartItems.reduce((acc, item) => acc + item.quantity, 0);
  const totalOfferCartItems = offerCartItems.reduce((acc, item) => acc + item.quantity, 0);
  const cartItemsForDisplay = cartMode === 'offers' ? offerCartItems : cartItems;
  const offerCartDefinition: KitDefinition = {
    id: 'ofertas-do-dia',
    name: 'Ofertas do Dia',
    totalMeals: totalOfferCartItems,
    price: offerCartItems.reduce((total, item) => total + (item.basePrice ?? item.price) * item.quantity, 0),
    pricePerMeal: totalOfferCartItems
      ? offerCartItems.reduce((total, item) => total + (item.basePrice ?? item.price) * item.quantity, 0) / totalOfferCartItems
      : 0,
  };
  const activeCartDefinition = cartMode === 'offers' ? offerCartDefinition : selectedKit;

  const addOfferToCart = (item: CartItem) => {
    setCartMode('offers');
    setOfferCartItems((previous) => mergeCartItems(previous, item));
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
    const currentSettings = adminSettings;
    const removedIds = [...MENU_ITEMS, ...menuItems, ...currentSettings.menuItems]
      .filter((item) => !itemIds.has(item.id))
      .map((item) => item.id);
    const excludedMenuIds = [...new Set([...currentSettings.excludedMenuIds, ...removedIds])];
    saveAdminSettings({ ...currentSettings, menuItems: items, excludedMenuIds });
    setAdminSettings((current) => ({ ...current, menuItems: items, excludedMenuIds }));
    setMenuItems(mergeSavedMenuItems(menuItems, items, excludedMenuIds));
    if (adminSessionToken) {
      menuSyncQueue.current = menuSyncQueue.current
        .catch(() => undefined)
        .then(async () => {
          try {
            await saveSharedMenu(items, excludedMenuIds, adminSessionToken);
            setSharedMenuInitialized(true);
            setAdminSyncError('');
          } catch (error) {
            console.error('Não foi possível sincronizar o cardápio:', error);
            setAdminSyncError('Salvo localmente, sem sincronizar - verifique conexão');
          }
        });
    }
  };

  const saveAdminHighlights = async (highlights: MenuHighlight[]) => {
    const currentSettings = adminSettings;
    const nextSettings = { ...currentSettings, highlights };
    saveAdminSettings(nextSettings);
    setAdminSettings((current) => ({ ...current, highlights }));
    if (!adminSessionToken) return;

    highlightsSyncQueue.current = highlightsSyncQueue.current
      .catch(() => undefined)
      .then(async () => {
        await saveSharedHighlights(highlights, adminSessionToken);
        setSharedHighlightsInitialized(true);
        setAdminSyncError('');
      });
    try {
      await highlightsSyncQueue.current;
    } catch (error) {
      console.error('Não foi possível sincronizar os destaques:', error);
      setAdminSyncError('Salvo localmente, sem sincronizar - verifique conexão');
      throw error;
    }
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

  const openDishDetails = (item: MenuItem) => {
    if (!selectedKit) return;
    const sourceItemId = item.id;
    const currentProductQuantity = cartItems
      .filter((cartItem) => (cartItem.sourceItemId ?? cartItem.id) === sourceItemId)
      .reduce((total, cartItem) => total + cartItem.quantity, 0);
    const availableByStock = item.stock - currentProductQuantity;
    const availableByKit = selectedKit.totalMeals - totalSelectedItems;
    const maxQuantity = Math.min(availableByStock, availableByKit);
    if (maxQuantity <= 0) {
      if (availableByKit <= 0) setIsLimitModalOpen(true);
      else alert('Poxa! Você já adicionou todas as unidades disponíveis deste prato.');
      return;
    }
    setDishMaxQuantity(maxQuantity);
    setSelectedDishContext('kit');
    setSelectedDishPromotionLabel(null);
    setSelectedDish(item);
  };

  const openCatalogDish = (item: MenuItem, priceOverride?: number, promotionLabel?: string) => {
    const alreadyInCart = offerCartItems
      .filter((cartItem) => (cartItem.sourceItemId ?? cartItem.id) === item.id)
      .reduce((total, cartItem) => total + cartItem.quantity, 0);
    const maxQuantity = item.stock - alreadyInCart;
    if (!item.available || maxQuantity <= 0) return;
    setDishMaxQuantity(maxQuantity);
    setSelectedDishContext('catalog');
    setSelectedDishPromotionLabel(promotionLabel ?? null);
    setSelectedDish(priceOverride === undefined ? item : { ...item, price: priceOverride });
  };

  const openFeaturedDish = (item: MenuItem) => {
    const featured = featuredItems.find((entry) => entry.item.id === item.id);
    if (!featured) return;
    openCatalogDish(
      featured.item,
      featured.finalPrice,
      featured.hasDiscount ? 'Promoção Destaques' : undefined,
    );
  };

  const quickAddCatalogItem = (
    item: MenuItem,
    priceOverride = item.price,
    promotionLabel?: string,
  ) => {
    const alreadyInCart = offerCartItems
      .filter((cartItem) => (cartItem.sourceItemId ?? cartItem.id) === item.id)
      .reduce((total, cartItem) => total + cartItem.quantity, 0);
    if (!item.available || alreadyInCart >= item.stock) return;

    const mandatoryComplements = (item.complements ?? []).filter(
      (complement) => complement.ativo && complement.tipo === 'obrigatorio',
    );
    if (mandatoryComplements.length > 0) {
      const requiredGroups = [...new Set(mandatoryComplements.map(
        (complement) => complement.grupo?.trim() || 'Escolha obrigatória',
      ))];
      const expectedTitle = promotionLabel ? `${item.title} - ${promotionLabel}` : item.title;
      const previousSelection = [...offerCartItems].reverse().find((cartItem) =>
        (cartItem.sourceItemId ?? cartItem.id) === item.id
        && cartItem.title === expectedTitle
        && (cartItem.basePrice ?? cartItem.price) === priceOverride
        && requiredGroups.every((group) => cartItem.selectedComplements?.some(
          (complement) => complement.tipo === 'obrigatorio'
            && (complement.grupo?.trim() || 'Escolha obrigatória') === group,
        )),
      );
      if (previousSelection) {
        addOfferToCart({ ...previousSelection, quantity: 1 });
        return;
      }
      openCatalogDish(item, priceOverride, promotionLabel);
      return;
    }

    const title = promotionLabel ? `${item.title} - ${promotionLabel}` : item.title;
    const id = `${item.id}::${priceOverride}::${promotionLabel ?? ''}::[]::`;
    addOfferToCart({
      ...item,
      id,
      title,
      price: priceOverride,
      basePrice: priceOverride,
      sourceItemId: item.id,
      quantity: 1,
      selectedComplements: [],
      itemObservation: '',
    });
  };

  const quickAddFeaturedItem = (item: MenuItem) => {
    const featured = featuredItems.find((entry) => entry.item.id === item.id);
    if (!featured) return;
    quickAddCatalogItem(
      featured.item,
      featured.finalPrice,
      featured.hasDiscount ? 'Promoção Destaques' : undefined,
    );
  };

  const getFeaturedCartQuantity = (item: MenuItem) => {
    const featured = featuredItems.find((entry) => entry.item.id === item.id);
    if (!featured) return 0;
    const expectedTitle = featured.hasDiscount
      ? `${item.title} - Promoção Destaques`
      : item.title;
    return offerCartItems
      .filter((cartItem) =>
        (cartItem.sourceItemId ?? cartItem.id) === item.id
        && cartItem.title === expectedTitle
        && (cartItem.basePrice ?? cartItem.price) === featured.finalPrice,
      )
      .reduce((total, cartItem) => total + cartItem.quantity, 0);
  };

  const removeCatalogDish = (item: MenuItem) => {
    const lastMatchingSelection = [...offerCartItems].reverse().find(
      (cartItem) => (cartItem.sourceItemId ?? cartItem.id) === item.id,
    );
    if (lastMatchingSelection) updateOfferQuantity(lastMatchingSelection.id, -1);
  };

  const removeFeaturedDish = (item: MenuItem) => {
    const featured = featuredItems.find((entry) => entry.item.id === item.id);
    if (!featured) {
      removeCatalogDish(item);
      return;
    }
    const expectedTitle = featured.hasDiscount
      ? `${item.title} - Promoção Destaques`
      : item.title;
    const selection = [...offerCartItems].reverse().find((cartItem) =>
      (cartItem.sourceItemId ?? cartItem.id) === item.id
      && cartItem.title === expectedTitle
      && (cartItem.basePrice ?? cartItem.price) === featured.finalPrice,
    );
    if (selection) updateOfferQuantity(selection.id, -1);
  };

  const openCheckout = (snapshot?: CheckoutSnapshot) => {
    const items = snapshot?.items ?? [...cartItemsForDisplay];
    setCheckoutSnapshot(snapshot ?? {
      items,
      selectedKit: activeCartDefinition,
      isOfferCheckout: cartMode === 'offers',
      freeDelivery: cartMode === 'offers' && offerCartItems.some((item) => item.id === KIT_20.id),
    });
    setIsCartOpen(false);
    setIsCheckoutOpen(true);
  };

  const closeCheckout = () => {
    setIsCheckoutOpen(false);
    setCheckoutSnapshot(null);
  };

  const addToCart = (item: CartItem, checkoutNow = false) => {
    if (selectedDishContext === 'catalog') {
      const nextItems = mergeCartItems(offerCartItems, item);
      addOfferToCart(item);
      setSelectedDish(null);
      setSelectedDishPromotionLabel(null);
      if (checkoutNow) {
        setAddedItemName(null);
        openCheckout({
          items: nextItems,
          selectedKit: offerDefinitionForItems(nextItems),
          isOfferCheckout: true,
          freeDelivery: nextItems.some((cartItem) => cartItem.id === KIT_20.id),
        });
      } else {
        setAddedItemName(item.title);
      }
      return;
    }
    if (!selectedKit) return;
    const sourceItemId = item.sourceItemId ?? item.id;
    const currentProductQuantity = cartItems
      .filter((cartItem) => (cartItem.sourceItemId ?? cartItem.id) === sourceItemId)
      .reduce((total, cartItem) => total + cartItem.quantity, 0);
    if (item.stock <= currentProductQuantity || item.quantity > item.stock - currentProductQuantity) {
      alert('Poxa! Você já adicionou todas as unidades disponíveis deste prato.');
      return;
    }
    if (totalSelectedItems + item.quantity > selectedKit.totalMeals) {
        setIsLimitModalOpen(true);
        return;
    }
    const nextItems = mergeCartItems(cartItems, item);
    setCartItems(nextItems);
    setSelectedDish(null);
    setSelectedDishPromotionLabel(null);
    if (checkoutNow) {
      setAddedItemName(null);
      if (totalSelectedItems + item.quantity === selectedKit.totalMeals) {
        openCheckout({
          items: nextItems,
          selectedKit,
          isOfferCheckout: false,
          freeDelivery: false,
        });
      } else {
        setIsCartOpen(true);
      }
    } else {
      setAddedItemName(item.title);
    }
  };

  const updateQuantity = (id: string, delta: number) => {
    if (!selectedKit) return;
    if (delta > 0) {
        const cartItem = cartItems.find((item) => item.id === id);
        const sourceItemId = cartItem?.sourceItemId ?? id;
        const item = menuItems.find((menuItem) => menuItem.id === sourceItemId);
        if (!item || totalSelectedItems >= selectedKit.totalMeals) {
            if (totalSelectedItems >= selectedKit.totalMeals) setIsLimitModalOpen(true);
            return;
        }
        const currentProductQuantity = cartItems
          .filter((current) => (current.sourceItemId ?? current.id) === sourceItemId)
          .reduce((total, current) => total + current.quantity, 0);
        if (currentProductQuantity >= item.stock) return;
    }
    setCartItems(prev => prev.map(item => item.id === id ? { ...item, quantity: Math.max(0, item.quantity + delta) } : item).filter(item => item.quantity > 0));
  };

  const removeMenuItemFromCart = (item: MenuItem) => {
    const sourceItemId = item.id;
    const lastMatchingSelection = [...cartItems].reverse().find(
      (cartItem) => (cartItem.sourceItemId ?? cartItem.id) === sourceItemId,
    );
    if (lastMatchingSelection) updateQuantity(lastMatchingSelection.id, -1);
  };

  const navigateHome = () => {
    window.history.pushState({}, '', '/');
    setCategoryRouteSlug(null);
    setSelectedKit(null);
    setShowFullMenu(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const continueShopping = () => {
    setAddedItemName(null);
    setIsCartOpen(false);
    if (selectedKit) {
      window.history.pushState({}, '', '/');
      setCategoryRouteSlug(null);
      setShowFullMenu(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    navigateHome();
  };

  const finalizeAddedItem = () => {
    setAddedItemName(null);
    if (cartMode === 'kit' && selectedKit && totalSelectedItems < selectedKit.totalMeals) {
      setIsCartOpen(true);
      return;
    }
    openCheckout();
  };

  const clearCartAfterPayment = () => {
    setCartItems([]);
    setOfferCartItems([]);
    setSelectedKit(null);
    setCartMode('offers');
    setAddedItemName(null);
    setIsCartOpen(false);
    try {
      window.localStorage.removeItem(CART_STORAGE_KEY);
    } catch (error) {
      console.error('Não foi possível limpar o carrinho salvo neste navegador:', error);
    }
  };

  const scrollToSection = (event: React.MouseEvent<HTMLAnchorElement>, targetId: string) => {
    event.preventDefault();
    document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderCatalogCards = (
    items: MenuItem[],
    onSelect: (item: MenuItem) => void = openCatalogDish,
    onQuickAdd: (item: MenuItem) => void = quickAddCatalogItem,
    onRemove: (item: MenuItem) => void = removeCatalogDish,
    getQuantity: (item: MenuItem) => number = (item) => offerCartItems
      .filter((cartItem) => (cartItem.sourceItemId ?? cartItem.id) === item.id)
      .reduce((total, cartItem) => total + cartItem.quantity, 0),
  ) => (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((item) => {
        const quantity = getQuantity(item);
        return (
          <MenuCard
            key={item.id}
            item={item}
            onSelect={onSelect}
            onQuickAdd={onQuickAdd}
            onRemove={onRemove}
            isLimitReached={false}
            quantity={quantity}
            displayContext="catalog"
          />
        );
      })}
    </div>
  );

  const scrollFeaturedCarousel = (direction: -1 | 1) => {
    const carousel = featuredCarouselRef.current;
    if (carousel) carousel.scrollBy({ left: carousel.clientWidth * 0.85 * direction, behavior: 'smooth' });
  };

  const checkAdminPassword = async () => {
    setAdminLoginError('');
    try {
      const token = await adminLogin(adminPass);
      await loadMenu();
      setAdminSessionToken(token);
      setAdminSyncError('');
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

  if (isReceiptRoute) {
    return <ReceiptPage />;
  }

  if (isOrderManagerRoute) {
    return <OrderManager />;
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
        onSaveHighlights={saveAdminHighlights}
        sharedHighlights={adminSettings.highlights}
        sharedMenuInitialized={sharedMenuInitialized}
        sharedHighlightsInitialized={sharedHighlightsInitialized}
        sharedCatalogLoaded={sharedCatalogLoaded}
        syncError={adminSyncError}
        offerStatuses={offerStatuses}
        onToggleOffer={toggleOfferStatus}
        storeStatus={storeStatus}
        onStoreStatusChange={updateStoreStatus}
        onExit={() => {
            setAdminSettings(loadAdminSettings());
            setSelectedMenuCategory('Todas');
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
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-white">
      {selectedKit && !categoryRouteSlug && (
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
        {showFullMenu && !categoryRouteSlug && isUsingLocalMenu && (
          <div role="status" className="mx-auto mt-3 max-w-7xl px-4">
            <span className="inline-flex rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">Cardápio local</span>
          </div>
        )}
        {categoryRouteSlug ? (
          <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
            <header className="mb-5 flex items-center justify-between gap-4">
              <button type="button" onClick={navigateHome} className="flex min-h-11 items-center gap-2 text-sm font-bold text-emerald-800">
                <ArrowLeft size={17} /> Voltar para início
              </button>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setIsCustomerAccountOpen(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-50 px-3 text-sm font-bold text-slate-700" aria-label="Abrir Meus Dados">
                  <UserRound size={19} /><span className="hidden sm:inline">Meus Dados</span>
                </button>
                <button type="button" onClick={() => setIsCartOpen(true)} className="relative rounded-xl bg-emerald-50 p-3 text-emerald-700" aria-label="Abrir carrinho">
                  <ShoppingBag size={21} />
                  {totalOfferCartItems > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-orange-500 px-1.5 text-xs font-bold text-white">{totalOfferCartItems}</span>}
                </button>
              </div>
            </header>
            {isUsingLocalMenu && <p role="status" className="mb-4 inline-flex rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">Cardápio local</p>}
            {categoryRouteSlug === 'destaques' ? (
              <>
                <section className="relative mb-7 flex min-h-44 items-end overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-800 to-emerald-950 p-6 text-white sm:min-h-56 sm:p-8">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-100">Cardápio PratoFit</p>
                    <h1 className="mt-2 text-3xl font-black sm:text-4xl">Destaques</h1>
                    <p className="mt-2 max-w-2xl text-sm text-emerald-50">Confira os pratos em promoção.</p>
                  </div>
                </section>
                {featuredItems.length > 0
                  ? renderCatalogCards(
                    featuredItems.map(({ item, finalPrice }) => ({ ...item, price: finalPrice })),
                    openFeaturedDish,
                    quickAddFeaturedItem,
                    removeFeaturedDish,
                    getFeaturedCartQuantity,
                  )
                  : <p className="rounded-2xl bg-slate-50 p-6 text-center text-slate-600">Nenhum destaque ainda - adicione no Admin &gt; Destaques.</p>}
              </>
            ) : currentCategory ? (
              <>
                <section
                  className="relative mb-7 flex min-h-44 items-end overflow-hidden rounded-3xl bg-emerald-900 bg-cover bg-center p-6 text-white sm:min-h-56 sm:p-8"
                  style={currentCategory.foto ? { backgroundImage: `linear-gradient(90deg, rgba(2, 44, 34, .88), rgba(2, 44, 34, .22)), url("${currentCategory.foto}")` } : undefined}
                >
                  {!currentCategory.foto && <div className="absolute inset-0 bg-gradient-to-br from-emerald-800 to-emerald-950" />}
                  <div className="relative">
                    <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-100">Cardápio PratoFit</p>
                    <h1 className="mt-2 text-3xl font-black sm:text-4xl">{currentCategory.nome}</h1>
                    <p className="mt-2 max-w-2xl text-sm text-emerald-50">{currentCategory.descricao}</p>
                  </div>
                </section>
                {showCurrentCategoryItems && currentCategoryItems.length > 0
                  ? renderCatalogCards(currentCategoryItems)
                  : null}
                {currentCategorySlug === 'kits' && (
                  <section className="mt-7">
                    <div className="mb-4">
                      <h2 className="text-xl font-black text-slate-900">Ofertas de kits</h2>
                      <p className="text-sm text-slate-500">Kits fechados e opções para montar.</p>
                    </div>
                    <OfertasDoDia
                      displayMode="kits"
                      statusOfertas={offerStatuses}
                      onAdd={addOfferToCart}
                      onOpenAccount={() => setIsCustomerAccountOpen(true)}
                      onOpenCart={() => { setCartMode('offers'); setIsCartOpen(true); }}
                      onVerCardapio={() => setShowFullMenu(true)}
                      quantidadeCarrinho={totalOfferCartItems}
                    />
                  </section>
                )}
                {currentCategorySlug === 'pratos-quentes' && hotMenuItems.length > 0 && (
                  <section className="mt-7">
                    <div className="mb-4">
                      <h2 className="text-xl font-black text-slate-900">Pratos quentes do dia</h2>
                      <p className="mt-1 text-sm text-slate-500">Disponíveis das {adminSettings.horario.inicio} às {adminSettings.horario.fim}, horário de Brasília.</p>
                      {homeHotStatus !== 'aberto' && <p role="status" className="mt-2 font-bold text-amber-900">Indisponível agora</p>}
                    </div>
                    {renderCatalogCards(hotDisplayItems)}
                  </section>
                )}
                {currentCategoryItems.length === 0
                  && currentCategorySlug !== 'kits'
                  && (currentCategorySlug !== 'pratos-quentes' || hotMenuItems.length === 0)
                  && <p className="rounded-2xl bg-slate-50 p-6 text-center text-slate-600">Ainda não há pratos ativos nesta categoria.</p>}
              </>
            ) : (
              <section className="rounded-2xl bg-slate-50 p-8 text-center">
                <h1 className="text-2xl font-black text-slate-900">Categoria não encontrada</h1>
                <p className="mt-2 text-slate-600">Esta categoria pode ter sido pausada ou removida.</p>
                <button type="button" onClick={navigateHome} className="mt-5 min-h-11 rounded-xl bg-emerald-700 px-5 font-bold text-white">Voltar para início</button>
              </section>
            )}
          </div>
        ) : !showFullMenu ? (
          <>
            <section className="mx-auto w-full max-w-7xl px-4 pb-5 pt-4 sm:px-6">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h1 className="text-2xl font-black text-slate-900">Destaques</h1>
                <a href="/categoria/destaques" className="shrink-0 text-sm font-black text-emerald-800 hover:underline">Ver todos →</a>
              </div>
              {featuredItems.length > 0 ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => scrollFeaturedCarousel(-1)}
                    aria-label="Ver destaques anteriores"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-emerald-800 shadow-sm hover:bg-emerald-50"
                  >
                    <ChevronLeft size={22} />
                  </button>
                  <div ref={featuredCarouselRef} className="flex min-w-0 flex-1 snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth py-2">
                    {featuredItems.map(({ highlight, item, normalPrice, finalPrice, hasDiscount }) => {
                      const imageUrl = highlight.usarFotoPrato === false && highlight.foto
                        ? highlight.foto
                        : item.imageUrl || highlight.foto || '';
                      const discountPercent = hasDiscount
                        ? Math.round(((normalPrice - finalPrice) / normalPrice) * 100)
                        : 0;
                      const quantity = getFeaturedCartQuantity(item);
                      const totalProductQuantity = offerCartItems
                        .filter((cartItem) => (cartItem.sourceItemId ?? cartItem.id) === item.id)
                        .reduce((total, cartItem) => total + cartItem.quantity, 0);

                      return (
                        <article
                          key={highlight.id}
                          className="basis-[80%] shrink-0 snap-start overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg sm:basis-[47%] lg:basis-[calc((100%_-_3rem)/4)]"
                        >
                          <button
                            type="button"
                            onClick={() => openFeaturedDish(item)}
                            className="block w-full text-left"
                            aria-label={`Ver detalhes de ${item.title}`}
                          >
                            <div className="relative h-48 bg-gradient-to-br from-emerald-950 to-emerald-700 sm:h-52">
                              {imageUrl && <img src={imageUrl} alt={item.title} className="h-full w-full object-cover" />}
                              {hasDiscount && (
                                <span className="absolute right-3 top-3 rounded-full bg-red-600 px-3 py-1 text-sm font-black text-white shadow">
                                  -{discountPercent}% OFF
                                </span>
                              )}
                            </div>
                            <div className="space-y-2 p-4">
                              <h2 className="line-clamp-2 min-h-12 font-black text-slate-900">{item.title}</h2>
                              <p className="line-clamp-2 min-h-10 text-sm text-slate-600">{item.description}</p>
                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                                <span className="text-lg font-black text-emerald-700">{moeda(finalPrice)}</span>
                                {hasDiscount && <span className="text-sm font-bold text-slate-500 line-through">{moeda(normalPrice)}</span>}
                              </div>
                            </div>
                          </button>
                          <div className="flex items-center justify-end gap-3 px-4 pb-4">
                            <button
                              type="button"
                              onClick={() => removeFeaturedDish(item)}
                              disabled={quantity === 0}
                              aria-label={`Remover ${item.title} do carrinho`}
                              className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Minus size={17} />
                            </button>
                            <span className="min-w-5 text-center font-bold text-slate-800">{quantity}</span>
                            <button
                              type="button"
                              onClick={() => quickAddFeaturedItem(item)}
                              disabled={totalProductQuantity >= item.stock || !item.available}
                              aria-label={`Adicionar ${item.title} ao carrinho`}
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-700 text-white disabled:cursor-not-allowed disabled:bg-slate-300"
                            >
                              <Plus size={17} />
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => scrollFeaturedCarousel(1)}
                    aria-label="Ver próximos destaques"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-emerald-800 shadow-sm hover:bg-emerald-50"
                  >
                    <ChevronRight size={22} />
                  </button>
                </div>
              ) : (
                <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-600">
                  Nenhum destaque ainda - adicione no Admin &gt; Destaques
                </p>
              )}
            </section>

            <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
              <div className="flex items-center gap-3">
                <img src="https://i.postimg.cc/C1mfH4ML/LOGO-2.png" alt={APP_NAME} className="h-10 w-auto object-contain" />
                <span className="hidden text-sm font-black text-emerald-800 sm:inline">Cardápio Digital</span>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setIsCustomerAccountOpen(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-50 px-3 text-sm font-bold text-slate-700" aria-label="Abrir Meus Dados">
                  <UserRound size={19} /><span>Meus Dados</span>
                </button>
                <button type="button" onClick={() => setIsCartOpen(true)} className="relative rounded-xl bg-emerald-50 p-3 text-emerald-700" aria-label="Abrir carrinho">
                  <ShoppingBag size={21} />
                  {(cartMode === 'offers' ? totalOfferCartItems : totalSelectedItems) > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-orange-500 px-1.5 text-xs font-bold text-white">{cartMode === 'offers' ? totalOfferCartItems : totalSelectedItems}</span>}
                </button>
              </div>
            </header>

            {isUsingLocalMenu && <div role="status" className="mx-auto mb-3 max-w-7xl px-4"><span className="inline-flex rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">Cardápio local</span></div>}

            <nav className="sticky top-0 z-50 border-y border-slate-100 bg-white/95 shadow-sm backdrop-blur" aria-label="Atalhos do cardápio">
              <div className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 py-3 sm:px-6">
                {homeShortcuts.map((shortcut) => (
                  <a
                    key={shortcut.label}
                    href={shortcut.href}
                    onClick={(event) => scrollToSection(event, shortcut.targetId)}
                    className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full bg-slate-100 px-4 text-sm font-bold text-slate-700 transition hover:bg-emerald-100 hover:text-emerald-800"
                  >
                    <span aria-hidden="true">{shortcut.icon}</span>{shortcut.label}
                  </a>
                ))}
              </div>
            </nav>

            <div className="mx-auto w-full max-w-7xl space-y-8 px-4 py-6 sm:px-6 lg:px-8">
              <section id="ofertas-do-dia" className="scroll-mt-24">
                <div className="mb-4 flex items-end justify-between gap-3">
                  <div>
                    <h2 className="text-2xl font-black text-slate-900">Ofertas do Dia</h2>
                    <p className="mt-1 text-sm text-slate-500">Kits especiais para facilitar sua semana.</p>
                  </div>
                  <button type="button" onClick={() => setShowFullMenu(true)} className="shrink-0 text-sm font-black text-emerald-800">Ver tudo →</button>
                </div>
                <OfertasDoDia
                  displayMode="kits"
                  statusOfertas={offerStatuses}
                  onAdd={addOfferToCart}
                  onOpenAccount={() => setIsCustomerAccountOpen(true)}
                  onOpenCart={() => { setCartMode('offers'); setIsCartOpen(true); }}
                  onVerCardapio={() => setShowFullMenu(true)}
                  quantidadeCarrinho={totalOfferCartItems}
                />
              </section>

              {kit20IsActive && (
                <section id="entrega-gratis" className="scroll-mt-24 rounded-3xl border border-emerald-100 bg-emerald-50 p-5 sm:p-7">
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                      <p className="text-xs font-black uppercase tracking-[0.18em] text-emerald-800">🚚 Entrega grátis</p>
                      <h2 className="mt-2 text-2xl font-black text-slate-900">{adminSettings.kit20.nome}</h2>
                      <p className="mt-1 max-w-2xl text-sm text-slate-600">{adminSettings.kit20.descricao}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="text-xl font-black text-emerald-900">{moeda(adminSettings.kit20.preco)}</span>
                      <a href={categoryUrl('Kits')} className="inline-flex min-h-11 items-center rounded-xl bg-emerald-700 px-4 text-sm font-black text-white">Ver tudo →</a>
                    </div>
                  </div>
                </section>
              )}

              {hotMenuItems.length > 0 && (
                <section id="pratos-quentes" className="scroll-mt-24">
                  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h2 className="text-2xl font-black text-slate-900">Pratos Quentes</h2>
                      <p className="mt-1 text-sm text-slate-500">Disponíveis das {adminSettings.horario.inicio} às {adminSettings.horario.fim}, horário de Brasília.</p>
                    </div>
                    <div className="flex items-center gap-3">
                      {homeHotStatus !== 'aberto' && <span role="status" className="rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-900">Indisponível agora</span>}
                      <a href={categoryUrl('Pratos Quentes')} className="shrink-0 text-sm font-black text-emerald-800">Ver tudo →</a>
                    </div>
                  </div>
                  {renderCatalogCards(hotDisplayItems)}
                </section>
              )}

              {orderedHomeCategorySections.map(({ category, items }) => (
                <section key={category.id} id={categorySectionId(category.nome)} className="scroll-mt-24">
                  <div className="mb-4 flex items-end justify-between gap-3">
                    <div>
                      <h2 className="text-2xl font-black text-slate-900">{category.nome}</h2>
                      <p className="mt-1 text-sm text-slate-500">{category.descricao || `Confira os pratos de ${category.nome}.`}</p>
                    </div>
                    <a href={categoryUrl(category.nome)} className="shrink-0 text-sm font-black text-emerald-800">Ver tudo →</a>
                  </div>
                  {renderCatalogCards(items.slice(0, 4))}
                </section>
              ))}

              <button type="button" onClick={() => setShowFullMenu(true)} className="min-h-14 w-full rounded-2xl border-2 border-emerald-700 bg-white px-4 font-black text-emerald-800">
                VER CARDÁPIO COMPLETO
              </button>
            </div>
          </>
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
              <KitSelector onSelect={(kit) => { setCartMode('kit'); setSelectedKit(kit); setSelectedMenuCategory('Todas'); setCartItems([]); }} />
            </>
        ) : (
            <>
                <div className="mb-5 flex flex-wrap gap-2 overflow-x-auto pb-2">
                  <button type="button" onClick={() => setSelectedMenuCategory('Todas')} className={`min-h-10 rounded-full px-4 text-sm font-bold ${selectedMenuCategory === 'Todas' ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700'}`}>Todas</button>
                  {menuCategoryChips.map((category) => (
                    <button key={category} type="button" onClick={() => setSelectedMenuCategory(category)} className={`min-h-10 whitespace-nowrap rounded-full px-4 text-sm font-bold ${selectedMenuCategory === category ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700'}`}>
                      {category}
                    </button>
                  ))}
                </div>
                {selectedMenuCategory === 'Kits' ? (
                  <KitSelector onSelect={(kit) => { setCartMode('kit'); setSelectedKit(kit); setCartItems([]); setSelectedMenuCategory('Todas'); }} />
                ) : (
                  <>
                    <button onClick={() => { setSelectedKit(null); setSelectedMenuCategory('Todas'); }} className="mb-6 flex items-center gap-1 text-xs font-bold uppercase tracking-widest text-slate-400 transition-colors hover:text-emerald-600"><ArrowLeft size={14} /> Mudar meu plano</button>
                    {(Object.entries(categorizedItems) as [string, MenuItem[]][]).map(([category, categoryItems]) => (
                      <div key={category} className="mb-10 animate-fade-in-up">
                        <h2 className="mb-6 flex items-center gap-3 text-xl font-black text-slate-800"><span className="h-6 w-1.5 rounded-full bg-emerald-500" /> {category}</h2>
                        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                          {categoryItems.map((item) => {
                            const quantity = cartItems
                              .filter((cartItem) => (cartItem.sourceItemId ?? cartItem.id) === item.id)
                              .reduce((total, cartItem) => total + cartItem.quantity, 0);
                            return (
                              <MenuCard
                                key={item.id}
                                item={item}
                                onSelect={openDishDetails}
                                onRemove={removeMenuItemFromCart}
                                isLimitReached={totalSelectedItems >= selectedKit.totalMeals}
                                quantity={quantity}
                              />
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    {Object.keys(categorizedItems).length === 0 && <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">Nenhum prato nesta categoria.</p>}
                  </>
                )}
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
        onContinueShopping={continueShopping}
        onCheckout={() => openCheckout()}
        onClearCart={() => cartMode === 'offers' ? setOfferCartItems([]) : setCartItems([])}
      />
      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={closeCheckout}
        items={checkoutSnapshot?.items ?? cartItemsForDisplay}
        selectedKit={checkoutSnapshot?.selectedKit ?? activeCartDefinition}
        isOfferCheckout={checkoutSnapshot?.isOfferCheckout ?? cartMode === 'offers'}
        freeDelivery={checkoutSnapshot?.freeDelivery ?? (cartMode === 'offers' && offerCartItems.some((item) => item.id === KIT_20.id))}
        onPaymentApproved={clearCartAfterPayment}
      />
      <CustomerAccountModal isOpen={isCustomerAccountOpen} onClose={() => setIsCustomerAccountOpen(false)} />
      {selectedDish && (
        <DishDetailsModal
          key={selectedDish.id}
          item={selectedDish}
          maxQuantity={dishMaxQuantity}
          onClose={() => { setSelectedDish(null); setSelectedDishPromotionLabel(null); }}
          onAdd={(item) => addToCart(item)}
          onBuyNow={(item) => addToCart(item, true)}
          promotionLabel={selectedDishPromotionLabel}
          quantityLimitContext={selectedDishContext === 'kit' ? 'neste kit' : 'no estoque atual'}
        />
      )}
      {addedItemName && (
        <AddedToCartDialog
          itemName={addedItemName}
          onContinueShopping={continueShopping}
          onCheckout={finalizeAddedItem}
          onClose={() => setAddedItemName(null)}
        />
      )}
      {selectedKit && <LimitReachedModal isOpen={isLimitModalOpen} onClose={() => setIsLimitModalOpen(false)} onCheckout={() => { setIsLimitModalOpen(false); openCheckout(); }} totalMeals={selectedKit.totalMeals} />}
    </div>
  );
};

export default App;