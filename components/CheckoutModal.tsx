
import React, { useState, useEffect, useRef } from 'react';
import { X, MessageCircle, AlertCircle, Search, Loader2, Store, Bike, CreditCard, Copy, CheckCircle } from 'lucide-react';
import { CartItem, KitDefinition } from '../types';
import { DELIVERY_ZONES, PICKUP_INFO } from '../constants';
import { ErpApiError, erpService, isErpConfigured, StockReservation } from '../services/erpService';
import { HORARIO_ALMOCO, PRATOS_QUENTES } from '../data/ofertas';
import { detectCardBrand, detectCardBrandFromBin, loadMercadoPagoSdk, tokenizeCard } from '../services/mercadoPagoSdk';
import { getApiUrl } from '../services/apiUrl';
import PinInput from './PinInput';
import {
  authorizeCustomerDevice,
  clearCustomerSession,
  clearLocalCustomer,
  CustomerProfile,
  createCustomerPin,
  getCustomerSession,
  isObviousPin,
  loadLocalCustomer,
  loadLocalSavedCard,
  requestPinReset,
  resetCustomerPin,
  SavedCard,
  saveCustomer,
  saveLocalCustomer,
  saveLocalSavedCard,
  verifyCustomerPin,
} from '../services/customerService';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  selectedKit: KitDefinition | null;
  isOfferCheckout?: boolean;
  freeDelivery?: boolean;
  onPaymentApproved?: () => void;
}

type FulfillmentType = 'delivery' | 'pickup';
type PaymentMethod = 'mp-pix' | 'card' | 'manual';
type PaymentStatus = 'idle' | 'pending' | 'approved' | 'rejected';

const API_URL = getApiUrl();
const MP_PUBLIC_KEY = import.meta.env.VITE_MP_PUBLIC_KEY || import.meta.env.MP_PUBLIC_KEY || '';

interface PaymentResponse {
  payment_id: string | number;
  status: PaymentStatus;
  status_detail?: string;
  qr_code?: string;
  qr_code_base64?: string;
}

interface ApiErrorResponse {
  error?: string;
}

const digitsOnly = (value: string) => value.replace(/\D/g, '');

const getInstallmentOptions = (total: number) => total < 10
  ? [1]
  : [1, 2, 3].filter((count) => total / count >= 5);

interface TokenizationErrorDetail {
  code: string;
  description: string;
}

const getTokenizationErrorDetails = (error: unknown): TokenizationErrorDetail[] => {
  const candidates: unknown[] = [];
  if (Array.isArray(error)) {
    candidates.push(...error);
  } else if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    if (Array.isArray(record.cause)) candidates.push(...record.cause);
    else if (record.cause && typeof record.cause === 'object') candidates.push(record.cause);
    candidates.push(error);
  } else if (error instanceof Error) {
    candidates.push(error);
  }

  return candidates.flatMap((candidate) => {
    if (!candidate || typeof candidate !== 'object') return [];
    const detail = candidate as Record<string, unknown>;
    const code = typeof detail.code === 'string' || typeof detail.code === 'number'
      ? String(detail.code)
      : '';
    const description = [detail.description, detail.message]
      .find((value): value is string => typeof value === 'string' && value.length > 0) ?? '';
    return code || description ? [{ code, description }] : [];
  });
};

const getSdkErrorMessage = (error: unknown) => {
  const details = getTokenizationErrorDetails(error)
    .map(({ code, description }) => [code, description].filter(Boolean).join(': '))
    .filter(Boolean);
  if (error instanceof Error) {
    const cause = (error as Error & { cause?: unknown }).cause;
    const causeMessage = cause instanceof Error
      ? cause.message
      : typeof cause === 'string'
        ? cause
        : '';
    return [error.message, causeMessage, ...details].filter(Boolean).join(' - ') || 'Erro desconhecido do SDK.';
  }
  return details.join(' - ') || 'Erro desconhecido do SDK.';
};

const readApiResponse = async <T,>(response: Response): Promise<T> => {
  let payload: T & ApiErrorResponse;
  try {
    payload = await response.json() as T & ApiErrorResponse;
  } catch {
    throw new Error('O servidor retornou uma resposta inválida.');
  }
  if (!response.ok) {
    throw new Error(payload.error || `A solicitação falhou (${response.status}).`);
  }
  return payload;
};

const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  items,
  selectedKit,
  isOfferCheckout = false,
  freeDelivery = false,
  onPaymentApproved,
}) => {
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>('delivery');
  const [name, setName] = useState('');
  const [cep, setCep] = useState('');
  const [address, setAddress] = useState('');
  const [number, setNumber] = useState('');
  const [city, setCity] = useState('');
  const [complement, setComplement] = useState('');
  const [reference, setReference] = useState('');
  const [selectedNeighborhood, setSelectedNeighborhood] = useState('');
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('mp-pix');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardholderName, setCardholderName] = useState('');
  const [expirationMonth, setExpirationMonth] = useState('');
  const [expirationYear, setExpirationYear] = useState('');
  // NUNCA SALVAR DADOS DO CARTÃO - CVV SEMPRE OBRIGATÓRIO
  // Somente bandeira e últimos 4 dígitos podem ser guardados após aprovação.
  const [securityCode, setSecurityCode] = useState('');
  const [cpf, setCpf] = useState('');
  const [installments, setInstallments] = useState(1);
  const [sdkReady, setSdkReady] = useState(false);
  const [cardError, setCardError] = useState('');
  const [cardBrandNotice, setCardBrandNotice] = useState('');
  const [paymentId, setPaymentId] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('idle');
  const [paymentStatusDetail, setPaymentStatusDetail] = useState('');
  const [pixCode, setPixCode] = useState('');
  const [pixQrCode, setPixQrCode] = useState('');
  const [orderCode, setOrderCode] = useState('');
  const [orderSent, setOrderSent] = useState(false);
  const [paymentPollError, setPaymentPollError] = useState('');
  const [observation, setObservation] = useState('');
  const [pickupTime, setPickupTime] = useState('');
  const [isLoadingCep, setIsLoadingCep] = useState(false);
  
  const [errors, setErrors] = useState({ 
      name: false, 
      whatsapp: false,
      email: false,
      address: false, 
      neighborhood: false, 
      cep: false, 
      number: false,
      pickupTime: false
  });
  const [receiptLink, setReceiptLink] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [reservationError, setReservationError] = useState('');
  const [stockReservation, setStockReservation] = useState<StockReservation | null>(null);
  const [saveCustomerForNext, setSaveCustomerForNext] = useState(true);
  const [customerLookupMessage, setCustomerLookupMessage] = useState('');
  const [customerLookupFound, setCustomerLookupFound] = useState(false);
  const [customerPinMode, setCustomerPinMode] = useState<'login' | 'create'>('login');
  const [customerPin, setCustomerPin] = useState('');
  const [newCustomerPin, setNewCustomerPin] = useState('');
  const [confirmCustomerPin, setConfirmCustomerPin] = useState('');
  const [customerPinError, setCustomerPinError] = useState('');
  const [customerPinLoading, setCustomerPinLoading] = useState(false);
  const [forgotPinMode, setForgotPinMode] = useState(false);
  const [pinResetCode, setPinResetCode] = useState('');
  const [pinResetRequested, setPinResetRequested] = useState(false);
  const [pinResetNewPin, setPinResetNewPin] = useState('');
  const [pinResetConfirmPin, setPinResetConfirmPin] = useState('');
  const [savedCard, setSavedCard] = useState<SavedCard | null>(null);
  const [customerSaveMessage, setCustomerSaveMessage] = useState('');
  const [customerSaveError, setCustomerSaveError] = useState('');
  const lastLookupWhatsapp = useRef('');
  const customerPhoneForFields = useRef('');
  const savedCustomerOrderCode = useRef('');
  const clearedCartOrderCode = useRef('');
  const nameInputRef = useRef<HTMLInputElement>(null);

  const clearCustomerFields = () => {
    setName('');
    setEmail('');
    setCep('');
    setAddress('');
    setNumber('');
    setCity('');
    setComplement('');
    setReference('');
    setSelectedNeighborhood('');
    setDeliveryFee(0);
    customerPhoneForFields.current = '';
  };

  const applyCustomerProfile = (profile: CustomerProfile) => {
    const phone = profile.whatsapp.replace(/\D/g, '');
    setWhatsapp(phone);
    setName(profile.nome);
    setEmail(profile.email);
    setAddress(profile.endereco.rua);
    setNumber(profile.endereco.numero);
    setSelectedNeighborhood(profile.endereco.bairro);
    setCity(profile.endereco.cidade);
    setCep(profile.endereco.cep);
    setComplement(profile.endereco.complemento);
    setReference(profile.endereco.referencia);
    customerPhoneForFields.current = phone;
    lastLookupWhatsapp.current = phone;
  };

  const getCheckoutCustomerProfile = (): CustomerProfile => ({
    nome: name.trim(),
    whatsapp: whatsapp.replace(/\D/g, ''),
    email: email.trim(),
    endereco: {
      rua: address.trim(),
      numero: number.trim(),
      bairro: selectedNeighborhood.trim(),
      cidade: city.trim(),
      cep: cep.trim(),
      complemento: complement.trim(),
      referencia: reference.trim(),
    },
  });

  const persistCustomerForOrder = async (currentOrderCode: string, currentPaymentId?: string) => {
    if (!saveCustomerForNext) return;
    const profile = getCheckoutCustomerProfile();
    try {
      saveLocalCustomer(profile);
      setCustomerSaveError('');
    } catch (error) {
      console.error('Não foi possível salvar a cópia local dos dados do cliente:', error);
      setCustomerSaveError('Não foi possível salvar os dados neste navegador.');
      return;
    }

    try {
      const saveResult = await saveCustomer(profile, {
        accessToken: getCustomerSession(profile.whatsapp),
        orderCode: currentOrderCode,
        paymentId: currentPaymentId,
      });
      saveLocalSavedCard(saveResult.savedCard);
      if (customerPinMode === 'create' && newCustomerPin.length === 4) {
        if (!currentPaymentId) {
          setCustomerSaveMessage('Os dados foram salvos neste navegador. O PIN será cadastrado no servidor após um pagamento aprovado.');
        } else {
          await createCustomerPin(profile.whatsapp, newCustomerPin, {
            accessToken: getCustomerSession(profile.whatsapp),
            orderCode: currentOrderCode,
            paymentId: currentPaymentId,
          });
          authorizeCustomerDevice(profile.whatsapp);
          setCustomerSaveMessage('Seus dados e PIN foram salvos para a próxima compra.');
          setNewCustomerPin('');
          setConfirmCustomerPin('');
          setCustomerPinMode('login');
        }
      } else {
        setCustomerSaveMessage(saveResult.profileUpdated
          ? 'Seus dados foram salvos para a próxima compra.'
          : 'A compra foi registrada. Entre com seu PIN ou recupere-o para sincronizar alterações do cadastro.');
      }
      setCustomerSaveError('');
    } catch (error) {
      console.error('Não foi possível sincronizar os dados do cliente:', error);
      setCustomerSaveError(error instanceof Error
        ? `${error.message} A cópia deste navegador foi mantida.`
        : 'Não foi possível sincronizar com o servidor. A cópia deste navegador foi mantida.');
    }
  };

  useEffect(() => {
      if (fulfillmentType === 'pickup') {
          setDeliveryFee(0);
      } else if (selectedNeighborhood) {
            if (freeDelivery) {
              setDeliveryFee(0);
              return;
            }
            let price = 0;
            for (const zone of DELIVERY_ZONES) {
                if (zone.neighborhoods.includes(selectedNeighborhood)) {
                    price = zone.price;
                    break;
                }
            }
            setDeliveryFee(price);
      }
  }, [fulfillmentType, selectedNeighborhood, freeDelivery]);

  useEffect(() => {
    if (!selectedKit) return;
    const complementsTotal = items.reduce((total, item) => {
      const complementUnitPrice = (item.selectedComplements ?? [])
        .reduce((complementTotal, complement) => complementTotal + complement.preco, 0);
      return total + complementUnitPrice * item.quantity;
    }, 0);
    const availableOptions = getInstallmentOptions(selectedKit.price + complementsTotal + deliveryFee);
    if (!availableOptions.includes(installments)) setInstallments(1);
  }, [selectedKit, items, deliveryFee, installments]);

  useEffect(() => {
    if (isOpen && paymentStatus !== 'pending') {
      setReceiptLink('');
      setOrderSent(false);
      setReservationError('');
      setPaymentMethod('mp-pix');
      setPaymentId('');
      setPaymentStatus('idle');
      setPaymentStatusDetail('');
      setPixCode('');
      setPixQrCode('');
      setOrderCode('');
      setStockReservation(null);
      setCardError('');
      setCardBrandNotice('');
      setPaymentPollError('');
      setName('');
      setWhatsapp('');
      setEmail('');
      setCep('');
      setAddress('');
      setNumber('');
      setCity('');
      setComplement('');
      setReference('');
      setSelectedNeighborhood('');
      setDeliveryFee(0);
      setSaveCustomerForNext(true);
      setCustomerLookupMessage('');
      setCustomerLookupFound(false);
      setCustomerPinMode('login');
      setCustomerPin('');
      setNewCustomerPin('');
      setConfirmCustomerPin('');
      setCustomerPinError('');
      setCustomerPinLoading(false);
      setForgotPinMode(false);
      setPinResetCode('');
      setPinResetRequested(false);
      setPinResetNewPin('');
      setPinResetConfirmPin('');
      setSavedCard(null);
      setCustomerSaveMessage('');
      setCustomerSaveError('');
      lastLookupWhatsapp.current = '';
      customerPhoneForFields.current = '';
      savedCustomerOrderCode.current = '';
      setCardNumber('');
      setCardholderName('');
      setExpirationMonth('');
      setExpirationYear('');
      setSecurityCode('');
      setCpf('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || paymentMethod !== 'card') return;
    if (!MP_PUBLIC_KEY || MP_PUBLIC_KEY.startsWith('[COLOQUE_')) {
      setCardError('Configure MP_PUBLIC_KEY no arquivo .env para habilitar o cartão.');
      setSdkReady(false);
      console.log('SDK Mercado Pago carregado: false');
      return;
    }

    let active = true;
    setSdkReady(false);
    setCardError('');
    console.log('SDK Mercado Pago carregado: false');
    loadMercadoPagoSdk()
      .then(() => {
        if (active) {
          setSdkReady(true);
          console.log('SDK Mercado Pago carregado: true');
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setSdkReady(false);
          setCardError(error instanceof Error ? error.message : 'Não foi possível carregar o SDK.');
          console.log('SDK Mercado Pago carregado: false');
        }
      });

    return () => {
      active = false;
    };
  }, [isOpen, paymentMethod]);

  useEffect(() => {
    if (!isOpen || !paymentId || paymentStatus !== 'pending') return;
    let active = true;
    let timer: number;

    const checkPayment = async () => {
      try {
        const response = await fetch(`${API_URL}/api/pagamento/status/${encodeURIComponent(paymentId)}`);
        const status = await readApiResponse<PaymentResponse>(response);
        if (!active) return;
        setPaymentStatus(status.status);
        setPaymentStatusDetail(status.status_detail ?? '');
        setPaymentPollError('');
      } catch (error) {
        if (active) {
          console.error('Erro ao verificar o pagamento:', error);
          setPaymentPollError(error instanceof Error ? error.message : 'Não foi possível verificar o pagamento.');
        }
      } finally {
        if (active) timer = window.setTimeout(checkPayment, 5000);
      }
    };

    timer = window.setTimeout(checkPayment, 5000);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isOpen, paymentId, paymentStatus]);

  useEffect(() => {
    if (paymentStatus !== 'rejected' || !stockReservation) return;
    erpService.cancelReservation(stockReservation.reservationId)
      .catch((error: unknown) => {
        console.error('Não foi possível cancelar a reserva após pagamento recusado:', error);
      });
  }, [paymentStatus, stockReservation]);

  useEffect(() => {
    if (!isOpen || paymentStatus !== 'approved' || paymentMethod === 'manual'
      || !saveCustomerForNext || !orderCode || !paymentId
      || savedCustomerOrderCode.current === orderCode) return;
    savedCustomerOrderCode.current = orderCode;
    void persistCustomerForOrder(orderCode, paymentId);
  }, [isOpen, paymentStatus, paymentMethod, saveCustomerForNext, orderCode, paymentId]);

  useEffect(() => {
    if (!isOpen || paymentStatus !== 'approved' || paymentMethod === 'manual' || !orderCode
      || clearedCartOrderCode.current === orderCode) return;
    clearedCartOrderCode.current = orderCode;
    onPaymentApproved?.();
  }, [isOpen, paymentStatus, paymentMethod, orderCode, onPaymentApproved]);

  const normalizeText = (text: string) => {
    return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  };

  const handleCepBlur = async () => {
    const cleanCep = cep.replace(/\D/g, '');
    if (cleanCep.length !== 8) return;

    setIsLoadingCep(true);
    setErrors(prev => ({ ...prev, cep: false }));

    try {
        const response = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`);
        const data = await response.json();

        if (data.erro) {
            setErrors(prev => ({ ...prev, cep: true }));
            return;
        }

        setAddress(data.logradouro);
        setCity(data.localidade ?? '');
        const apiNeighborhood = normalizeText(data.bairro);
        let neighborhoodFound = false;

        for (const zone of DELIVERY_ZONES) {
            const match = zone.neighborhoods.find(nb => normalizeText(nb) === apiNeighborhood);
            if (match) {
                setSelectedNeighborhood(match);
                setDeliveryFee(freeDelivery ? 0 : zone.price);
                neighborhoodFound = true;
                break;
            }
        }

        if (!neighborhoodFound) {
             for (const zone of DELIVERY_ZONES) {
                const match = zone.neighborhoods.find(nb => 
                    apiNeighborhood.includes(normalizeText(nb)) || normalizeText(nb).includes(apiNeighborhood)
                );
                if (match) {
                    setSelectedNeighborhood(match);
                    setDeliveryFee(freeDelivery ? 0 : zone.price);
                    neighborhoodFound = true;
                    break;
                }
            }
        }
    } catch (error) {
        console.error("Erro ao buscar CEP", error);
        setErrors(prev => ({ ...prev, cep: true }));
    } finally {
        setIsLoadingCep(false);
    }
  };

  const handleNeighborhoodChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const neighborhoodName = e.target.value;
    setSelectedNeighborhood(neighborhoodName);
    if (!neighborhoodName) {
      setDeliveryFee(0);
      return;
    }
    if (errors.neighborhood) setErrors(prev => ({ ...prev, neighborhood: false }));
    let price = 0;
    for (const zone of DELIVERY_ZONES) {
      if (zone.neighborhoods.includes(neighborhoodName)) {
        price = freeDelivery ? 0 : zone.price;
        break;
      }
    }
    setDeliveryFee(price);
  };

  if (!isOpen || !selectedKit) return null;

  const deliveryAddress = fulfillmentType === 'delivery'
    ? `${address}${number ? ', Nº ' + number : ''}${selectedNeighborhood ? ' - ' + selectedNeighborhood : ''}`
    : PICKUP_INFO.address;

  const totalComplementPrice = items.reduce((total, item) => {
    const complementUnitPrice = (item.selectedComplements ?? [])
      .reduce((complementTotal, complement) => complementTotal + complement.preco, 0);
    return total + complementUnitPrice * item.quantity;
  }, 0);
  const totalPrice = selectedKit.price + totalComplementPrice + deliveryFee;
  const lowStockItems = isOfferCheckout ? [] : items.filter(item => item.stock < 5);
  const hasLowStockItems = lowStockItems.length > 0;

  const createReceiptPayload = (reservation: StockReservation | null) => ({
    orderCode: `PF${Date.now()}`,
    date: new Date().toISOString(),
    customerName: name,
    customerWhatsapp: whatsapp.replace(/\D/g, ''),
    customerEmail: email.trim(),
    fulfillmentType,
    cep,
    address,
    number,
    neighborhood: selectedNeighborhood,
    city,
    complement,
    reference,
    pickupTime,
    items: items.map((item) => {
      const selectedNames = (item.selectedComplements ?? [])
        .map((complement) => `${complement.nome}${complement.preco > 0 ? ` (+${complement.preco.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })})` : ''}`)
        .join(' + ');
      const details = [
        item.isOffer ? item.description : '',
        selectedNames ? `Complementos: ${selectedNames}` : '',
        item.itemObservation ? `Observação: ${item.itemObservation}` : '',
        item.selectedComplements?.length
          ? `Subtotal do prato: ${(item.price * item.quantity).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`
          : '',
      ].filter(Boolean).join('\n');
      return { title: item.title, quantity: item.quantity, details: details || undefined };
    }),
    selectedKitName: selectedKit.name,
    selectedKitPrice: selectedKit.price,
    deliveryFee,
    totalPrice,
    paymentMethod: paymentMethod === 'manual' ? 'link' : paymentMethod === 'card' ? 'mercado_pago_credito' : 'pix',
    observation,
    orderAlert: items.map(item => item.orderAlert).filter((alert): alert is string => Boolean(alert)).join('\n'),
    lowStockWarning: hasLowStockItems,
    reservationId: reservation?.reservationId,
    reservationExpiresAt: reservation?.expiresAt,
  });

  const buildWhatsAppMessage = (code: string, receipt: string, reservation: StockReservation | null) => {
    let message = `*NOVO PEDIDO - PRATOFIT* 🥗\n\n`;
    message += `*Pedido:* ${code}\n`;
    if (reservation) {
      message += `*Reserva ERP:* ${reservation.reservationId}\n`;
      message += `*Reserva válida até:* ${new Date(reservation.expiresAt).toLocaleString('pt-BR')}\n`;
    }
    message += `*Cliente:* ${name}\n*WhatsApp:* ${whatsapp}\n`;

    if (fulfillmentType === 'delivery') {
      message += `*MODO:* ENTREGA 🛵\n`;
      message += `*Endereço:* ${deliveryAddress}\n`;
      message += `*CEP:* ${cep}\n`;
      if (city) message += `*Cidade:* ${city}\n`;
      if (complement) message += `*Complemento:* ${complement}\n`;
      if (reference) message += `*Referência:* ${reference}\n`;
      message += freeDelivery
        ? `*Bairro:* ${selectedNeighborhood} (ENTREGA GRÁTIS)\n`
        : `*Bairro:* ${selectedNeighborhood} (+${deliveryFee.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })})\n`;
    } else {
      message += `*MODO:* RETIRADA NA LOJA 🛍️\n`;
      message += `*Horário de Retirada:* ${pickupTime}\n`;
    }

    if (observation) message += `*Obs:* ${observation}\n`;
    items.forEach((item) => {
      if (item.orderAlert) message += `*ALERTA:* ${item.orderAlert}\n`;
    });
    message += `--------------------------------\n`;
    message += `*Plano:* ${selectedKit?.name}\n`;
    message += `*Itens:* ${((selectedKit?.price ?? 0) + totalComplementPrice).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}\n`;
    if (totalComplementPrice > 0) {
      message += `*Adicionais:* ${totalComplementPrice.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}\n`;
    }
    if (fulfillmentType === 'delivery') {
      message += `*Taxa:* ${deliveryFee.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}\n`;
    }
    message += `*TOTAL:* ${totalPrice.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}\n`;
    if (hasLowStockItems) {
      message += `*ATENÇÃO:* Alguns itens estão com estoque baixo (menos de 5 unidades). Pode ocorrer falta se outro cliente comprar antes de você.\n`;
    }
    message += `--------------------------------\n`;
    items.forEach((item) => {
      const selectedNames = item.selectedComplements?.map((complement) => complement.nome).join(' + ');
      const lineTotal = item.price > 0
        ? (item.price * item.quantity).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
        : 'Incluído no plano';
      message += `• ${item.quantity}x ${item.title}${selectedNames ? ` + ${selectedNames}` : ''} - ${lineTotal}\n`;
      if (item.itemObservation) message += `   Obs.: ${item.itemObservation}\n`;
      if (item.isOffer && item.description) {
        item.description.split('\n').forEach((detail) => { message += `   - ${detail}\n`; });
      }
    });
    message += `--------------------------------\n`;
    message += `*CUPOM PARA LOJA:* ${receipt}\n`;
    if (paymentMethod === 'mp-pix') message += '✅ *PAGAMENTO PIX APROVADO*';
    else if (paymentMethod === 'card') message += '✅ *PAGAMENTO COM CARTÃO APROVADO*';
    else message += '💬 *PAGAMENTO A COMBINAR PELO WHATSAPP*';
    return message;
  };

  const sendOrderToWhatsApp = () => {
    if (!orderCode || !receiptLink) return;
    if (paymentMethod !== 'manual' && paymentStatus !== 'approved') return;
    if (paymentMethod === 'manual' && saveCustomerForNext
      && savedCustomerOrderCode.current !== orderCode) {
      savedCustomerOrderCode.current = orderCode;
      void persistCustomerForOrder(orderCode);
    }
    const message = buildWhatsAppMessage(orderCode, receiptLink, stockReservation);
    window.open(`https://wa.me/5583988109997?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };

  const choosePaymentMethod = (method: PaymentMethod) => {
    if (isSending || paymentStatus === 'pending' || paymentStatus === 'approved' || orderSent) return;
    setPaymentMethod(method);
    setCardBrandNotice('');
    if (method === 'card') setSdkReady(false);
    setPaymentId('');
    setPaymentStatus('idle');
    setPaymentStatusDetail('');
    setPixCode('');
    setPixQrCode('');
    setPaymentPollError('');
    setOrderCode('');
    setReceiptLink('');
  };

  const handleFinishOrder = async () => {
    const hasHotDish = isOfferCheckout && items.some((item) => PRATOS_QUENTES.some((prato) => prato.id === item.id));
    if (hasHotDish) {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: HORARIO_ALMOCO.fusoHorario,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(new Date());
      const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? 0);
      const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? 0);
      const currentMinutes = hour * 60 + minute;
      if (currentMinutes < HORARIO_ALMOCO.inicio * 60 || currentMinutes >= HORARIO_ALMOCO.fim * 60) {
        setReservationError('Pratos quentes só podem ser pedidos das 10h às 14h (horário de Brasília).');
        return;
      }
    }

    const newErrors = {
      name: !name.trim() || name.trim().split(' ').length < 2,
      whatsapp: whatsapp.replace(/\D/g, '').length < 10,
      email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()),
      address: fulfillmentType === 'delivery' ? !address.trim() : false,
      number: fulfillmentType === 'delivery' ? !number.trim() : false,
      neighborhood: fulfillmentType === 'delivery' ? !selectedNeighborhood : false,
      cep: fulfillmentType === 'delivery' ? cep.replace(/\D/g, '').length !== 8 : false,
      pickupTime: fulfillmentType === 'pickup' ? !pickupTime : false
    };

    setErrors(newErrors);
    if (Object.values(newErrors).some(Boolean)) return;

    if (saveCustomerForNext && !customerLookupFound && customerPinMode === 'create'
      && (newCustomerPin.length !== 4 || newCustomerPin !== confirmCustomerPin)) {
      setCustomerPinError('Crie e repita o mesmo PIN de 4 dígitos para continuar.');
      return;
    }

    let normalizedExpiryMonth = '';
    let normalizedExpiryYear = '';
    if (paymentMethod === 'card') {
      const cardDigits = digitsOnly(cardNumber);
      const cpfDigits = digitsOnly(cpf);
      const monthDigits = digitsOnly(expirationMonth);
      const yearDigits = digitsOnly(expirationYear);
      const month = Number(monthDigits);
      const year = yearDigits.length === 2 ? 2000 + Number(yearDigits) : Number(yearDigits);
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      if (!sdkReady || !MP_PUBLIC_KEY) {
        setCardError('O pagamento com cartão não está configurado. Confira a chave pública do Mercado Pago.');
        return;
      }
      if (cardDigits.length < 13 || cardDigits.length > 19) {
        setCardError('Confira o número do cartão.');
        return;
      }
      if (!cardholderName.trim()) {
        setCardError('Informe o nome impresso no cartão.');
        return;
      }
      if (!/^\d{1,2}$/.test(monthDigits) || month < 1 || month > 12) {
        setCardError('Informe um mês de validade entre 01 e 12.');
        return;
      }
      if (!/^(?:\d{2}|\d{4})$/.test(yearDigits)) {
        setCardError('Informe o ano da validade com 2 ou 4 dígitos.');
        return;
      }
      if (year < currentYear || (year === currentYear && month < currentMonth)) {
        setCardError('A validade informada já passou.');
        return;
      }
      if (![3, 4].includes(digitsOnly(securityCode).length)) {
        setCardError('Confira o código de segurança (CVV).');
        return;
      }
      if (cpfDigits.length !== 11) {
        setCardError('Informe um CPF com 11 dígitos.');
        return;
      }
      normalizedExpiryMonth = String(month).padStart(2, '0');
      normalizedExpiryYear = String(year);
    }

    setIsSending(true);
    setReservationError('');
    setCardError('');
    setPaymentPollError('');
    setPaymentId('');
    setPaymentStatus('idle');
    setPaymentStatusDetail('');
    setPixCode('');
    setPixQrCode('');
    setOrderCode('');
    setReceiptLink('');
    setOrderSent(false);
    let reservation: StockReservation | null = null;
    let cardBin = '';
    let paymentMethodId: string | undefined;

    try {
      let cardToken: Awaited<ReturnType<typeof tokenizeCard>> | null = null;
      if (paymentMethod === 'card') {
        const numeroLimpo = digitsOnly(cardNumber);
        cardBin = numeroLimpo.slice(0, 6);
        const numeroMascarado = `${'*'.repeat(Math.max(0, numeroLimpo.length - 4))}${numeroLimpo.slice(-4)}`;
        console.log('BIN para detectar:', cardBin, 'Numero limpo (mascarado):', numeroMascarado);
        const manualBrand = detectCardBrandFromBin(cardBin);
        let detectedBrand: string | null = null;
        try {
          detectedBrand = await detectCardBrand(MP_PUBLIC_KEY, cardBin);
        } catch (detectionError) {
          console.warn('Não foi possível consultar a bandeira no SDK; usando reconhecimento local.', detectionError);
          detectedBrand = manualBrand;
        }
        if (manualBrand === 'master') detectedBrand = 'master';
        else detectedBrand = detectedBrand || manualBrand;
        if (!detectedBrand) {
          setCardBrandNotice(`BIN ${cardBin}: Não consegui identificar a bandeira, mas vou tentar tokenizar mesmo assim.`);
        } else {
          setCardBrandNotice('');
        }
        console.log('BIN:', cardBin, 'Bandeira detectada:', detectedBrand);
        console.log('Tentando tokenizar com bandeira:', detectedBrand, 'bin:', cardBin);
        const cardholderNameForToken = cardholderName.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        try {
          cardToken = await tokenizeCard(MP_PUBLIC_KEY, {
            cardNumber: numeroLimpo,
            cardholderName: cardholderNameForToken,
            cardExpirationMonth: normalizedExpiryMonth,
            cardExpirationYear: normalizedExpiryYear,
            securityCode: digitsOnly(securityCode),
            identificationType: 'CPF',
            identificationNumber: digitsOnly(cpf),
          }, manualBrand === 'master' ? 'master' : detectedBrand);
        } catch (tokenError) {
          const details = getTokenizationErrorDetails(tokenError);
          console.error('Erro real de tokenização do Mercado Pago:', details.length ? details : [{
            code: '',
            description: tokenError instanceof Error ? tokenError.message : 'O SDK não retornou detalhes do erro.',
          }]);
          setCardError(`Token não gerado: ${getSdkErrorMessage(tokenError)}`);
          return;
        }
        const sdkMethodId = cardToken.payment_method_id?.toLowerCase().replace('mastercard', 'master').replace('american_express', 'amex');
        paymentMethodId = manualBrand === 'master' ? 'master' : sdkMethodId || detectedBrand || undefined;
        console.log('Bandeira detectada:', paymentMethodId || null);
        setCardNumber('');
        setSecurityCode('');
        setCpf('');
      }

      if (!isOfferCheckout && isErpConfigured) {
        const reservationItems = [...items.reduce((byProduct, item) => {
          if (!item.externalProductId) return byProduct;
          byProduct.set(item.externalProductId, (byProduct.get(item.externalProductId) ?? 0) + item.quantity);
          return byProduct;
        }, new Map<string, number>())].map(([externalProductId, quantity]) => ({ externalProductId, quantity }));
        if (reservationItems.length > 0) {
          try {
            reservation = await erpService.createReservation(
              reservationItems,
              name.trim(),
              crypto.randomUUID()
            );
            setStockReservation(reservation);
          } catch (error) {
            if (!(error instanceof ErpApiError)
              || (error.status !== undefined && error.status < 500)) {
              throw error;
            }
            console.warn('ERP indisponível, usando cardápio local');
          }
        }
      }

      const receiptPayload = createReceiptPayload(reservation);
      const response = await fetch(`${API_URL}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(receiptPayload)
      });
      const orderData = await readApiResponse<{ receiptLink: string; orderCode: string; orderId: string }>(response);
      if (!orderData.receiptLink || !orderData.orderCode || !orderData.orderId) {
        throw new Error('O servidor não retornou os dados do pedido.');
      }
      setReceiptLink(orderData.receiptLink);
      setOrderCode(orderData.orderCode);

      if (paymentMethod === 'manual') {
        setOrderSent(true);
        return;
      }

      const paymentOrder = {
        ...receiptPayload,
        orderId: orderData.orderId,
        orderCode: orderData.orderCode,
      };
      const customer = { nome: name.trim(), whatsapp: whatsapp.replace(/\D/g, ''), email: email.trim() };
      const paymentEndpoint = paymentMethod === 'mp-pix' ? 'pix' : 'cartao';
      const paymentRequest = paymentMethod === 'mp-pix'
        ? { pedido: paymentOrder, total: totalPrice, cliente: customer }
        : {
          pedido: paymentOrder,
          total: totalPrice,
          cliente: customer,
          token_cartao: cardToken?.id,
          payment_method_id: paymentMethodId,
          parcelas: getInstallmentOptions(totalPrice).includes(installments) ? installments : 1,
        };
      if (paymentMethod === 'card' && (!cardToken?.id || !cardToken.id.trim())) {
        setCardError('Token não gerado: o SDK do Mercado Pago não retornou um identificador de token.');
        return;
      }
      const body = paymentRequest;
      console.log('Chaves enviadas ao backend:', Object.keys(body));
      if (paymentMethod === 'card') {
        const token = cardToken?.id;
        console.log('Enviando ao backend:', JSON.stringify({
          token_cartao: token ? '[REDACTED]' : null,
          payment_method_id: paymentMethodId,
          parcelas: getInstallmentOptions(totalPrice).includes(installments) ? installments : 1,
          total: totalPrice,
          temToken: Boolean(token),
          tokenLength: token?.length ?? 0,
        }));
      }
      const paymentResponse = await fetch(`${API_URL}/api/pagamento/${paymentEndpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payment = await readApiResponse<PaymentResponse>(paymentResponse);
      if (!payment.payment_id) throw new Error('O Mercado Pago não retornou o identificador do pagamento.');
      setPaymentId(String(payment.payment_id));
      setPaymentStatus(payment.status);
      setPaymentStatusDetail(payment.status_detail ?? '');
      if (paymentMethod === 'mp-pix') {
        if (!payment.qr_code || !payment.qr_code_base64) {
          throw new Error('O Mercado Pago não retornou o QR Code do Pix.');
        }
        setPixCode(payment.qr_code);
        setPixQrCode(payment.qr_code_base64);
      }
    } catch (err) {
      console.error('Erro ao finalizar pedido:', err);
      if (reservation) {
        try {
          await erpService.cancelReservation(reservation.reservationId);
        } catch (cancelError) {
          console.error('Erro ao cancelar reserva após falha do pedido:', cancelError);
        }
        setStockReservation(null);
      }

      setReservationError(
        err instanceof Error
          ? `${err.message}${reservation ? ' A reserva criada foi cancelada.' : ''}`
          : 'Não foi possível reservar o estoque. Tente novamente.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleWhatsappChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const digits = event.target.value.replace(/\D/g, '').slice(0, 13);
    setWhatsapp(digits);
    if (errors.whatsapp) setErrors((previous) => ({ ...previous, whatsapp: false }));

    if (customerPhoneForFields.current && customerPhoneForFields.current !== digits) {
      clearCustomerFields();
      setCustomerLookupFound(false);
      setCustomerLookupMessage('');
      setCustomerPinMode('login');
      setCustomerPin('');
      setNewCustomerPin('');
      setConfirmCustomerPin('');
      setCustomerPinError('');
      setForgotPinMode(false);
      setPinResetCode('');
      setPinResetRequested(false);
      setPinResetNewPin('');
      setPinResetConfirmPin('');
      setSavedCard(null);
    }

    if (digits.length !== 11) {
      if (lastLookupWhatsapp.current !== digits) {
        lastLookupWhatsapp.current = '';
        setCustomerLookupFound(false);
        setCustomerLookupMessage('');
        setCustomerPinError('');
        setSavedCard(null);
      }
      return;
    }
    if (lastLookupWhatsapp.current === digits) return;

    lastLookupWhatsapp.current = digits;
    customerPhoneForFields.current = digits;
    setCustomerPin('');
    setNewCustomerPin('');
    setConfirmCustomerPin('');
    setCustomerPinError('');
    setCustomerPinMode('login');
    setForgotPinMode(false);
    setPinResetCode('');
    setPinResetRequested(false);
    setPinResetNewPin('');
    setPinResetConfirmPin('');
    setSavedCard(null);
    const localCustomer = loadLocalCustomer(digits);
    if (localCustomer) {
      applyCustomerProfile(localCustomer);
      setCustomerLookupFound(true);
      setSavedCard(loadLocalSavedCard());
      setCustomerLookupMessage(`Olá, ${localCustomer.nome}! Seus dados foram preenchidos. Confere se está tudo certo?`);
    } else {
      setCustomerLookupFound(false);
      setCustomerLookupMessage('Digite seu PIN para carregar um cadastro existente ou escolha criar um PIN para a primeira compra.');
    }
  };

  const verifyPinAndLoadCustomer = async (pin: string) => {
    setCustomerPinLoading(true);
    setCustomerPinError('');
    try {
      const result = await verifyCustomerPin(whatsapp, pin);
      applyCustomerProfile(result.customer);
      saveLocalCustomer(result.customer);
      setSavedCard(result.savedCard);
      setCustomerLookupFound(true);
      setCustomerPin('');
      setCustomerPinMode('login');
      setForgotPinMode(false);
      setCustomerLookupMessage(`Olá, ${result.customer.nome}! Seus dados foram preenchidos. Confere se está tudo certo?`);
    } catch (error) {
      setCustomerPinError(error instanceof Error ? error.message : 'WhatsApp ou PIN inválido.');
    } finally {
      setCustomerPinLoading(false);
    }
  };

  const requestForgotPinCode = async () => {
    setCustomerPinLoading(true);
    setCustomerPinError('');
    try {
      const result = await requestPinReset(whatsapp);
      setPinResetRequested(true);
      setCustomerLookupMessage(result.message);
    } catch (error) {
      setCustomerPinError(error instanceof Error ? error.message : 'Não foi possível solicitar a recuperação do PIN.');
    } finally {
      setCustomerPinLoading(false);
    }
  };

  const resetForgottenPin = async () => {
    setCustomerPinLoading(true);
    setCustomerPinError('');
    try {
      if (pinResetNewPin.length !== 4 || pinResetNewPin !== pinResetConfirmPin) {
        throw new Error('Confirme o mesmo PIN novo de 4 dígitos nos dois campos.');
      }
      await resetCustomerPin(whatsapp, pinResetCode, pinResetNewPin);
      const result = await verifyCustomerPin(whatsapp, pinResetNewPin);
      applyCustomerProfile(result.customer);
      saveLocalCustomer(result.customer);
      setSavedCard(result.savedCard);
      setCustomerLookupFound(true);
      setCustomerLookupMessage(`Olá, ${result.customer.nome}! Seus dados foram preenchidos. Confere se está tudo certo?`);
      setPinResetRequested(false);
      setPinResetCode('');
      setPinResetNewPin('');
      setPinResetConfirmPin('');
    } catch (error) {
      setCustomerPinError(error instanceof Error ? error.message : 'Não foi possível redefinir o PIN.');
    } finally {
      setCustomerPinLoading(false);
    }
  };

  const editCustomerFields = () => {
    nameInputRef.current?.focus();
    setCustomerLookupMessage('Edite os campos necessários e finalize o pedido para atualizar seus dados.');
  };

  const clearSavedCustomerData = () => {
    clearLocalCustomer();
    clearCustomerSession();
    clearCustomerFields();
    setWhatsapp('');
    setCustomerPin('');
    setNewCustomerPin('');
    setConfirmCustomerPin('');
    setCustomerPinError('');
    setCustomerPinMode('login');
    setForgotPinMode(false);
    setPinResetCode('');
    setPinResetRequested(false);
    setPinResetNewPin('');
    setPinResetConfirmPin('');
    setSavedCard(null);
    setCustomerLookupFound(false);
    setCustomerLookupMessage('Os dados salvos neste navegador foram limpos.');
  };

  const handleCepChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value.replace(/\D/g, '');
    if (val.length > 8) val = val.slice(0, 8);
    if (val.length > 5) val = val.replace(/^(\d{5})(\d)/, '$1-$2');
    setCep(val);
    if (errors.cep) setErrors(prev => ({...prev, cep: false}));
  };

  const copyPixCode = async () => {
    try {
      await navigator.clipboard.writeText(pixCode);
      setPaymentPollError('Código Pix copiado.');
    } catch (error) {
      console.error('Não foi possível copiar o código Pix:', error);
      setPaymentPollError('Não foi possível copiar. Selecione e copie o código Pix manualmente.');
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] animate-fade-in-up">
        <div className="bg-emerald-600 p-4 flex justify-between items-center text-white flex-shrink-0">
          <h2 className="font-bold text-lg flex items-center gap-2"><MessageCircle size={24} /> Finalizar Pedido</h2>
          <button onClick={onClose} className="p-1 hover:bg-white/20 rounded-full transition-colors"><X size={20} /></button>
        </div>
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          <div className="flex bg-gray-100 p-1 rounded-xl">
              <button onClick={() => setFulfillmentType('delivery')} className={`flex-1 py-2 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-all ${fulfillmentType === 'delivery' ? 'bg-white text-emerald-600 shadow-sm' : 'text-gray-500'}`}><Bike size={18} /> Entrega</button>
              <button onClick={() => setFulfillmentType('pickup')} className={`flex-1 py-2 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-all ${fulfillmentType === 'pickup' ? 'bg-white text-emerald-600 shadow-sm' : 'text-gray-500'}`}><Store size={18} /> Retirada</button>
          </div>
          <div className="bg-orange-50 p-4 rounded-xl border border-orange-100 shadow-sm">
            <div className="flex justify-between items-end">
                <span className="font-bold text-gray-800 text-lg">Total:</span>
                <span className="font-extrabold text-emerald-600 text-2xl">{totalPrice.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
            </div>
            {freeDelivery && fulfillmentType === 'delivery' && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-bold text-emerald-800">
                Entrega grátis aplicada ao Kit 20.
              </div>
            )}
          </div>
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="mb-2 font-bold text-slate-800">Resumo do pedido</h3>
            <p className="mb-2 text-sm text-slate-600">{selectedKit.name}</p>
            <ul className="space-y-1 text-sm text-slate-700">
              {items.map((item) => (
                <li key={item.id}>
                  {item.quantity}x {item.title} — {item.price > 0
                    ? (item.price * item.quantity).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
                    : 'Incluído no plano'}
                  {item.selectedComplements && item.selectedComplements.length > 0 && (
                    <span className="block pl-4 text-xs text-slate-500">+ {item.selectedComplements.map((complement) => complement.nome).join(' + ')}</span>
                  )}
                  {item.itemObservation && <span className="block pl-4 text-xs text-slate-500">Obs.: {item.itemObservation}</span>}
                  {item.isOffer && item.description && <span className="block whitespace-pre-line pl-4 text-xs text-slate-500">{item.description}</span>}
                </li>
              ))}
            </ul>
            {totalComplementPrice > 0 && <p className="mt-2 text-xs font-semibold text-slate-600">Adicionais: {totalComplementPrice.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</p>}
            {items.some((item) => item.orderAlert) && (
              <p className="mt-3 whitespace-pre-line rounded-lg bg-amber-50 p-2 text-sm font-bold text-amber-900">
                {items.map((item) => item.orderAlert).filter(Boolean).join('\n')}
              </p>
            )}
          </section>
          {hasLowStockItems && (
            <div className="rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-800">
              <strong>Atenção:</strong> Algumas marmitas selecionadas estão com estoque baixo ({lowStockItems.length} {lowStockItems.length > 1 ? 'itens' : 'item'}) e podem ficar indisponíveis por vendas não avisadas.
            </div>
          )}
          {reservationError && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <strong>Não foi possível finalizar:</strong> {reservationError}
            </div>
          )}
          <div className="space-y-3">
            <label className="block text-sm font-medium text-gray-700 mb-1">WhatsApp <span className="text-red-500">*</span>
              <input type="tel" value={whatsapp} onChange={handleWhatsappChange} className={`mt-1 w-full rounded-lg border px-3 py-2 outline-none ${errors.whatsapp ? 'border-red-500 bg-red-50' : 'border-gray-300'}`} placeholder="DDD + número" autoComplete="tel" />
              {errors.whatsapp && <span className="text-xs text-red-600">Informe um WhatsApp válido.</span>}
            </label>
            {customerLookupMessage && (
              <p role="status" className={`rounded-lg p-3 text-sm ${customerLookupFound ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-50 text-slate-700'}`}>
                {customerLookupMessage}
              </p>
            )}
            {whatsapp.replace(/\D/g, '').length === 11 && !customerLookupFound && (
              <section className="space-y-3 rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
                <p className="text-xs text-slate-700">Seu PIN protege seus dados e seu cartão salvo. Nunca compartilhe.</p>
                {!forgotPinMode && customerPinMode === 'login' ? (
                  <>
                    <p className="text-sm font-bold text-slate-800">Já tem cadastro? Digite seu PIN de 4 dígitos para carregar seus dados.</p>
                    <PinInput label="PIN de acesso" value={customerPin} onChange={(value) => { setCustomerPin(value); setCustomerPinError(''); }} disabled={customerPinLoading} />
                    <button type="button" onClick={() => void verifyPinAndLoadCustomer(customerPin)} disabled={customerPinLoading || customerPin.length !== 4} className="min-h-10 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white disabled:opacity-50">
                      {customerPinLoading ? 'Verificando...' : 'Entrar'}
                    </button>
                    <div className="flex flex-wrap gap-4 text-sm">
                      <button type="button" onClick={() => { setForgotPinMode(true); setCustomerPinError(''); }} className="font-semibold text-slate-700 underline">Esqueci meu PIN</button>
                      <button type="button" onClick={() => { setCustomerPinMode('create'); setCustomerPinError(''); }} className="font-semibold text-emerald-800 underline">Primeira compra? Criar PIN</button>
                    </div>
                  </>
                ) : forgotPinMode ? (
                  <>
                    <p className="text-sm font-bold text-slate-800">Recuperar PIN pelo e-mail cadastrado</p>
                    {!pinResetRequested ? (
                      <button type="button" onClick={() => void requestForgotPinCode()} disabled={customerPinLoading} className="min-h-10 rounded-lg border border-emerald-700 px-3 text-sm font-bold text-emerald-800 disabled:opacity-50">
                        {customerPinLoading ? 'Enviando...' : 'Enviar código de recuperação'}
                      </button>
                    ) : (
                      <>
                        <input aria-label="Código de recuperação" inputMode="numeric" value={pinResetCode} onChange={(event) => setPinResetCode(event.target.value.replace(/\D/g, '').slice(0, 6))} className="min-h-11 w-full rounded-lg border px-3" placeholder="Código de 6 dígitos enviado por e-mail" />
                        <div>
                          <p className="mb-2 text-sm font-semibold">Novo PIN</p>
                          <PinInput label="Novo PIN de recuperação" value={pinResetNewPin} onChange={(value) => { setPinResetNewPin(value); setCustomerPinError(''); }} disabled={customerPinLoading} />
                        </div>
                        <div>
                          <p className="mb-2 text-sm font-semibold">Repita o PIN</p>
                          <PinInput label="Confirme o novo PIN de recuperação" value={pinResetConfirmPin} onChange={(value) => { setPinResetConfirmPin(value); setCustomerPinError(''); }} disabled={customerPinLoading} />
                        </div>
                        {isObviousPin(pinResetNewPin) ? <p className="text-xs font-semibold text-amber-800">Evite PINs óbvios como 1234. O PIN ainda poderá ser usado.</p> : null}
                        <button type="button" onClick={() => void resetForgottenPin()} disabled={customerPinLoading || pinResetCode.length !== 6 || pinResetNewPin.length !== 4 || pinResetConfirmPin.length !== 4} className="min-h-10 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white disabled:opacity-50">
                          {customerPinLoading ? 'Redefinindo...' : 'Redefinir PIN'}
                        </button>
                      </>
                    )}
                    <button type="button" onClick={() => { setForgotPinMode(false); setPinResetRequested(false); setCustomerPinError(''); }} className="block text-sm font-semibold text-slate-700 underline">Voltar</button>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-bold text-slate-800">Crie seu PIN de 4 dígitos para suas próximas compras</p>
                    <div>
                      <p className="mb-2 text-sm font-semibold">PIN</p>
                      <PinInput label="Crie um PIN de 4 dígitos" value={newCustomerPin} onChange={(value) => { setNewCustomerPin(value); setCustomerPinError(''); }} disabled={customerPinLoading} />
                    </div>
                    <div>
                      <p className="mb-2 text-sm font-semibold">Repita o PIN</p>
                      <PinInput label="Repita o PIN de 4 dígitos" value={confirmCustomerPin} onChange={(value) => { setConfirmCustomerPin(value); setCustomerPinError(''); }} disabled={customerPinLoading} />
                    </div>
                    {isObviousPin(newCustomerPin) ? <p className="text-xs font-semibold text-amber-800">Evite PINs óbvios como 1234. O PIN ainda poderá ser usado.</p> : null}
                    <button type="button" onClick={() => { setCustomerPinMode('login'); setCustomerPinError(''); }} className="text-sm font-semibold text-emerald-800 underline">Já tenho um PIN? Entrar</button>
                  </>
                )}
                {customerPinError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{customerPinError}</p>}
              </section>
            )}
            {customerLookupFound && (
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={editCustomerFields} className="min-h-9 rounded-lg bg-slate-100 px-3 text-xs font-bold text-slate-700">Editar meus dados</button>
                <button type="button" onClick={clearSavedCustomerData} className="min-h-9 rounded-lg bg-red-50 px-3 text-xs font-bold text-red-700">Limpar dados salvos</button>
              </div>
            )}
            {savedCard && (
              <p className="rounded-lg bg-slate-50 p-3 text-sm font-semibold text-slate-700">
                Cartão salvo: {savedCard.bandeira.toUpperCase()} •••• {savedCard.ultimos4}
              </p>
            )}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Nome Completo <span className="text-red-500">*</span></label>
              <input ref={nameInputRef} type="text" value={name} onChange={(e) => {setName(e.target.value); if (errors.name) setErrors(prev => ({ ...prev, name: false }));}} className={`w-full px-3 py-2 border rounded-lg outline-none ${errors.name ? 'border-red-500 bg-red-50' : 'border-gray-300'}`} placeholder="Ex: Maria Silva" />
              {errors.name && <span className="text-xs text-red-600">Informe seu nome e sobrenome.</span>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">
                E-mail <span className="text-red-500">*</span>
                <input type="email" value={email} onChange={(event) => { setEmail(event.target.value); if (errors.email) setErrors((previous) => ({ ...previous, email: false })); }} className={`mt-1 w-full rounded-lg border px-3 py-2 outline-none ${errors.email ? 'border-red-500 bg-red-50' : 'border-gray-300'}`} placeholder="voce@email.com" autoComplete="email" />
                {errors.email && <span className="text-xs text-red-600">Informe um e-mail válido.</span>}
              </label>
            </div>
            {fulfillmentType === 'delivery' ? (
                <>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">CEP <span className="text-red-500">*</span></label>
                        <div className="flex gap-2">
                            <input type="text" value={cep} onChange={handleCepChange} onBlur={handleCepBlur} className={`flex-1 px-3 py-2 border rounded-lg outline-none ${errors.cep ? 'border-red-500' : 'border-gray-300'}`} placeholder="00000-000" />
                            <button type="button" onClick={handleCepBlur} disabled={isLoadingCep} className="bg-emerald-100 text-emerald-700 px-3 py-2 rounded-lg">{isLoadingCep ? <Loader2 size={20} className="animate-spin" /> : <Search size={20} />}</button>
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Bairro <span className="text-red-500">*</span></label>
                        <select value={selectedNeighborhood} onChange={handleNeighborhoodChange} className={`w-full px-3 py-2 border rounded-lg outline-none bg-white ${errors.neighborhood ? 'border-red-500' : 'border-gray-300'}`}>
                            <option value="">Selecione o bairro...</option>
                            {selectedNeighborhood && !DELIVERY_ZONES.some((zone) => zone.neighborhoods.includes(selectedNeighborhood)) && <option value={selectedNeighborhood}>{selectedNeighborhood}</option>}
                            {DELIVERY_ZONES.map((zone) => (
                                <optgroup key={zone.label} label={zone.label}>
                                    {zone.neighborhoods.sort().map(nb => <option key={nb} value={nb}>{freeDelivery ? nb : `${nb} (+ R$ ${zone.price.toFixed(2)})`}</option>)}
                                </optgroup>
                            ))}
                        </select>
                    </div>
                    <div className="flex gap-2">
                        <div className="flex-1">
                            <label className="block text-sm font-medium text-gray-700 mb-1">Rua <span className="text-red-500">*</span></label>
                            <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} className={`w-full px-3 py-2 border rounded-lg ${errors.address ? 'border-red-500' : 'border-gray-300'}`} />
                        </div>
                        <div className="w-24">
                            <label className="block text-sm font-medium text-gray-700 mb-1">Nº <span className="text-red-500">*</span></label>
                            <input type="text" value={number} onChange={(e) => setNumber(e.target.value)} className={`w-full px-3 py-2 border rounded-lg ${errors.number ? 'border-red-500' : 'border-gray-300'}`} />
                        </div>
                    </div>
                    <label className="block text-sm font-medium text-gray-700">Cidade
                        <input type="text" value={city} onChange={(event) => setCity(event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
                    </label>
                    <label className="block text-sm font-medium text-gray-700">Complemento
                        <input type="text" value={complement} onChange={(event) => setComplement(event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
                    </label>
                    <label className="block text-sm font-medium text-gray-700">Referência
                        <input type="text" value={reference} onChange={(event) => setReference(event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
                    </label>
                </>
            ) : (
                <div className="bg-emerald-50 rounded-xl p-4 border border-emerald-100 space-y-2">
                    <p className="text-sm font-bold text-emerald-800">Retirada em: {PICKUP_INFO.address}</p>
                    <input type="time" value={pickupTime} onChange={(e) => setPickupTime(e.target.value)} className={`w-full px-3 py-2 border rounded-lg ${errors.pickupTime ? 'border-red-500' : 'border-emerald-200'}`} />
                </div>
            )}
            <label className="block rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-950">
              <span className="flex items-start gap-2 font-semibold">
                <input type="checkbox" checked={saveCustomerForNext} onChange={(event) => setSaveCustomerForNext(event.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-700" />
                Salvar meus dados para a próxima compra (facilitar meu próximo pedido)
              </span>
              <span className="mt-2 block text-xs text-emerald-900">Seus dados ficam salvos só para agilizar seus pedidos na PratoFIT. Você pode excluir quando quiser em Meus Dados. Só a bandeira e os últimos 4 dígitos do cartão aprovado são salvos; nunca salvamos número completo, validade, CVV ou token.</span>
            </label>
            {customerSaveMessage && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{customerSaveMessage}</p>}
            {customerSaveError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{customerSaveError}</p>}
            <fieldset className="space-y-3 pt-2">
              <legend className="mb-2 text-sm font-bold text-slate-800">Forma de pagamento</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                <button type="button" disabled={paymentStatus === 'pending' || paymentStatus === 'approved' || orderSent || isSending} onClick={() => choosePaymentMethod('mp-pix')} className={`min-h-16 rounded-xl border px-2 py-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-60 ${paymentMethod === 'mp-pix' ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white text-slate-600'}`}>
                  💠 Pix · {totalPrice.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                </button>
                <button type="button" disabled={paymentStatus === 'pending' || paymentStatus === 'approved' || orderSent || isSending} onClick={() => choosePaymentMethod('card')} className={`min-h-16 rounded-xl border px-2 py-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-60 ${paymentMethod === 'card' ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white text-slate-600'}`}>
                  <CreditCard size={19} className="mx-auto mb-1" /> Cartão de crédito
                </button>
                <button type="button" disabled={paymentStatus === 'pending' || paymentStatus === 'approved' || orderSent || isSending} onClick={() => choosePaymentMethod('manual')} className={`min-h-16 rounded-xl border px-2 py-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-60 ${paymentMethod === 'manual' ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white text-slate-600'}`}>
                  <MessageCircle size={19} className="mx-auto mb-1" /> Combinar no WhatsApp
                </button>
              </div>
            </fieldset>

            {paymentMethod === 'card' && (
              <section className="space-y-3 rounded-xl border border-slate-200 p-4">
                <h3 className="font-bold text-slate-800">Dados do cartão</h3>
                <label className="block text-sm font-medium text-slate-700">
                  Número do cartão
                  <input inputMode="numeric" autoComplete="off" value={cardNumber} onChange={(event) => { setCardNumber(event.target.value); setCardBrandNotice(''); }} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" placeholder="0000 0000 0000 0000" />
                </label>
                {detectCardBrandFromBin(digitsOnly(cardNumber)) === 'master' && (
                  <p className="-mt-2 text-sm font-medium text-slate-600">Mastercard</p>
                )}
                <label className="block text-sm font-medium text-slate-700">
                  Nome impresso no cartão
                  <input autoComplete="off" value={cardholderName} onChange={(event) => setCardholderName(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-sm font-medium text-slate-700">
                    Validade (MM/AA ou MM/AAAA)
                    <div className="mt-1 flex gap-2">
                      <input inputMode="numeric" autoComplete="off" value={expirationMonth} onChange={(event) => setExpirationMonth(event.target.value.replace(/\D/g, '').slice(0, 2))} className="min-h-11 w-full rounded-lg border border-slate-300 px-3" placeholder="MM" />
                      <input inputMode="numeric" autoComplete="off" value={expirationYear} onChange={(event) => setExpirationYear(event.target.value.replace(/\D/g, '').slice(0, 4))} className="min-h-11 w-full rounded-lg border border-slate-300 px-3" placeholder="AA ou AAAA" />
                    </div>
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    CVV
                    <input type="password" inputMode="numeric" autoComplete="off" value={securityCode} onChange={(event) => setSecurityCode(event.target.value.replace(/\D/g, '').slice(0, 4))} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" placeholder="CVV" />
                  </label>
                </div>
                <label className="block text-sm font-medium text-slate-700">
                  CPF do titular
                  <input inputMode="numeric" autoComplete="off" value={cpf} onChange={(event) => setCpf(event.target.value.replace(/\D/g, '').slice(0, 11))} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" placeholder="Somente números" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Parcelas
                  {totalPrice < 10 ? (
                    <span className="mt-1 flex min-h-11 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700">
                      Pagamento à vista · 1x de {totalPrice.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </span>
                  ) : (
                    <select value={installments} onChange={(event) => setInstallments(Number(event.target.value))} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3">
                      {getInstallmentOptions(totalPrice).map((numberOfInstallments) => {
                        const installmentValue = totalPrice / numberOfInstallments;
                        return <option key={numberOfInstallments} value={numberOfInstallments}>
                          {numberOfInstallments}x {numberOfInstallments === 1 ? 'à vista' : ''} de {installmentValue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                        </option>;
                      })}
                    </select>
                  )}
                </label>
                {!sdkReady && !cardError && <p className="text-sm text-slate-500">Carregando pagamento seguro...</p>}
                {cardError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{cardError}</p>}
                {cardBrandNotice && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{cardBrandNotice}</p>}
                <p className="text-xs text-slate-500">Os dados são tokenizados pelo Mercado Pago; o número e o CVV não são enviados ao nosso servidor.</p>
                <p className="text-xs text-slate-600">Por segurança, somente a bandeira e os últimos 4 dígitos do cartão aprovado podem ficar salvos. O número completo, a validade, o CVV e o token não são armazenados. Você digitará o CVV em cada compra.</p>
              </section>
            )}

            {paymentMethod === 'manual' && (
              <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                Alternativa: enviar o pedido para a loja e combinar o pagamento pelo WhatsApp.
              </p>
            )}

            {paymentMethod === 'mp-pix' && pixCode && (
              <section aria-live="polite" className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
                <h3 className="font-black text-emerald-900">{paymentStatus === 'approved' ? 'Pix confirmado' : paymentStatus === 'rejected' ? 'Pix não aprovado' : 'Aguardando pagamento...'}</h3>
                {pixQrCode && <img src={`data:image/png;base64,${pixQrCode}`} alt="QR Code Pix" className="mx-auto max-h-56 w-auto rounded-lg bg-white p-2" />}
                <p className="text-sm text-emerald-900">Escaneie o QR Code ou copie o código Pix:</p>
                <textarea readOnly value={pixCode} rows={4} className="w-full rounded-lg border border-emerald-200 bg-white p-3 text-xs" aria-label="Código Pix copia e cola" />
                <button type="button" onClick={copyPixCode} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 font-bold text-white">
                  <Copy size={17} /> Copiar código Pix
                </button>
                {paymentStatusDetail && <p className="text-xs text-emerald-800">{paymentStatusDetail}</p>}
                {paymentPollError && <p role="status" className="text-sm text-slate-600">{paymentPollError}</p>}
              </section>
            )}

            {paymentStatus === 'approved' && (
              <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-center text-emerald-900">
                <CheckCircle size={25} className="mx-auto mb-2" />
                <p className="font-black">Pagamento aprovado ✅</p>
                <p className="mt-1 text-sm">Pedido {orderCode}</p>
              </div>
            )}
            {paymentStatus === 'rejected' && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800">
                {paymentMethod === 'card' ? 'Recusado, tente outro cartão.' : 'Pix não aprovado. Gere um novo código para tentar novamente.'} {paymentStatusDetail}
              </p>
            )}
            {paymentPollError && paymentMethod !== 'mp-pix' && (
              <p role="status" className="text-sm text-slate-600">{paymentPollError}</p>
            )}
            <textarea value={observation} onChange={(e) => setObservation(e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder="Observações (opcional)" rows={2} />
          </div>
        </div>
        {receiptLink && (
          <div className="p-4 border-t bg-emerald-50 space-y-3">
            <div className="text-sm font-semibold text-emerald-800">Link do cupom para a loja</div>
            <input readOnly value={receiptLink} className="w-full rounded-2xl border border-emerald-200 bg-white px-4 py-3 text-sm text-slate-700" />
            <div className="flex gap-3">
              <button type="button" onClick={() => navigator.clipboard.writeText(receiptLink)} className="flex-1 bg-emerald-600 text-white py-3 rounded-2xl font-bold">Copiar link</button>
              <button type="button" onClick={() => window.open(receiptLink, '_blank')} className="flex-1 border border-emerald-600 text-emerald-700 py-3 rounded-2xl font-bold">Abrir cupom</button>
            </div>
          </div>
        )}
        <div className="p-4 border-t bg-gray-50 space-y-3">
          {paymentStatus === 'approved' ? (
            <button type="button" onClick={sendOrderToWhatsApp} className="w-full rounded-xl bg-emerald-700 py-3 font-black text-white shadow-lg hover:bg-emerald-800">
              <MessageCircle size={20} className="mr-2 inline" /> Enviar comprovante no WhatsApp
            </button>
          ) : orderSent ? (
            <button type="button" onClick={sendOrderToWhatsApp} className="w-full rounded-xl bg-emerald-700 py-3 font-black text-white shadow-lg hover:bg-emerald-800">
              <MessageCircle size={20} className="mr-2 inline" /> Enviar pedido no WhatsApp
            </button>
          ) : (
            <button onClick={handleFinishOrder} disabled={isSending || paymentStatus === 'pending' || (paymentMethod === 'card' && !sdkReady)} className={`w-full py-3 rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg ${isSending || paymentStatus === 'pending' || (paymentMethod === 'card' && !sdkReady) ? 'bg-emerald-300 text-white cursor-not-allowed' : 'bg-emerald-600 text-white hover:bg-emerald-700'}`}>
              {isSending ? <Loader2 size={20} className="animate-spin" /> : <CreditCard size={20} />}
              {isSending ? 'Processando...' : paymentStatus === 'pending' ? 'Aguardando pagamento...' : paymentMethod === 'card' && !sdkReady ? 'Carregando pagamento seguro...' : paymentMethod === 'mp-pix' ? 'Gerar Pix e QR Code' : paymentMethod === 'card' ? paymentStatus === 'rejected' ? 'Tentar outro cartão' : 'Pagar com cartão' : 'Criar pedido para WhatsApp'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default CheckoutModal;
