import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowLeft,
  Copy,
  LogOut,
  Package,
  PackageOpen,
  Pencil,
  Plus,
  Search,
  Store,
  Trash2,
} from 'lucide-react';
import { MENU_ITEMS } from '../constants';
import { MenuComplement, MenuItem } from '../types';
import { AdminCombo, AdminSettings, MenuCategory, MenuHighlight, StoreStatus, loadAdminSettings, saveAdminSettings } from '../data/adminSettings';
import IngredientsManager from './IngredientsManager';
import ImagePicker from './ImagePicker';
import { AdminCustomer, fetchAdminCustomers } from '../services/customerService';

type AdminTab = 'cardapio' | 'categorias' | 'ofertas' | 'destaques' | 'combos' | 'loja';
type ComboDraft = AdminCombo & { ativo: boolean };

interface AdminPanelProps {
  items: MenuItem[];
  adminToken: string;
  onSaveItems: (items: MenuItem[]) => void;
  onSaveHighlights: (highlights: MenuHighlight[]) => Promise<void>;
  sharedHighlights: MenuHighlight[];
  sharedMenuInitialized: boolean;
  sharedHighlightsInitialized: boolean;
  sharedCatalogLoaded: boolean;
  syncError: string;
  onExit: () => void;
  offerStatuses: Record<string, boolean>;
  onToggleOffer: (id: string) => void;
  storeStatus: StoreStatus;
  onStoreStatusChange: (status: StoreStatus) => void;
}

const moeda = (valor: number) =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const unirPratos = (items: MenuItem[]): MenuItem[] => {
  const porId = new Map<string, MenuItem>();
  [...MENU_ITEMS, ...items].forEach((item) => porId.set(item.id, item));
  return [...porId.values()];
};

const gerarId = (prefixo: string) =>
  `${prefixo}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const slugCategoria = (nome: string) =>
  nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const isDestaquesCategory = (nome: string) => slugCategoria(nome) === 'destaques';

const destaqueVazio = (slot: number): MenuHighlight => ({
  id: `destaque-slot-${slot + 1}`,
  menuItemId: '',
  titulo: '',
  subtitulo: '',
  ativo: false,
  foto: '',
  usarFotoPrato: true,
  precoNormal: null,
  precoDesconto: null,
  ordem: slot + 1,
});

const AdminPanel: React.FC<AdminPanelProps> = ({
  items,
  adminToken,
  onSaveItems,
  onSaveHighlights,
  sharedHighlights,
  sharedMenuInitialized,
  sharedHighlightsInitialized,
  sharedCatalogLoaded,
  syncError,
  onExit,
  offerStatuses,
  onToggleOffer,
  storeStatus,
  onStoreStatusChange,
}) => {
  const [aba, setAba] = useState<AdminTab>('cardapio');
  const [showIngredients, setShowIngredients] = useState(false);
  const [settings, setSettings] = useState<AdminSettings>(() => ({
    ...loadAdminSettings(),
    highlights: sharedHighlights,
  }));
  const migrationAttempted = useRef(false);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('Todas');
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [isNewItem, setIsNewItem] = useState(false);
  const [itemCategoryError, setItemCategoryError] = useState('');
  const [showQuickCategoryForm, setShowQuickCategoryForm] = useState(false);
  const [quickCategoryName, setQuickCategoryName] = useState('');
  const [quickCategoryOrder, setQuickCategoryOrder] = useState('');
  const [quickCategoryError, setQuickCategoryError] = useState('');
  const [categoryDraft, setCategoryDraft] = useState<MenuCategory | null>(null);
  const [isNewCategory, setIsNewCategory] = useState(false);
  const [comboDraft, setComboDraft] = useState<ComboDraft | null>(null);
  const [clientes, setClientes] = useState<AdminCustomer[]>([]);
  const [buscaClientes, setBuscaClientes] = useState('');
  const [clientesLoading, setClientesLoading] = useState(false);
  const [clientesError, setClientesError] = useState('');

  useEffect(() => {
    if (aba !== 'loja') return;
    let active = true;
    setClientesLoading(true);
    setClientesError('');
    fetchAdminCustomers(adminToken)
      .then((result) => {
        if (active) setClientes(result);
      })
      .catch((error: unknown) => {
        if (active) {
          setClientesError(error instanceof Error ? error.message : 'Não foi possível carregar os clientes.');
        }
      })
      .finally(() => {
        if (active) setClientesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [aba, adminToken]);

  useEffect(() => {
    setSettings((current) => ({ ...current, highlights: sharedHighlights }));
  }, [sharedHighlights]);

  useEffect(() => {
    if (!adminToken || !sharedCatalogLoaded || migrationAttempted.current) return;
    migrationAttempted.current = true;
    const localSettings = loadAdminSettings();
    if (!sharedMenuInitialized && (localSettings.menuItems.length || localSettings.excludedMenuIds.length)) {
      onSaveItems(items);
    }
    if (!sharedHighlightsInitialized && localSettings.highlights.length) {
      void onSaveHighlights(localSettings.highlights).catch((error: unknown) => {
        console.error('Não foi possível migrar os destaques locais:', error);
      });
    }
  }, [
    adminToken,
    items,
    onSaveHighlights,
    onSaveItems,
    sharedCatalogLoaded,
    sharedHighlightsInitialized,
    sharedMenuInitialized,
  ]);

  const pratos = useMemo(
    () => unirPratos(items).filter((prato) => !settings.excludedMenuIds.includes(prato.id)),
    [items, settings.excludedMenuIds],
  );
  const normalCategories = useMemo(
    () => settings.categories.filter((category) => !isDestaquesCategory(category.nome)),
    [settings.categories],
  );
  const categorias = useMemo(() => {
    const configured = [...normalCategories]
      .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome))
      .map((item) => item.nome);
    const known = new Set(configured);
    const legacy = [...new Set(pratos.map((prato) => prato.category))]
      .filter((name) => !known.has(name) && !isDestaquesCategory(name))
      .sort((a, b) => a.localeCompare(b));
    return [...configured, ...legacy];
  }, [normalCategories, pratos]);
  const destaqueRows = useMemo(
    () => settings.highlights
      .map((highlight, index) => ({ highlight, index }))
      .sort((a, b) => (a.highlight.ordem ?? a.index + 1) - (b.highlight.ordem ?? b.index + 1)),
    [settings.highlights],
  );
  const pratosFiltrados = pratos.filter((prato) =>
    prato.title.toLocaleLowerCase('pt-BR').includes(busca.toLocaleLowerCase('pt-BR'))
    && (categoria === 'Todas' || prato.category === categoria),
  );
  const pratosSelecionaveis = settings.pratosKit20;

  const persistSettings = (next: AdminSettings): boolean => {
    try {
      saveAdminSettings(next);
      setSettings(next);
      setErro('');
      if (next.highlights !== settings.highlights) {
        void onSaveHighlights(next.highlights).catch((error: unknown) => {
          console.error('Não foi possível sincronizar os destaques:', error);
        });
      }
      return true;
    } catch (error) {
      console.error('Não foi possível salvar as configurações administrativas:', error);
      setErro('Não foi possível salvar. Verifique o armazenamento deste navegador e tente novamente.');
      return false;
    }
  };

  const persistMenu = (next: MenuItem[]): boolean => {
    try {
      onSaveItems(next);
      setSettings(loadAdminSettings());
      setErro('');
      return true;
    } catch (error) {
      console.error('Não foi possível salvar o cardápio:', error);
      setErro('Não foi possível salvar o cardápio. Tente novamente.');
      return false;
    }
  };

  const updateSettings = (update: (current: AdminSettings) => AdminSettings) => {
    persistSettings(update(settings));
  };

  const updateHighlightSlot = (slot: number, patch: Partial<MenuHighlight>) => {
    updateSettings((current) => {
      const highlights = Array.from({ length: Math.max(current.highlights.length, slot + 1) }, (_, index) =>
        current.highlights[index] ?? destaqueVazio(index),
      );
      highlights[slot] = { ...highlights[slot], ...patch };
      return { ...current, highlights };
    });
  };

  const addHighlight = () => {
    if (settings.highlights.length >= 8) return;
    const ordem = Math.max(0, ...settings.highlights.map((highlight, index) => highlight.ordem ?? index + 1)) + 1;
    persistSettings({
      ...settings,
      highlights: [
        ...settings.highlights,
        { ...destaqueVazio(settings.highlights.length), id: gerarId('destaque'), ordem },
      ],
    });
  };

  const removeHighlight = (id: string) => {
    if (!window.confirm('Tem certeza que deseja remover este prato de Destaques?')) return;
    updateSettings((current) => ({
      ...current,
      highlights: current.highlights.filter((highlight) => highlight.id !== id),
    }));
  };

  const submitMenuItem = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingItem) return;
    const formData = new FormData(event.currentTarget);
    const selectedCategory = String(formData.get('categoria') ?? '').trim();
    if (!selectedCategory || !normalCategories.some((category) => category.nome === selectedCategory)) {
      setItemCategoryError('Escolha uma categoria antes de salvar o prato.');
      return;
    }
    setItemCategoryError('');
    const updated: MenuItem = {
      ...editingItem,
      title: String(formData.get('nome') ?? '').trim(),
      description: String(formData.get('descricao') ?? '').trim(),
      price: Number(formData.get('preco')),
      category: selectedCategory,
      imageUrl: String(formData.get('foto') ?? '').trim(),
      available: formData.get('ativo') === 'on',
      complements: (editingItem.complements ?? []).map((complement) => ({
        ...complement,
        nome: complement.nome.trim(),
        grupo: complement.grupo.trim(),
        preco: complement.tipo === 'observacao' ? 0 : Number(complement.preco) || 0,
      })),
      serving: editingItem.serving || '350g',
      stock: editingItem.stock || 99,
      tags: editingItem.tags ?? [],
    };
    const next = isNewItem
      ? [...pratos, updated]
      : pratos.map((prato) => prato.id === updated.id ? updated : prato);
    if (persistMenu(next)) {
      setEditingItem(null);
      setIsNewItem(false);
    }
  };

  const editMenuItem = (item: MenuItem) => {
    setEditingItem({ ...item });
    setIsNewItem(false);
    setItemCategoryError('');
    setShowQuickCategoryForm(false);
  };

  const startNewMenuItem = (item?: MenuItem) => {
    setEditingItem(item ?? {
      id: gerarId('prato'),
      externalProductId: '',
      title: '',
      description: '',
      price: 0,
      serving: '350g',
      imageUrl: '',
      category: '',
      tags: [],
      complements: [],
      stock: 99,
      available: true,
    });
    setIsNewItem(true);
    setItemCategoryError('');
    setShowQuickCategoryForm(false);
  };

  const addCategoryFromMenuForm = () => {
    const nome = quickCategoryName.trim();
    const ordem = Number(quickCategoryOrder);
    if (!nome) {
      setQuickCategoryError('Informe o nome da categoria.');
      return;
    }
    if (!Number.isInteger(ordem) || ordem < 1) {
      setQuickCategoryError('Informe uma ordem de exibição válida.');
      return;
    }
    if (settings.categories.some((category) =>
      category.nome.trim().toLocaleLowerCase('pt-BR') === nome.toLocaleLowerCase('pt-BR'),
    )) {
      setQuickCategoryError('Já existe uma categoria com esse nome.');
      return;
    }
    if (isDestaquesCategory(nome)) {
      setQuickCategoryError('"Destaques" é uma área especial e não pode ser cadastrada como categoria normal.');
      return;
    }

    const nextCategory: MenuCategory = {
      id: gerarId('categoria'),
      nome,
      descricao: '',
      ordem: ordem - 1,
      ativa: true,
      foto: '',
    };
    if (!persistSettings({ ...settings, categories: [...settings.categories, nextCategory] })) return;
    setEditingItem((current) => current ? { ...current, category: nome } : current);
    setQuickCategoryName('');
    setQuickCategoryOrder('');
    setQuickCategoryError('');
    setItemCategoryError('');
    setShowQuickCategoryForm(false);
  };

  const toggleMenuItem = (item: MenuItem) => {
    persistMenu(pratos.map((prato) =>
      prato.id === item.id ? { ...prato, available: !prato.available } : prato,
    ));
  };

  const duplicateMenuItem = (item: MenuItem) => {
    persistMenu([...pratos, {
      ...item,
      id: gerarId('prato'),
      externalProductId: '',
      title: `${item.title} (cópia)`,
      available: true,
      complements: item.complements?.map((complement) => ({ ...complement, id: gerarId('complemento') })) ?? [],
    }]);
  };

  const deleteMenuItem = (item: MenuItem) => {
    if (!window.confirm('Tem certeza?')) return;
    persistMenu(pratos.filter((prato) => prato.id !== item.id));
  };

  const openCategoryEditor = (category?: MenuCategory) => {
    setIsNewCategory(!category);
    setCategoryDraft(category
      ? { ...category }
      : {
        id: gerarId('categoria'),
        nome: '',
        descricao: '',
        ordem: normalCategories.length,
        ativa: true,
        foto: '',
      });
  };

  const submitCategory = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!categoryDraft) return;
    const normalizedName = categoryDraft.nome.trim();
    if (isDestaquesCategory(normalizedName)) {
      setErro('"Destaques" é uma área especial e não pode ser cadastrada como categoria normal.');
      return;
    }
    const duplicate = settings.categories.some((category) =>
      category.id !== categoryDraft.id
      && category.nome.trim().toLocaleLowerCase('pt-BR') === normalizedName.toLocaleLowerCase('pt-BR'),
    );
    if (duplicate) {
      setErro('Já existe uma categoria com esse nome.');
      return;
    }
    if (normalizedName.toLocaleLowerCase('pt-BR') === 'todas') {
      setErro('"Todas" é reservado para o filtro do cardápio.');
      return;
    }

    const savedCategory = { ...categoryDraft, nome: normalizedName, descricao: categoryDraft.descricao.trim(), foto: categoryDraft.foto.trim() };
    const previousCategory = settings.categories.find((category) => category.id === savedCategory.id);
    const categories = isNewCategory
      ? [...settings.categories, savedCategory]
      : settings.categories.map((category) => category.id === savedCategory.id ? savedCategory : category);
    if (!persistSettings({ ...settings, categories })) return;
    if (previousCategory && previousCategory.nome !== savedCategory.nome) {
      const renamedItems = pratos.map((item) => item.category === previousCategory.nome
        ? { ...item, category: savedCategory.nome }
        : item);
      if (!persistMenu(renamedItems)) {
        persistSettings(settings);
        return;
      }
    }
    setCategoryDraft(null);
  };

  const deleteCategory = (category: MenuCategory) => {
    if (pratos.some((item) => item.category === category.nome)) {
      setErro('Reclassifique os pratos vinculados antes de excluir esta categoria.');
      return;
    }
    if (!window.confirm(`Tem certeza de que deseja excluir "${category.nome}"?`)) return;
    persistSettings({
      ...settings,
      categories: settings.categories.filter((item) => item.id !== category.id),
    });
  };

  const toggleCategory = (category: MenuCategory) => {
    persistSettings({
      ...settings,
      categories: settings.categories.map((item) =>
        item.id === category.id ? { ...item, ativa: !item.ativa } : item,
      ),
    });
  };

  const moveCategory = (category: MenuCategory, direction: -1 | 1) => {
    const ordered = [...normalCategories].sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome));
    const currentIndex = ordered.findIndex((item) => item.id === category.id);
    const nextIndex = currentIndex + direction;
    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= ordered.length) return;
    [ordered[currentIndex], ordered[nextIndex]] = [ordered[nextIndex], ordered[currentIndex]];
    const orderedCategories = ordered.map((item, index) => ({ ...item, ordem: index }));
    persistSettings({
      ...settings,
      categories: [
        ...orderedCategories,
        ...settings.categories.filter((item) => isDestaquesCategory(item.nome)),
      ],
    });
  };

  const addComplement = () => {
    setEditingItem((current) => current && ({
      ...current,
      complements: [
        ...(current.complements ?? []),
        { id: gerarId('complemento'), nome: '', tipo: 'adicional', preco: 0, ativo: true, grupo: '' },
      ],
    }));
  };

  const updateComplement = (id: string, updates: Partial<MenuComplement>) => {
    setEditingItem((current) => current && ({
      ...current,
      complements: (current.complements ?? []).map((complement) =>
        complement.id === id
          ? {
            ...complement,
            ...updates,
            ...(updates.tipo === 'observacao' ? { preco: 0 } : {}),
          }
          : complement,
      ),
    }));
  };

  const removeComplement = (id: string) => {
    setEditingItem((current) => current && ({
      ...current,
      complements: (current.complements ?? []).filter((complement) => complement.id !== id),
    }));
  };

  const statusOffer = (id: string, defaultValue = true) => offerStatuses[id] ?? defaultValue;

  const toggleKitCombo = (id: string) => {
    if (settings.deletedComboIds.includes(id)) {
      persistSettings({
        ...settings,
        deletedComboIds: settings.deletedComboIds.filter((deletedId) => deletedId !== id),
      });
      return;
    }
    onToggleOffer(id);
  };

  const toggleStore = () => {
    const next = { ...storeStatus, pausada: !storeStatus.pausada };
    onStoreStatusChange(next);
  };

  const todosCombos: ComboDraft[] = [
    {
      id: settings.kit5.id,
      nome: settings.kit5.nome,
      descricao: settings.kit5.descricao,
      preco: settings.kit5.preco,
      tipo: 'fechado',
      composicao: settings.kit5.composicao,
      totalItens: settings.kit5.composicao.length,
      pratosIds: [],
      permiteRepetir: false,
      entregaGratis: false,
      origem: 'kit5',
      ativo: statusOffer(settings.kit5.id, settings.kit5.ativo),
    },
    {
      id: settings.kit20.id,
      nome: settings.kit20.nome,
      descricao: settings.kit20.descricao,
      preco: settings.kit20.preco,
      tipo: 'aberto',
      composicao: [],
      totalItens: 20,
      pratosIds: settings.kit20.pratosIds,
      permiteRepetir: true,
      entregaGratis: true,
      origem: 'kit20',
      ativo: statusOffer(settings.kit20.id),
    },
    ...settings.combos.map((combo) => ({
      ...combo,
      ativo: statusOffer(combo.id),
    })),
  ];
  const combos = todosCombos.filter((combo) => !settings.deletedComboIds.includes(combo.id));
  const clientesFiltrados = clientes.filter((cliente) => {
    const query = buscaClientes.trim().toLocaleLowerCase('pt-BR');
    const phoneQuery = query.replace(/\D/g, '');
    return cliente.nome.toLocaleLowerCase('pt-BR').includes(query)
      || (phoneQuery.length > 0 && cliente.whatsapp.includes(phoneQuery));
  });

  const openComboEditor = (combo?: ComboDraft) => {
    setComboDraft(combo ? { ...combo, composicao: [...combo.composicao], pratosIds: [...combo.pratosIds] } : {
      id: gerarId('combo'),
      nome: '',
      descricao: '',
      preco: 0,
      tipo: 'fechado',
      composicao: [],
      totalItens: 10,
      pratosIds: [],
      permiteRepetir: true,
      entregaGratis: false,
      ativo: true,
    });
  };

  const saveCombo = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!comboDraft) return;
    const formData = new FormData(event.currentTarget);
    const nextCombo: ComboDraft = {
      ...comboDraft,
      nome: String(formData.get('nome') ?? '').trim(),
      descricao: String(formData.get('descricao') ?? '').trim(),
      preco: Number(formData.get('preco')),
      composicao: comboDraft.tipo === 'fechado'
        ? String(formData.get('composicao') ?? '').split('\n').map((item) => item.trim()).filter(Boolean)
        : [],
      totalItens: comboDraft.tipo === 'aberto' ? Number(formData.get('totalItens')) : comboDraft.totalItens,
      permiteRepetir: comboDraft.tipo === 'aberto' && formData.get('permiteRepetir') === 'on',
      entregaGratis: comboDraft.tipo === 'aberto' && formData.get('entregaGratis') === 'on',
    };
    const currentStatus = statusOffer(nextCombo.id, nextCombo.ativo);
    let saved = false;
    if (nextCombo.origem === 'kit5') {
      saved = persistSettings({
        ...settings,
        kit5: {
          ...settings.kit5,
          nome: nextCombo.nome,
          descricao: nextCombo.descricao,
          preco: nextCombo.preco,
          composicao: nextCombo.composicao,
        },
      });
    } else if (nextCombo.origem === 'kit20') {
      saved = persistSettings({
        ...settings,
        kit20: {
          ...settings.kit20,
          nome: nextCombo.nome,
          descricao: nextCombo.descricao,
          preco: nextCombo.preco,
          pratosIds: nextCombo.pratosIds,
          entregaGratis: true,
        },
      });
    } else {
      saved = persistSettings({
        ...settings,
        combos: settings.combos.some((combo) => combo.id === nextCombo.id)
          ? settings.combos.map((combo) => combo.id === nextCombo.id ? nextCombo : combo)
          : [...settings.combos, nextCombo],
      });
    }
    if (!saved) return;
    if (currentStatus !== nextCombo.ativo) onToggleOffer(nextCombo.id);
    setComboDraft(null);
  };

  const duplicateCombo = (combo: ComboDraft) => {
    const id = gerarId('combo');
    persistSettings({
      ...settings,
      combos: [...settings.combos, { ...combo, id, nome: `${combo.nome} (cópia)`, origem: undefined }],
    });
  };

  const deleteCombo = (combo: ComboDraft) => {
    if (!window.confirm('Tem certeza?')) return;
    if (combo.origem) {
      persistSettings({
        ...settings,
        deletedComboIds: [...settings.deletedComboIds, combo.id],
      });
      return;
    }
    persistSettings({ ...settings, combos: settings.combos.filter((item) => item.id !== combo.id) });
  };

  if (showIngredients) {
    return <IngredientsManager onClose={() => setShowIngredients(false)} />;
  }

  const abas: { id: AdminTab; label: string }[] = [
    { id: 'cardapio', label: 'Cardápio' },
    { id: 'categorias', label: 'Categorias' },
    { id: 'ofertas', label: 'Ofertas do Dia' },
    { id: 'destaques', label: 'Destaques' },
    { id: 'combos', label: 'Combos' },
    { id: 'loja', label: 'Loja' },
  ];

  return (
    <div className="min-h-screen bg-slate-100 p-3 sm:p-6">
      <div className="mx-auto max-w-[900px]">
        <header className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <button onClick={onExit} className="mb-2 flex min-h-11 items-center gap-2 text-sm font-bold text-slate-600 hover:text-emerald-700">
              <ArrowLeft size={17} /> Voltar à loja
            </button>
            <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900 sm:text-3xl">
              <Package className="text-emerald-600" /> Painel Administrativo
            </h1>
          </div>
          <button
            onClick={() => setShowIngredients(true)}
            className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 font-bold text-white hover:bg-indigo-700"
          >
            <PackageOpen size={18} /> Gerenciar Insumos
          </button>
        </header>

        <nav className="mb-4 grid grid-cols-2 gap-2 rounded-2xl bg-white p-2 shadow-sm sm:grid-cols-3 lg:grid-cols-6" aria-label="Seções administrativas">
          {abas.map((item) => (
            <button
              key={item.id}
              onClick={() => { setAba(item.id); setErro(''); }}
              className={`min-h-12 rounded-xl px-2 text-sm font-black ${aba === item.id ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:bg-emerald-50'}`}
              aria-current={aba === item.id ? 'page' : undefined}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {erro && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800">{erro}</p>}
        {syncError && <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">{syncError}</p>}

        <main className="rounded-2xl bg-white p-4 shadow-sm sm:p-6">
          {aba === 'cardapio' && (
            <section>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-xl font-black text-slate-900">Cardápio</h2>
                  <p className="mt-1 text-sm text-slate-500">Edite pratos e disponibilidade da loja.</p>
                </div>
                <button onClick={() => startNewMenuItem()} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 font-black text-white hover:bg-emerald-800">
                  <Plus size={19} /> Novo Prato
                </button>
              </div>
              <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_220px]">
                <label className="relative block">
                  <span className="sr-only">Buscar prato</span>
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                  <input value={busca} onChange={(event) => setBusca(event.target.value)} placeholder="Buscar por nome" className="min-h-12 w-full rounded-xl border border-slate-200 pl-10 pr-3 outline-none focus:border-emerald-600" />
                </label>
                <label>
                  <span className="sr-only">Filtrar por categoria</span>
                  <select value={categoria} onChange={(event) => setCategoria(event.target.value)} className="min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3">
                    <option>Todas</option>
                    {categorias.map((item) => <option key={item}>{item}</option>)}
                  </select>
                </label>
              </div>
              <div className="space-y-3">
                {pratosFiltrados.map((item) => (
                  <article key={item.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center">
                    <img src={item.imageUrl} alt="" className="h-20 w-20 rounded-xl bg-slate-100 object-cover" />
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-black text-slate-900">{item.title}</h3>
                      <p className="text-sm text-slate-500">{item.category} · {moeda(item.price)}</p>
                      <span className={`mt-1 inline-block text-xs font-black uppercase ${item.available ? 'text-emerald-700' : 'text-slate-500'}`}>
                        {item.available ? 'Ativo' : 'Pausado'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                      <button onClick={() => editMenuItem(item)} className="flex min-h-11 items-center justify-center gap-1 rounded-lg bg-slate-100 px-3 text-sm font-bold text-slate-700"><Pencil size={15} /> Editar</button>
                      <button onClick={() => duplicateMenuItem(item)} className="flex min-h-11 items-center justify-center gap-1 rounded-lg bg-slate-100 px-3 text-sm font-bold text-slate-700"><Copy size={15} /> Duplicar</button>
                      <button onClick={() => toggleMenuItem(item)} className={`min-h-11 rounded-lg px-3 text-sm font-bold text-white ${item.available ? 'bg-orange-500' : 'bg-emerald-700'}`}>{item.available ? 'Pausar' : 'Ativar'}</button>
                      <button onClick={() => deleteMenuItem(item)} className="flex min-h-11 items-center justify-center gap-1 rounded-lg bg-red-50 px-3 text-sm font-bold text-red-700"><Trash2 size={15} /> Excluir</button>
                    </div>
                  </article>
                ))}
                {pratosFiltrados.length === 0 && <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">Nenhum prato encontrado.</p>}
              </div>
            </section>
          )}

          {aba === 'categorias' && (
            <section>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-xl font-black text-slate-900">Categorias</h2>
                  <p className="mt-1 text-sm text-slate-500">Organize e ordene as seções do cardápio.</p>
                </div>
                <button onClick={() => openCategoryEditor()} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 font-black text-white">
                  <Plus size={19} /> Nova Categoria
                </button>
              </div>
              <div className="space-y-3">
                {[...normalCategories]
                  .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome))
                  .map((category, index, ordered) => (
                    <article key={category.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center">
                      {category.foto
                        ? <img src={category.foto} alt="" className="h-16 w-16 rounded-lg bg-slate-100 object-cover" />
                        : <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-emerald-50 text-lg font-black text-emerald-700">{category.nome.slice(0, 1).toUpperCase()}</div>}
                      <div className="min-w-0 flex-1">
                        <h3 className="font-black text-slate-900">{category.nome}</h3>
                        <p className="text-sm text-slate-500">{category.descricao || 'Sem descrição'} · Ordem {category.ordem + 1}</p>
                        <span className={`mt-1 inline-block text-xs font-black uppercase ${category.ativa ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {category.ativa ? 'Ativa' : 'Pausada'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                        <button type="button" onClick={() => moveCategory(category, -1)} disabled={index === 0} aria-label={`Subir ${category.nome}`} className="flex min-h-10 items-center justify-center rounded-lg bg-slate-100 px-3 text-slate-700 disabled:opacity-40"><ArrowUp size={16} /></button>
                        <button type="button" onClick={() => moveCategory(category, 1)} disabled={index === ordered.length - 1} aria-label={`Descer ${category.nome}`} className="flex min-h-10 items-center justify-center rounded-lg bg-slate-100 px-3 text-slate-700 disabled:opacity-40"><ArrowDown size={16} /></button>
                        <button type="button" onClick={() => openCategoryEditor(category)} className="flex min-h-10 items-center justify-center gap-1 rounded-lg bg-slate-100 px-3 text-sm font-bold text-slate-700"><Pencil size={15} /> Editar</button>
                        <button type="button" onClick={() => toggleCategory(category)} className={`min-h-10 rounded-lg px-3 text-sm font-bold text-white ${category.ativa ? 'bg-orange-500' : 'bg-emerald-700'}`}>{category.ativa ? 'Pausar' : 'Ativar'}</button>
                        <button type="button" onClick={() => deleteCategory(category)} className="flex min-h-10 items-center justify-center gap-1 rounded-lg bg-red-50 px-3 text-sm font-bold text-red-700"><Trash2 size={15} /> Excluir</button>
                      </div>
                    </article>
                  ))}
                {normalCategories.length === 0 && <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">Nenhuma categoria cadastrada.</p>}
              </div>
            </section>
          )}

          {aba === 'ofertas' && (
            <section className="space-y-8">
              <div>
                <h2 className="text-xl font-black text-slate-900">Ofertas do Dia</h2>
                <p className="mt-1 text-sm text-slate-500">As alterações ficam disponíveis na página pública de ofertas.</p>
              </div>
              <article className="space-y-3 rounded-xl border border-slate-200 p-4">
                <h3 className="text-lg font-black">Kit 5 Marmitas · fechado</h3>
                <label className="block text-sm font-bold">Nome<input value={settings.kit5.nome} onChange={(event) => updateSettings((current) => ({ ...current, kit5: { ...current.kit5, nome: event.target.value } }))} className="mt-1 min-h-11 w-full rounded-lg border p-2" /></label>
                <label className="block text-sm font-bold">Preço<input type="number" min="0" step="0.01" value={settings.kit5.preco} onChange={(event) => updateSettings((current) => ({ ...current, kit5: { ...current.kit5, preco: Number(event.target.value) } }))} className="mt-1 min-h-11 w-full rounded-lg border p-2" /></label>
                <label className="block text-sm font-bold">Descrição<textarea value={settings.kit5.descricao} onChange={(event) => updateSettings((current) => ({ ...current, kit5: { ...current.kit5, descricao: event.target.value } }))} className="mt-1 min-h-20 w-full rounded-lg border p-2" /></label>
                <label className="block text-sm font-bold">Lista fixa (uma linha por item)<textarea value={settings.kit5.composicao.join('\n')} onChange={(event) => updateSettings((current) => ({ ...current, kit5: { ...current.kit5, composicao: event.target.value.split('\n') } }))} className="mt-1 min-h-32 w-full rounded-lg border p-2" /></label>
                <button onClick={() => toggleKitCombo(settings.kit5.id)} className={`min-h-11 rounded-lg px-4 font-bold text-white ${settings.deletedComboIds.includes(settings.kit5.id) || !statusOffer(settings.kit5.id, settings.kit5.ativo) ? 'bg-emerald-700' : 'bg-orange-500'}`}>
                  {settings.deletedComboIds.includes(settings.kit5.id) ? 'Restaurar Kit 5' : statusOffer(settings.kit5.id, settings.kit5.ativo) ? 'Pausar Kit 5' : 'Ativar Kit 5'}
                </button>
              </article>

              <article className="space-y-3 rounded-xl border border-slate-200 p-4">
                <h3 className="text-lg font-black">Kit 20 Marmitas · escolha do cliente</h3>
                <label className="block text-sm font-bold">Nome<input value={settings.kit20.nome} onChange={(event) => updateSettings((current) => ({ ...current, kit20: { ...current.kit20, nome: event.target.value } }))} className="mt-1 min-h-11 w-full rounded-lg border p-2" /></label>
                <label className="block text-sm font-bold">Preço<input type="number" min="0" step="0.01" value={settings.kit20.preco} onChange={(event) => updateSettings((current) => ({ ...current, kit20: { ...current.kit20, preco: Number(event.target.value) } }))} className="mt-1 min-h-11 w-full rounded-lg border p-2" /></label>
                <label className="block text-sm font-bold">Descrição<textarea value={settings.kit20.descricao} onChange={(event) => updateSettings((current) => ({ ...current, kit20: { ...current.kit20, descricao: event.target.value } }))} className="mt-1 min-h-20 w-full rounded-lg border p-2" /></label>
                <p className="rounded-lg bg-emerald-50 p-3 text-sm font-bold text-emerald-800">Entrega grátis: sempre ativada</p>
                <div>
                  <h4 className="mb-2 text-sm font-bold">Pratos disponíveis para escolha</h4>
                  <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border p-3">
                    {pratosSelecionaveis.map((prato) => (
                      <label key={prato.id} className="flex min-h-10 items-center gap-3 text-sm">
                        <input
                          type="checkbox"
                          checked={settings.kit20.pratosIds.includes(prato.id)}
                          onChange={(event) => updateSettings((current) => ({
                            ...current,
                            kit20: {
                              ...current.kit20,
                              pratosIds: event.target.checked
                                ? [...current.kit20.pratosIds, prato.id]
                                : current.kit20.pratosIds.filter((id) => id !== prato.id),
                            },
                          }))}
                          className="h-5 w-5 accent-emerald-700"
                        />
                        {prato.nome}
                      </label>
                    ))}
                  </div>
                </div>
                <button onClick={() => toggleKitCombo(settings.kit20.id)} className={`min-h-11 rounded-lg px-4 font-bold text-white ${settings.deletedComboIds.includes(settings.kit20.id) || !statusOffer(settings.kit20.id) ? 'bg-emerald-700' : 'bg-orange-500'}`}>
                  {settings.deletedComboIds.includes(settings.kit20.id) ? 'Restaurar Kit 20' : statusOffer(settings.kit20.id) ? 'Pausar Kit 20' : 'Ativar Kit 20'}
                </button>
              </article>

              <article className="space-y-4 rounded-xl border border-slate-200 p-4">
                <div>
                  <h3 className="text-lg font-black">Pratos Quentes</h3>
                  <p className="text-sm text-slate-500">Escolha um prato do cardápio e ajuste os detalhes de cada opção.</p>
                </div>
                {settings.pratosQuentes.map((prato, index) => (
                  <div key={prato.id} className="space-y-3 rounded-lg bg-slate-50 p-3">
                    <label className="block text-sm font-bold">Prato do cardápio
                      <select
                        value={prato.menuItemId ?? ''}
                        onChange={(event) => {
                          const selecionado = pratos.find((item) => item.id === event.target.value);
                          updateSettings((current) => ({
                            ...current,
                            pratosQuentes: current.pratosQuentes.map((item, i) => i === index
                              ? { ...item, menuItemId: selecionado?.id, nome: selecionado?.title ?? item.nome, descricao: selecionado?.description ?? item.descricao }
                              : item),
                          }));
                        }}
                        className="mt-1 min-h-11 w-full rounded-lg border bg-white p-2"
                      >
                        <option value="">Escolher prato</option>
                        {pratos.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                      </select>
                    </label>
                    <label className="block text-sm font-bold">Nome<input value={prato.nome} onChange={(event) => updateSettings((current) => ({ ...current, pratosQuentes: current.pratosQuentes.map((item, i) => i === index ? { ...item, nome: event.target.value } : item) }))} className="mt-1 min-h-11 w-full rounded-lg border bg-white p-2" /></label>
                    <label className="block text-sm font-bold">Descrição<textarea value={prato.descricao} onChange={(event) => updateSettings((current) => ({ ...current, pratosQuentes: current.pratosQuentes.map((item, i) => i === index ? { ...item, descricao: event.target.value } : item) }))} className="mt-1 min-h-16 w-full rounded-lg border bg-white p-2" /></label>
                    <label className="block text-sm font-bold">Preço<input type="number" min="0" step="0.01" value={prato.preco} onChange={(event) => updateSettings((current) => ({ ...current, pratosQuentes: current.pratosQuentes.map((item, i) => i === index ? { ...item, preco: Number(event.target.value) } : item) }))} className="mt-1 min-h-11 w-full rounded-lg border bg-white p-2" /></label>
                    <button onClick={() => onToggleOffer(prato.id)} className={`min-h-11 rounded-lg px-4 font-bold text-white ${statusOffer(prato.id, prato.ativo) ? 'bg-orange-500' : 'bg-emerald-700'}`}>
                      {statusOffer(prato.id, prato.ativo) ? 'Pausar prato quente' : 'Ativar prato quente'}
                    </button>
                  </div>
                ))}
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm font-bold">Horário de início<input type="time" value={settings.horario.inicio} onChange={(event) => updateSettings((current) => ({ ...current, horario: { ...current.horario, inicio: event.target.value } }))} className="mt-1 min-h-11 w-full rounded-lg border p-2" /></label>
                  <label className="text-sm font-bold">Horário de fim<input type="time" value={settings.horario.fim} onChange={(event) => updateSettings((current) => ({ ...current, horario: { ...current.horario, fim: event.target.value } }))} className="mt-1 min-h-11 w-full rounded-lg border p-2" /></label>
                </div>
              </article>

            </section>
          )}

          {aba === 'destaques' && (
            <section className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-xl font-black text-slate-900">Destaques</h2>
                  <p className="mt-1 text-sm text-slate-500">Escolha até 8 pratos. Eles também permanecem nas categorias originais.</p>
                </div>
                <button
                  type="button"
                  onClick={addHighlight}
                  disabled={settings.highlights.length >= 8 || pratos.length === 0}
                  className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 font-black text-white disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  <Plus size={18} /> + Adicionar em Destaques
                </button>
              </div>
              {settings.highlights.length >= 8 && <p className="rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-900">O limite de 8 pratos em Destaques foi atingido.</p>}
              {pratos.length === 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-900">Cadastre um prato no Cardápio antes de adicioná-lo em Destaques.</p>}
              {destaqueRows.length === 0 && (
                <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-600">Nenhum prato cadastrado em Destaques.</p>
              )}
              {destaqueRows.map(({ highlight, index }, displayIndex) => {
                const selectedDish = pratos.find((item) => item.id === highlight.menuItemId);
                const normalPrice = highlight.precoNormal ?? selectedDish?.price ?? null;
                const discountPrice = highlight.precoDesconto;
                const hasDiscount = typeof discountPrice === 'number'
                  && discountPrice > 0
                  && normalPrice !== null
                  && discountPrice < normalPrice;
                const usesDishPhoto = highlight.usarFotoPrato !== false;
                const previewPhoto = !usesDishPhoto && highlight.foto ? highlight.foto : selectedDish?.imageUrl;

                return (
                  <article key={highlight.id} className="space-y-4 rounded-xl border border-slate-200 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-black text-slate-900">Prato em destaque {displayIndex + 1}</h3>
                      <button type="button" onClick={() => removeHighlight(highlight.id)} className="min-h-10 rounded-lg bg-red-50 px-3 text-sm font-bold text-red-700">
                        Remover
                      </button>
                    </div>
                    <label className="block text-sm font-bold">Prato
                      <select
                        required
                        value={highlight.menuItemId}
                        onChange={(event) => {
                          const menuItemId = event.target.value;
                          const selected = pratos.find((item) => item.id === menuItemId);
                          if (selected && settings.highlights.some((other, otherIndex) => otherIndex !== index && other.menuItemId === selected.id)) {
                            setErro('Este prato já está cadastrado em Destaques.');
                            return;
                          }
                          setErro('');
                          updateHighlightSlot(index, {
                            menuItemId,
                            precoNormal: selected?.price ?? null,
                            foto: '',
                            usarFotoPrato: true,
                          });
                        }}
                        className="mt-1 min-h-11 w-full rounded-lg border bg-white p-2"
                      >
                        <option value="">Escolha um prato</option>
                        {pratos.map((item) => (
                          <option key={item.id} value={item.id} disabled={settings.highlights.some((other, otherIndex) => otherIndex !== index && other.menuItemId === item.id)}>
                            {item.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="text-sm font-bold">Preço normal
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={normalPrice ?? ''}
                          onChange={(event) => updateHighlightSlot(index, { precoNormal: event.target.value === '' ? null : Number(event.target.value) })}
                          className="mt-1 min-h-11 w-full rounded-lg border p-2"
                        />
                      </label>
                      <label className="text-sm font-bold">Preço com desconto
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={discountPrice ?? ''}
                          onChange={(event) => updateHighlightSlot(index, { precoDesconto: event.target.value === '' ? null : Number(event.target.value) })}
                          className="mt-1 min-h-11 w-full rounded-lg border p-2"
                        />
                      </label>
                      <label className="text-sm font-bold">Ordem
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={highlight.ordem ?? displayIndex + 1}
                          onChange={(event) => updateHighlightSlot(index, { ordem: Math.max(1, Number(event.target.value) || 1) })}
                          className="mt-1 min-h-11 w-full rounded-lg border p-2"
                        />
                      </label>
                    </div>
                    <div className="space-y-3 rounded-lg bg-slate-50 p-3">
                      <p className="text-sm font-black">Foto do destaque</p>
                      <div className="flex flex-wrap gap-4 text-sm font-semibold">
                        <label className="flex items-center gap-2">
                          <input type="radio" name={`highlight-photo-${highlight.id}`} checked={usesDishPhoto} onChange={() => updateHighlightSlot(index, { usarFotoPrato: true, foto: '' })} />
                          Usar foto do prato
                        </label>
                        <label className="flex items-center gap-2">
                          <input type="radio" name={`highlight-photo-${highlight.id}`} checked={!usesDishPhoto} onChange={() => updateHighlightSlot(index, { usarFotoPrato: false })} />
                          Foto própria (PC ou URL)
                        </label>
                      </div>
                      {!usesDishPhoto && (
                        <ImagePicker value={highlight.foto ?? ''} onChange={(foto) => updateHighlightSlot(index, { foto, usarFotoPrato: false })} />
                      )}
                    </div>
                    <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
                      <input type="checkbox" checked={highlight.ativo} onChange={(event) => updateHighlightSlot(index, { ativo: event.target.checked })} className="h-5 w-5 accent-emerald-700" />
                      Ativo
                    </label>
                    <div className="flex max-w-md overflow-hidden rounded-xl border bg-white shadow-sm">
                      {previewPhoto ? <img src={previewPhoto} alt="" className="h-28 w-28 object-cover" /> : <div className="flex h-28 w-28 items-center justify-center bg-slate-100 text-xs text-slate-500">Sem foto</div>}
                      <div className="min-w-0 p-3">
                        <h4 className="line-clamp-2 font-black">{selectedDish?.title || 'Escolha um prato'}</h4>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-600">{selectedDish?.description}</p>
                        {normalPrice !== null && (
                          <p className="mt-2 text-sm font-black text-emerald-700">
                            {hasDiscount ? (
                              <>{moeda(discountPrice)} <span className="ml-1 font-semibold text-slate-500 line-through">{moeda(normalPrice)}</span></>
                            ) : moeda(normalPrice)}
                          </p>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          )}

          {aba === 'combos' && (
            <section>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-xl font-black text-slate-900">Combos</h2>
                  <p className="mt-1 text-sm text-slate-500">Kit 5 e Kit 20 também aparecem aqui como combos.</p>
                </div>
                <button onClick={() => openComboEditor()} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 font-black text-white"><Plus size={19} /> Novo Combo</button>
              </div>
              <div className="space-y-3">
                {combos.map((combo) => (
                  <article key={combo.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center">
                    <div className="flex-1">
                      <h3 className="font-black">{combo.nome}</h3>
                      <p className="text-sm text-slate-500">{combo.tipo === 'fechado' ? 'Fechado' : `Aberto · ${combo.totalItens} itens`} · {moeda(combo.preco)}</p>
                      <p className={`mt-1 text-xs font-black uppercase ${combo.ativo ? 'text-emerald-700' : 'text-slate-500'}`}>{combo.ativo ? 'Ativo' : 'Pausado'}</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:flex">
                      <button onClick={() => openComboEditor(combo)} className="flex min-h-11 items-center justify-center gap-1 rounded-lg bg-slate-100 px-3 text-sm font-bold"><Pencil size={15} /> Editar</button>
                      <button onClick={() => duplicateCombo(combo)} className="flex min-h-11 items-center justify-center gap-1 rounded-lg bg-slate-100 px-3 text-sm font-bold"><Copy size={15} /> Duplicar</button>
                      <button onClick={() => onToggleOffer(combo.id)} className={`min-h-11 rounded-lg px-3 text-sm font-bold text-white ${combo.ativo ? 'bg-orange-500' : 'bg-emerald-700'}`}>{combo.ativo ? 'Pausar' : 'Ativar'}</button>
                      <button onClick={() => deleteCombo(combo)} className="flex min-h-11 items-center justify-center gap-1 rounded-lg bg-red-50 px-3 text-sm font-bold text-red-700"><Trash2 size={15} /> Excluir</button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {aba === 'loja' && (
            <section className="space-y-4">
              <div className="flex items-center gap-3">
                <Store size={26} className="text-emerald-700" />
                <div>
                  <h2 className="text-xl font-black text-slate-900">Controle da loja</h2>
                  <p className="text-sm text-slate-500">Pause ou reative todas as vendas.</p>
                </div>
              </div>
              <button onClick={toggleStore} className={`min-h-16 w-full rounded-xl px-4 text-lg font-black text-white ${storeStatus.pausada ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-red-600 hover:bg-red-700'}`}>
                {storeStatus.pausada ? 'Reativar loja' : 'Pausar loja toda'}
              </button>
              <label className="block text-sm font-bold">Motivo (opcional)
                <textarea value={storeStatus.motivo} onChange={(event) => onStoreStatusChange({ ...storeStatus, motivo: event.target.value })} className="mt-1 min-h-20 w-full rounded-lg border p-3" />
              </label>
              <label className="block text-sm font-bold">Voltar às (hora)
                <input type="time" value={storeStatus.voltarAs} onChange={(event) => onStoreStatusChange({ ...storeStatus, voltarAs: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border p-2" />
              </label>
              <p className="rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-900">As pausas são salvas neste navegador.</p>
              <section className="space-y-3 border-t border-slate-200 pt-5">
                <div>
                  <h3 className="text-lg font-black text-slate-900">Clientes cadastrados</h3>
                  <p className="text-sm text-slate-500">Visualização administrativa; os dados não podem ser editados nesta tela.</p>
                </div>
                <label className="block">
                  <span className="sr-only">Buscar cliente por nome ou WhatsApp</span>
                  <input value={buscaClientes} onChange={(event) => setBuscaClientes(event.target.value)} placeholder="Buscar por nome ou WhatsApp" className="min-h-11 w-full rounded-lg border px-3" />
                </label>
                {clientesLoading && <p role="status" className="text-sm text-slate-500">Carregando clientes...</p>}
                {clientesError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{clientesError}</p>}
                {!clientesLoading && !clientesError && clientesFiltrados.length === 0 && (
                  <p className="rounded-lg bg-slate-50 p-4 text-center text-sm text-slate-500">Nenhum cliente encontrado.</p>
                )}
                <div className="space-y-2">
                  {clientesFiltrados.map((cliente) => (
                    <article key={cliente.whatsapp} className="rounded-xl border border-slate-200 p-3">
                      <h4 className="font-black text-slate-900">{cliente.nome}</h4>
                      <p className="text-sm text-slate-600">{cliente.whatsapp} · {cliente.email}</p>
                      <p className="text-sm text-slate-600">Bairro: {cliente.endereco.bairro || '—'} · Pedidos: {cliente.total_pedidos}</p>
                      <p className="text-xs text-slate-500">Última compra: {cliente.ultima_compra ? new Date(cliente.ultima_compra).toLocaleString('pt-BR') : 'Ainda não registrada'}</p>
                    </article>
                  ))}
                </div>
              </section>
            </section>
          )}
        </main>

        <footer className="mt-5 flex justify-center">
          <button onClick={onExit} className="flex min-h-11 items-center gap-2 px-4 text-sm font-bold text-slate-500 hover:text-red-600">
            <LogOut size={16} /> Sair do modo administrador
          </button>
        </footer>
      </div>

      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4">
          <form onSubmit={submitMenuItem} className="max-h-[95vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl">
            <h2 className="text-xl font-black">{isNewItem ? 'Novo Prato' : 'Editar Prato'}</h2>
            <label key="dish-name" className="block text-sm font-bold">Nome do prato<input name="nome" required defaultValue={editingItem.title} className="mt-1 min-h-11 w-full rounded-lg border p-2" /></label>
            <div key="dish-category" className="rounded-xl border-2 border-emerald-200 bg-emerald-50 p-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <label className="block flex-1 text-sm font-black text-slate-900">Em qual categoria esse prato vai ficar? *
                  <select
                    name="categoria"
                    required
                    value={editingItem.category}
                    onInvalid={() => setItemCategoryError('Escolha uma categoria.')}
                    onChange={(event) => {
                      setEditingItem((current) => current ? { ...current, category: event.target.value } : current);
                      setItemCategoryError('');
                    }}
                    className="mt-1 min-h-12 w-full rounded-lg border-2 border-emerald-300 bg-white p-2 font-semibold"
                  >
                    <option value="" disabled>
                      {normalCategories.length
                        ? 'Escolha uma categoria'
                        : 'Nenhuma categoria - clique em + Nova Categoria para criar a primeira'}
                    </option>
                    {[...normalCategories]
                      .sort((left, right) => left.ordem - right.ordem || left.nome.localeCompare(right.nome))
                      .map((item) => <option key={item.id} value={item.nome}>{item.nome}{item.ativa ? '' : ' (pausada)'}</option>)}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setQuickCategoryName('');
                    setQuickCategoryOrder(String(normalCategories.length + 1));
                    setQuickCategoryError('');
                    setShowQuickCategoryForm((visible) => !visible);
                  }}
                  className="min-h-11 shrink-0 rounded-lg bg-emerald-700 px-3 text-sm font-black text-white"
                >
                  + Nova Categoria
                </button>
              </div>
              {itemCategoryError && <p role="alert" className="mt-2 text-sm font-bold text-red-700">{itemCategoryError}</p>}
              {showQuickCategoryForm && (
                <div key="quick-category-form" className="mt-3 space-y-3 rounded-lg border border-emerald-200 bg-white p-3">
                  <p className="text-sm font-black text-slate-800">Criar categoria sem sair do cadastro do prato</p>
                  <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                    <label className="block text-sm font-bold">Nome da categoria
                      <input
                        value={quickCategoryName}
                        onChange={(event) => setQuickCategoryName(event.target.value)}
                        onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }}
                        className="mt-1 min-h-11 w-full rounded-lg border p-2"
                      />
                    </label>
                    <label className="block text-sm font-bold">Ordem
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={quickCategoryOrder}
                        onChange={(event) => setQuickCategoryOrder(event.target.value)}
                        onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }}
                        className="mt-1 min-h-11 w-full rounded-lg border p-2"
                      />
                    </label>
                  </div>
                  {quickCategoryError && <p role="alert" className="text-sm font-semibold text-red-700">{quickCategoryError}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={addCategoryFromMenuForm} className="min-h-10 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white">Criar e selecionar</button>
                    <button type="button" onClick={() => setShowQuickCategoryForm(false)} className="min-h-10 rounded-lg bg-slate-100 px-4 text-sm font-bold text-slate-700">Cancelar</button>
                  </div>
                </div>
              )}
            </div>
            <label key="dish-description" className="block text-sm font-bold">Descrição / detalhes<textarea name="descricao" defaultValue={editingItem.description} className="mt-1 min-h-20 w-full rounded-lg border p-2" /></label>
            <label key="dish-price" className="block text-sm font-bold">Preço<input name="preco" required type="number" min="0" step="0.01" defaultValue={editingItem.price} className="mt-1 min-h-11 w-full rounded-lg border p-2" /></label>
            <div key="dish-image" className="space-y-2 text-sm font-bold">
              <span>Foto do prato</span>
              <ImagePicker
                value={editingItem.imageUrl}
                onChange={(imageUrl) => setEditingItem((current) => current ? { ...current, imageUrl } : current)}
              />
              <input type="hidden" name="foto" value={editingItem.imageUrl} />
            </div>
            <label key="dish-active" className="flex min-h-11 items-center gap-3 text-sm font-bold"><input name="ativo" type="checkbox" defaultChecked={editingItem.available} className="h-5 w-5 accent-emerald-700" /> Ativo</label>
            <section className="space-y-3 rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-black text-slate-900">Complementos deste prato</h3>
                  <p className="text-xs text-slate-500">Adicionais, observações ou opções obrigatórias.</p>
                </div>
                <button type="button" onClick={addComplement} className="flex min-h-10 items-center gap-1 rounded-lg bg-emerald-50 px-3 text-sm font-bold text-emerald-800"><Plus size={16} /> Novo Complemento</button>
              </div>
              {(editingItem.complements ?? []).map((complement) => (
                <article key={complement.id} className="space-y-2 rounded-lg bg-slate-50 p-3">
                  <label className="block text-sm font-bold">Nome
                    <input required value={complement.nome} onChange={(event) => updateComplement(complement.id, { nome: event.target.value })} className="mt-1 min-h-10 w-full rounded-lg border bg-white px-3" />
                  </label>
                  <div className="grid gap-2 sm:grid-cols-[1fr_140px]">
                    <label className="block text-sm font-bold">Tipo
                      <select value={complement.tipo} onChange={(event) => updateComplement(complement.id, { tipo: event.target.value as MenuComplement['tipo'] })} className="mt-1 min-h-10 w-full rounded-lg border bg-white px-3">
                        <option value="adicional">Adicional com preço</option>
                        <option value="observacao">Observação sem preço</option>
                        <option value="obrigatorio">Obrigatório (escolha 1)</option>
                      </select>
                    </label>
                    {complement.tipo !== 'observacao' ? (
                      <label className="block text-sm font-bold">Preço
                        <input type="number" min="0" step="0.01" value={complement.preco} onChange={(event) => updateComplement(complement.id, { preco: Number(event.target.value) })} className="mt-1 min-h-10 w-full rounded-lg border bg-white px-3" />
                      </label>
                    ) : <p className="self-end pb-2 text-xs text-slate-500">Preço: R$ 0,00</p>}
                  </div>
                  {complement.tipo === 'obrigatorio' && (
                    <label className="block text-sm font-bold">Grupo de escolha (opções com o mesmo grupo são alternativas)
                      <input required value={complement.grupo} onChange={(event) => updateComplement(complement.id, { grupo: event.target.value })} placeholder="Ex.: Tamanho" className="mt-1 min-h-10 w-full rounded-lg border bg-white px-3" />
                    </label>
                  )}
                  <div className="flex items-center justify-between">
                    <label className="flex min-h-9 items-center gap-2 text-sm font-bold"><input type="checkbox" checked={complement.ativo} onChange={(event) => updateComplement(complement.id, { ativo: event.target.checked })} className="h-4 w-4 accent-emerald-700" /> Ativo</label>
                    <button type="button" onClick={() => removeComplement(complement.id)} className="min-h-9 rounded-lg bg-red-50 px-3 text-sm font-bold text-red-700">Remover</button>
                  </div>
                </article>
              ))}
              {(editingItem.complements ?? []).length === 0 && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">Este prato ainda não tem complementos.</p>}
            </section>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button type="button" onClick={() => { setEditingItem(null); setIsNewItem(false); }} className="min-h-12 rounded-xl bg-slate-100 font-bold">Cancelar</button>
              <button type="submit" className="min-h-12 rounded-xl bg-emerald-700 font-black text-white">Salvar prato</button>
            </div>
          </form>
        </div>
      )}

      {categoryDraft && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4">
          <form onSubmit={submitCategory} className="max-h-[95vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl">
            <h2 className="text-xl font-black">{isNewCategory ? 'Nova Categoria' : 'Editar Categoria'}</h2>
            <label className="block text-sm font-bold">Nome
              <input required value={categoryDraft.nome} onChange={(event) => setCategoryDraft({ ...categoryDraft, nome: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border p-2" />
            </label>
            <label className="block text-sm font-bold">Descrição
              <textarea value={categoryDraft.descricao} onChange={(event) => setCategoryDraft({ ...categoryDraft, descricao: event.target.value })} className="mt-1 min-h-20 w-full rounded-lg border p-2" />
            </label>
            <label className="block text-sm font-bold">Ordem de exibição
              <input required type="number" min="1" value={categoryDraft.ordem + 1} onChange={(event) => setCategoryDraft({ ...categoryDraft, ordem: Math.max(0, Number(event.target.value) - 1) })} className="mt-1 min-h-11 w-full rounded-lg border p-2" />
            </label>
            <label className="block text-sm font-bold">Foto / ícone (URL opcional)
              <input type="url" value={categoryDraft.foto} onChange={(event) => setCategoryDraft({ ...categoryDraft, foto: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border p-2" />
            </label>
            <label className="flex min-h-11 items-center gap-3 text-sm font-bold">
              <input type="checkbox" checked={categoryDraft.ativa} onChange={(event) => setCategoryDraft({ ...categoryDraft, ativa: event.target.checked })} className="h-5 w-5 accent-emerald-700" /> Ativa
            </label>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button type="button" onClick={() => setCategoryDraft(null)} className="min-h-12 rounded-xl bg-slate-100 font-bold">Cancelar</button>
              <button type="submit" className="min-h-12 rounded-xl bg-emerald-700 font-black text-white">Salvar categoria</button>
            </div>
          </form>
        </div>
      )}

      {comboDraft && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4">
          <form onSubmit={saveCombo} className="max-h-[95vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl">
            <h2 className="text-xl font-black">{settings.combos.some((combo) => combo.id === comboDraft.id) || comboDraft.origem ? 'Editar Combo' : 'Novo Combo'}</h2>
            <label className="block text-sm font-bold">Nome<input name="nome" required value={comboDraft.nome} onChange={(event) => setComboDraft({ ...comboDraft, nome: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border p-2" /></label>
            <label className="block text-sm font-bold">Descrição<textarea name="descricao" value={comboDraft.descricao} onChange={(event) => setComboDraft({ ...comboDraft, descricao: event.target.value })} className="mt-1 min-h-20 w-full rounded-lg border p-2" /></label>
            <label className="block text-sm font-bold">Preço<input name="preco" required type="number" min="0" step="0.01" value={comboDraft.preco} onChange={(event) => setComboDraft({ ...comboDraft, preco: Number(event.target.value) })} className="mt-1 min-h-11 w-full rounded-lg border p-2" /></label>
            {!comboDraft.origem && (
              <label className="block text-sm font-bold">Tipo
                <select value={comboDraft.tipo} onChange={(event) => setComboDraft({ ...comboDraft, tipo: event.target.value as AdminCombo['tipo'] })} className="mt-1 min-h-11 w-full rounded-lg border bg-white p-2">
                  <option value="fechado">Fechado</option><option value="aberto">Aberto</option>
                </select>
              </label>
            )}
            {comboDraft.tipo === 'fechado' ? (
              <label className="block text-sm font-bold">Lista fixa (uma linha por item)<textarea name="composicao" defaultValue={comboDraft.composicao.join('\n')} className="mt-1 min-h-32 w-full rounded-lg border p-2" /></label>
            ) : (
              <>
                <label className="block text-sm font-bold">Total de itens<input name="totalItens" type="number" min="1" value={comboDraft.totalItens} onChange={(event) => setComboDraft({ ...comboDraft, totalItens: Number(event.target.value) })} className="mt-1 min-h-11 w-full rounded-lg border p-2" /></label>
                <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border p-3">
                  <p className="text-sm font-bold">Pratos que podem ser escolhidos</p>
                  {pratosSelecionaveis.map((prato) => (
                    <label key={prato.id} className="flex min-h-9 items-center gap-3 text-sm">
                      <input type="checkbox" checked={comboDraft.pratosIds.includes(prato.id)} onChange={(event) => setComboDraft({
                        ...comboDraft,
                        pratosIds: event.target.checked ? [...comboDraft.pratosIds, prato.id] : comboDraft.pratosIds.filter((id) => id !== prato.id),
                      })} className="h-5 w-5 accent-emerald-700" />
                      {prato.nome}
                    </label>
                  ))}
                </div>
                <label className="flex min-h-10 items-center gap-3 text-sm font-bold"><input name="permiteRepetir" type="checkbox" checked={comboDraft.permiteRepetir} onChange={(event) => setComboDraft({ ...comboDraft, permiteRepetir: event.target.checked })} className="h-5 w-5 accent-emerald-700" /> Permitir repetir pratos</label>
                <label className="flex min-h-10 items-center gap-3 text-sm font-bold"><input name="entregaGratis" type="checkbox" checked={comboDraft.entregaGratis} onChange={(event) => setComboDraft({ ...comboDraft, entregaGratis: event.target.checked })} className="h-5 w-5 accent-emerald-700" /> Entrega grátis</label>
              </>
            )}
            <label className="flex min-h-10 items-center gap-3 text-sm font-bold"><input type="checkbox" checked={comboDraft.ativo} onChange={(event) => setComboDraft({ ...comboDraft, ativo: event.target.checked })} className="h-5 w-5 accent-emerald-700" /> Ativo</label>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button type="button" onClick={() => setComboDraft(null)} className="min-h-12 rounded-xl bg-slate-100 font-bold">Cancelar</button>
              <button type="submit" className="min-h-12 rounded-xl bg-emerald-700 font-black text-white">Salvar combo</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default AdminPanel;
