import React, { useEffect, useState } from 'react';
import { UserRound, X } from 'lucide-react';
import PinInput from './PinInput';
import {
  clearCustomerSession,
  clearLocalCustomer,
  createCustomerPin,
  CustomerProfile,
  deleteCustomer,
  getCustomerSession,
  isObviousPin,
  loadLocalCustomer,
  loadLocalSavedCard,
  requestPinReset,
  resetCustomerPin,
  saveCustomer,
  saveLocalCustomer,
  saveLocalSavedCard,
  SavedCard,
  verifyCustomerPin,
} from '../services/customerService';

interface CustomerAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const emptyProfile = (): CustomerProfile => ({
  nome: '',
  whatsapp: '',
  email: '',
  endereco: {
    rua: '',
    numero: '',
    bairro: '',
    cidade: '',
    cep: '',
    complemento: '',
    referencia: '',
  },
});

const digitsOnly = (value: string) => value.replace(/\D/g, '');

const CustomerAccountModal: React.FC<CustomerAccountModalProps> = ({ isOpen, onClose }) => {
  const [profile, setProfile] = useState<CustomerProfile>(emptyProfile);
  const [savedCard, setSavedCard] = useState<SavedCard | null>(null);
  const [pin, setPin] = useState('');
  const [showPinLogin, setShowPinLogin] = useState(false);
  const [showPinChange, setShowPinChange] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [forgotPinMode, setForgotPinMode] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const [resetCodeRequested, setResetCodeRequested] = useState(false);
  const [resetPin, setResetPin] = useState('');
  const [confirmResetPin, setConfirmResetPin] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const savedCustomer = loadLocalCustomer();
    const nextProfile = savedCustomer ?? emptyProfile();
    setProfile(nextProfile);
    setSavedCard(savedCustomer ? loadLocalSavedCard() : null);
    setShowPinLogin(!savedCustomer && !getCustomerSession(nextProfile.whatsapp));
    setShowPinChange(false);
    setCurrentPin('');
    setNewPin('');
    setConfirmNewPin('');
    setForgotPinMode(false);
    setResetCode('');
    setResetCodeRequested(false);
    setResetPin('');
    setConfirmResetPin('');
    setPin('');
    setForgotPinMode(false);
    setResetCode('');
    setResetCodeRequested(false);
    setResetPin('');
    setConfirmResetPin('');
    setMessage('');
    setError('');
  }, [isOpen]);

  if (!isOpen) return null;

  const updateAddress = (field: keyof CustomerProfile['endereco'], value: string) => {
    setProfile((current) => ({ ...current, endereco: { ...current.endereco, [field]: value } }));
  };

  const verifyPin = async (value = pin) => {
    setError('');
    setMessage('');
    setIsLoading(true);
    try {
      const result = await verifyCustomerPin(profile.whatsapp, value);
      setProfile(result.customer);
      setSavedCard(result.savedCard);
      saveLocalCustomer(result.customer);
      setShowPinLogin(false);
      setPin('');
      setMessage(`Olá, ${result.customer.nome}! Seus dados foram carregados.`);
    } catch (verificationError) {
      setError(verificationError instanceof Error ? verificationError.message : 'WhatsApp ou PIN inválido.');
    } finally {
      setIsLoading(false);
    }
  };

  const sendResetCode = async () => {
    setError('');
    setMessage('');
    setIsLoading(true);
    try {
      const result = await requestPinReset(profile.whatsapp);
      setResetCodeRequested(true);
      setMessage(result.message);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível solicitar a recuperação do PIN.');
    } finally {
      setIsLoading(false);
    }
  };

  const submitResetPin = async () => {
    setError('');
    setMessage('');
    if (resetPin.length !== 4 || resetPin !== confirmResetPin) {
      setError('Confirme o mesmo PIN novo de 4 dígitos nos dois campos.');
      return;
    }
    setIsLoading(true);
    try {
      await resetCustomerPin(profile.whatsapp, resetCode, resetPin);
      const result = await verifyCustomerPin(profile.whatsapp, resetPin);
      setProfile(result.customer);
      setSavedCard(result.savedCard);
      saveLocalCustomer(result.customer);
      setShowPinLogin(false);
      setForgotPinMode(false);
      setResetCodeRequested(false);
      setResetCode('');
      setResetPin('');
      setConfirmResetPin('');
      setMessage('Seu PIN foi redefinido e seus dados foram carregados.');
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : 'Não foi possível redefinir o PIN.');
    } finally {
      setIsLoading(false);
    }
  };

  const submitPinChange = async () => {
    setError('');
    setMessage('');
    if (newPin.length !== 4 || newPin !== confirmNewPin) {
      setError('Confirme o mesmo PIN novo de 4 dígitos nos dois campos.');
      return;
    }
    setIsLoading(true);
    try {
      const verified = await verifyCustomerPin(profile.whatsapp, currentPin);
      setProfile(verified.customer);
      setSavedCard(verified.savedCard);
      saveLocalCustomer(verified.customer);
      await createCustomerPin(profile.whatsapp, newPin, {
        accessToken: getCustomerSession(profile.whatsapp),
      });
      setShowPinChange(false);
      setCurrentPin('');
      setNewPin('');
      setConfirmNewPin('');
      setMessage('Seu PIN foi trocado.');
    } catch (changeError) {
      setError(changeError instanceof Error ? changeError.message : 'Não foi possível trocar o PIN.');
    } finally {
      setIsLoading(false);
    }
  };

  const submitProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setIsLoading(true);
    const safeProfile: CustomerProfile = {
      nome: profile.nome.trim(),
      whatsapp: digitsOnly(profile.whatsapp),
      email: profile.email.trim(),
      endereco: { ...profile.endereco },
    };
    try {
      saveLocalCustomer(safeProfile);
      const saveResult = await saveCustomer(safeProfile, {
        accessToken: getCustomerSession(safeProfile.whatsapp),
      });
      setSavedCard(saveResult.savedCard);
      saveLocalSavedCard(saveResult.savedCard);
      setProfile(safeProfile);
      setMessage(saveResult.profileUpdated
        ? 'Seus dados foram salvos.'
        : 'A cópia deste navegador foi salva. Entre com seu PIN para sincronizar o cadastro do servidor.');
    } catch (saveError) {
      console.error('Não foi possível sincronizar o cadastro do cliente:', saveError);
      setError(saveError instanceof Error
        ? `${saveError.message} A cópia deste navegador foi mantida.`
        : 'Não foi possível salvar no servidor. A cópia deste navegador foi mantida.');
    } finally {
      setIsLoading(false);
    }
  };

  const removeProfile = async () => {
    const whatsapp = digitsOnly(profile.whatsapp);
    const token = getCustomerSession(whatsapp);
    if (!token) {
      setShowPinLogin(true);
      setError('Digite seu PIN para confirmar a exclusão dos dados do servidor.');
      return;
    }
    if (!window.confirm('Tem certeza de que deseja excluir seus dados salvos?')) return;
    setError('');
    setMessage('');
    setIsLoading(true);
    try {
      await deleteCustomer(whatsapp, token);
      clearLocalCustomer();
      clearCustomerSession();
      setProfile(emptyProfile());
      setSavedCard(null);
      setShowPinLogin(true);
      setMessage('Seus dados foram excluídos');
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Não foi possível excluir os dados.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <button type="button" className="absolute inset-0 bg-slate-950/60" onClick={onClose} aria-label="Fechar Meus Dados" />
      <section role="dialog" aria-modal="true" aria-labelledby="customer-account-title" className="relative max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="customer-account-title" className="flex items-center gap-2 text-xl font-black text-slate-900">
            <UserRound className="text-emerald-700" /> Meus Dados
          </h2>
          <button type="button" onClick={onClose} className="rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label="Fechar">
            <X size={20} />
          </button>
        </div>

        <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
          Seu PIN protege seus dados e seu cartão salvo. Nunca compartilhe. O PIN nunca fica salvo neste dispositivo.
        </p>

        <form onSubmit={submitProfile} className="space-y-3">
          <label className="block text-sm font-bold">WhatsApp
            <input required inputMode="tel" value={profile.whatsapp} onChange={(event) => {
              const nextWhatsapp = digitsOnly(event.target.value).slice(0, 13);
              if (nextWhatsapp !== profile.whatsapp) {
                clearCustomerSession();
                setProfile({ ...emptyProfile(), whatsapp: nextWhatsapp });
                setSavedCard(null);
                setShowPinLogin(true);
                setShowPinChange(false);
                setPin('');
                setCurrentPin('');
                setNewPin('');
                setConfirmNewPin('');
              } else {
                setProfile({ ...profile, whatsapp: nextWhatsapp });
              }
            }} className="mt-1 min-h-11 w-full rounded-lg border px-3" />
          </label>

          {showPinLogin && (
            <section className="space-y-3 rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
              {!forgotPinMode ? (
                <>
                  <p className="text-sm font-bold text-slate-800">Digite seu PIN para acessar os dados salvos</p>
                  <PinInput label="PIN de acesso" value={pin} onChange={setPin} disabled={isLoading} />
                  <button type="button" onClick={() => void verifyPin()} disabled={isLoading || pin.length !== 4 || digitsOnly(profile.whatsapp).length < 10} className="min-h-10 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white disabled:opacity-50">
                    {isLoading ? 'Verificando...' : 'Entrar'}
                  </button>
                  <button type="button" onClick={() => { setForgotPinMode(true); setError(''); }} className="block text-sm font-semibold text-slate-700 underline">Esqueci meu PIN</button>
                </>
              ) : (
                <>
                  <p className="text-sm font-bold text-slate-800">Recuperação do PIN por e-mail</p>
                  {!resetCodeRequested ? (
                    <button type="button" onClick={() => void sendResetCode()} disabled={isLoading || digitsOnly(profile.whatsapp).length < 10} className="min-h-10 rounded-lg border border-emerald-700 px-3 text-sm font-bold text-emerald-800 disabled:opacity-50">
                      {isLoading ? 'Enviando...' : 'Enviar código de recuperação'}
                    </button>
                  ) : (
                    <>
                      <input aria-label="Código de recuperação" inputMode="numeric" value={resetCode} onChange={(event) => setResetCode(digitsOnly(event.target.value).slice(0, 6))} className="min-h-11 w-full rounded-lg border px-3" placeholder="Código de 6 dígitos" />
                      <div><p className="mb-2 text-sm font-semibold">Novo PIN</p><PinInput label="Novo PIN de recuperação" value={resetPin} onChange={setResetPin} disabled={isLoading} /></div>
                      <div><p className="mb-2 text-sm font-semibold">Repita o PIN</p><PinInput label="Confirme o novo PIN de recuperação" value={confirmResetPin} onChange={setConfirmResetPin} disabled={isLoading} /></div>
                      {isObviousPin(resetPin) && <p className="text-xs font-semibold text-amber-800">Evite PINs óbvios como 1234. O PIN ainda poderá ser usado.</p>}
                      <button type="button" onClick={() => void submitResetPin()} disabled={isLoading || resetCode.length !== 6 || resetPin.length !== 4 || confirmResetPin.length !== 4} className="min-h-10 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white disabled:opacity-50">
                        {isLoading ? 'Redefinindo...' : 'Redefinir PIN'}
                      </button>
                    </>
                  )}
                  <button type="button" onClick={() => { setForgotPinMode(false); setResetCodeRequested(false); setError(''); }} className="block text-sm font-semibold text-slate-700 underline">Voltar</button>
                </>
              )}
            </section>
          )}

          {!showPinLogin && profile.whatsapp && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setShowPinLogin(true)} className="min-h-9 rounded-lg bg-slate-100 px-3 text-xs font-bold text-slate-700">Acessar com PIN</button>
              <button type="button" onClick={() => { setShowPinChange((open) => !open); setError(''); }} className="min-h-9 rounded-lg bg-emerald-50 px-3 text-xs font-bold text-emerald-800">Trocar meu PIN</button>
            </div>
          )}

          {showPinChange && (
            <section className="space-y-3 rounded-xl border border-slate-200 p-4">
              <p className="text-sm font-bold text-slate-800">Confirme seu PIN atual e escolha um novo</p>
              <div><p className="mb-2 text-sm font-semibold">PIN atual</p><PinInput label="PIN atual" value={currentPin} onChange={setCurrentPin} disabled={isLoading} /></div>
              <div><p className="mb-2 text-sm font-semibold">Novo PIN</p><PinInput label="Novo PIN" value={newPin} onChange={setNewPin} disabled={isLoading} /></div>
              <div><p className="mb-2 text-sm font-semibold">Repita o PIN</p><PinInput label="Confirme o novo PIN" value={confirmNewPin} onChange={setConfirmNewPin} disabled={isLoading} /></div>
              {isObviousPin(newPin) && <p className="text-xs font-semibold text-amber-800">Evite PINs óbvios como 1234. O PIN ainda poderá ser usado.</p>}
              <button type="button" onClick={() => void submitPinChange()} disabled={isLoading || currentPin.length !== 4 || newPin.length !== 4 || confirmNewPin.length !== 4} className="min-h-10 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white disabled:opacity-50">
                {isLoading ? 'Salvando...' : 'Salvar novo PIN'}
              </button>
            </section>
          )}

          {savedCard && <p className="rounded-lg bg-slate-50 p-3 text-sm font-semibold text-slate-700">Cartão salvo: {savedCard.bandeira.toUpperCase()} •••• {savedCard.ultimos4}</p>}

          <label className="block text-sm font-bold">Nome
            <input required value={profile.nome} onChange={(event) => setProfile({ ...profile, nome: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border px-3" />
          </label>
          <label className="block text-sm font-bold">E-mail
            <input required type="email" value={profile.email} onChange={(event) => setProfile({ ...profile, email: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border px-3" />
          </label>
          <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
            <label className="block text-sm font-bold">Rua
              <input value={profile.endereco.rua} onChange={(event) => updateAddress('rua', event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border px-3" />
            </label>
            <label className="block text-sm font-bold">Número
              <input value={profile.endereco.numero} onChange={(event) => updateAddress('numero', event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border px-3" />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-bold">Bairro
              <input value={profile.endereco.bairro} onChange={(event) => updateAddress('bairro', event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border px-3" />
            </label>
            <label className="block text-sm font-bold">Cidade
              <input value={profile.endereco.cidade} onChange={(event) => updateAddress('cidade', event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border px-3" />
            </label>
          </div>
          <label className="block text-sm font-bold">CEP
            <input value={profile.endereco.cep} onChange={(event) => updateAddress('cep', event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border px-3" />
          </label>
          <label className="block text-sm font-bold">Complemento
            <input value={profile.endereco.complemento} onChange={(event) => updateAddress('complemento', event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border px-3" />
          </label>
          <label className="block text-sm font-bold">Referência
            <input value={profile.endereco.referencia} onChange={(event) => updateAddress('referencia', event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border px-3" />
          </label>

          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
          <div className="grid grid-cols-2 gap-3 pt-2">
            <button type="button" onClick={removeProfile} disabled={isLoading || !profile.whatsapp} className="min-h-11 rounded-lg border border-red-200 px-3 text-sm font-bold text-red-700 disabled:opacity-50">
              Excluir meus dados
            </button>
            <button type="submit" disabled={isLoading} className="min-h-11 rounded-lg bg-emerald-700 px-3 text-sm font-black text-white disabled:opacity-50">
              {isLoading ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};

export default CustomerAccountModal;
