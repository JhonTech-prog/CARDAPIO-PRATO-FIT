import React, { useEffect, useMemo, useState } from 'react';
import {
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
import { MenuItem } from '../types';
import { AdminCombo, AdminSettings, StoreStatus, loadAdminSettings, saveAdminSettings } from '../data/adminSettings';
import IngredientsManager from './IngredientsManager';
import { AdminCustomer, fetchAdminCustomers } from '../services/customerService';

type AdminTab = 'cardapio' | 'ofertas' | 'combos' | 'loja';
type ComboDraft = AdminCombo & { ativo: boolean };

interface AdminPanelProps {
  items: MenuItem[];
  adminToken: string;
  onSaveItems: (items: MenuItem[]) => void;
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

const AdminPanel: React.FC<AdminPanelProps> = ({
  items,
  adminToken,
  onSaveItems,
  onExit,
  offerStatuses,
  onToggleOffer,
  storeStatus,
  onStoreStatusChange,
}) => {
  const [aba, setAba] = useState<AdminTab>('cardapio');
  const [showIngredients, setShowIngredients] = useState(false);
  const [settings, setSettings] = useState<AdminSettings>(loadAdminSettings);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('Todas');
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [isNewItem, setIsNewItem] = useState(false);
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

  const pratos = useMemo(
    () => unirPratos(items).filter((prato) => !settings.excludedMenuIds.includes(prato.id)),
    [items, settings.excludedMenuIds],
  );
  const categorias = useMemo(
    () => [...new Set(pratos.map((prato) => prato.category))].sort((a, b) => a.localeCompare(b)),
    [pratos],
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

  const submitMenuItem = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingItem) return;
    const formData = new FormData(event.currentTarget);
    const updated: MenuItem = {
      ...editingItem,
      title: String(formData.get('nome') ?? '').trim(),
      description: String(formData.get('descricao') ?? '').trim(),
      price: Number(formData.get('preco')),
      category: String(formData.get('categoria') ?? '').trim(),
      imageUrl: String(formData.get('foto') ?? '').trim(),
      available: formData.get('ativo') === 'on',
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
      category: categorias[0] ?? 'Marmitas PratoFit',
      tags: [],
      stock: 99,
      available: true,
    });
    setIsNewItem(true);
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
    }]);
  };

  const deleteMenuItem = (item: MenuItem) => {
    if (!window.confirm('Tem certeza?')) return;
    persistMenu(pratos.filter((prato) => prato.id !== item.id));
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
    { id: 'ofertas', label: 'Ofertas do Dia' },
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

        <nav className="mb-4 grid grid-cols-2 gap-2 rounded-2xl bg-white p-2 shadow-sm sm:grid-cols-4" aria-label="Seções administrativas">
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
            <label className="block text-sm font-bold">Nome<input name="nome" required defaultValue={editingItem.title} className="mt-1 min-h-11 w-full rounded-lg border p-2" /></label>
            <label className="block text-sm font-bold">Descrição / detalhes<textarea name="descricao" defaultValue={editingItem.description} className="mt-1 min-h-20 w-full rounded-lg border p-2" /></label>
            <label className="block text-sm font-bold">Preço<input name="preco" required type="number" min="0" step="0.01" defaultValue={editingItem.price} className="mt-1 min-h-11 w-full rounded-lg border p-2" /></label>
            <label className="block text-sm font-bold">Categoria
              <select name="categoria" defaultValue={editingItem.category} className="mt-1 min-h-11 w-full rounded-lg border bg-white p-2">
                {categorias.includes(editingItem.category) ? null : <option>{editingItem.category}</option>}
                {[...new Set([...categorias, 'Marmitas PratoFit', 'Pratos Quentes'])].map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <label className="block text-sm font-bold">Foto (URL)<input name="foto" type="url" defaultValue={editingItem.imageUrl} className="mt-1 min-h-11 w-full rounded-lg border p-2" /></label>
            <label className="flex min-h-11 items-center gap-3 text-sm font-bold"><input name="ativo" type="checkbox" defaultChecked={editingItem.available} className="h-5 w-5 accent-emerald-700" /> Ativo</label>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button type="button" onClick={() => { setEditingItem(null); setIsNewItem(false); }} className="min-h-12 rounded-xl bg-slate-100 font-bold">Cancelar</button>
              <button type="submit" className="min-h-12 rounded-xl bg-emerald-700 font-black text-white">Salvar prato</button>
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
