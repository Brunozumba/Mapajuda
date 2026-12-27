import React, { useState } from 'react';
import {
  X,
  Heart,
  CreditCard,
  Building2,
  Smartphone,
  CheckCircle2,
  Receipt,
  Share2,
  Sparkles,
} from 'lucide-react';
import { Campaign, Donation } from '../types';
import { formatCurrency } from '../services/territory';

interface DonationModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaigns: Campaign[];
  preselectedCampaignId?: string;
  onDonationComplete: (donation: Partial<Donation>) => void;
  currentCurrency: string;
}

export const DonationModal: React.FC<DonationModalProps> = ({
  isOpen,
  onClose,
  campaigns,
  preselectedCampaignId,
  onDonationComplete,
  currentCurrency,
}) => {
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(
    preselectedCampaignId || (campaigns[0]?.id ?? '')
  );
  const [donationType, setDonationType] = useState<'financial' | 'food'>('financial');
  const [amount, setAmount] = useState<number>(10000);
  const [paymentMethod, setPaymentMethod] = useState<
    'multicaixa_express' | 'multicaixa_ref' | 'bank_transfer' | 'mpesa' | 'card'
  >('multicaixa_express');
  const [donorName, setDonorName] = useState<string>('Manuel dos Santos');
  const [donorEmail, setDonorEmail] = useState<string>('manuel.santos@exemplo.ao');
  const [mcxPhone, setMcxPhone] = useState<string>('923456789');
  const [foodDescription, setFoodDescription] = useState<string>('');
  const [completed, setCompleted] = useState<boolean>(false);
  const [receiptData, setReceiptData] = useState<any>(null);

  if (!isOpen) return null;

  const targetCampaign = campaigns.find((c) => c.id === selectedCampaignId) || campaigns[0];

  const handleProcessDonation = (e: React.FormEvent) => {
    e.preventDefault();

    const refNumber = `REF-${Math.floor(100000 + Math.random() * 900000)}`;
    const newDonation: Partial<Donation> = {
      donorName: donorName || 'Doador Anónimo',
      donorEmail,
      campaignId: targetCampaign?.id,
      campaignTitle: targetCampaign?.title,
      organizationId: targetCampaign?.organizationId,
      type: donationType,
      amount: donationType === 'financial' ? amount : undefined,
      currency: currentCurrency,
      foodDescription: donationType === 'food' ? foodDescription : undefined,
      paymentMethod: donationType === 'financial' ? paymentMethod : 'in_kind',
      transactionReference: refNumber,
      status: 'paid',
      createdAt: new Date().toISOString(),
    };

    onDonationComplete(newDonation);
    setReceiptData({
      refNumber,
      amount,
      currency: currentCurrency,
      campaignTitle: targetCampaign?.title,
      donorName,
      date: new Date().toLocaleDateString('pt-AO'),
    });
    setCompleted(true);
  };

  const presetAmounts = [2500, 5000, 10000, 25000, 50000, 100000];

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-stone-200">
        <div className="bg-blue-800 text-white p-5 sm:p-6 relative">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 text-blue-200 hover:text-white p-1 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="flex items-center space-x-2 text-blue-300 text-xs font-bold uppercase tracking-wider mb-1">
            <Heart className="w-4 h-4 fill-blue-300" />
            <span>Doação Solidária Transparente</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white">
            Apoiar Famílias no MapaJuda
          </h2>
          <p className="text-xs text-blue-100 mt-1">
            100% dos fundos vão para causas sociais verificadas em Angola (alimentação, água, saúde, abrigo e educação).
          </p>
        </div>

        <div className="p-5 sm:p-6">
          {completed && receiptData ? (
            <div className="text-center py-4 space-y-4">
              <div className="w-16 h-16 bg-blue-100 text-blue-700 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <h3 className="text-xl font-bold text-stone-900">Doação Confirmada com Sucesso!</h3>
              <p className="text-stone-600 text-xs sm:text-sm max-w-sm mx-auto">
                Muito obrigado pelo seu gesto solidário. O seu contributo já está a alimentar famílias em Angola.
              </p>

              {/* Receipt Card */}
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 text-left text-xs text-stone-800 space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-stone-200 font-bold text-stone-900">
                  <span className="flex items-center">
                    <Receipt className="w-4 h-4 mr-1 text-blue-700" />
                    Recibo Oficial de Solidariedade
                  </span>
                  <span>{receiptData.refNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Campanha:</span>
                  <span className="font-semibold truncate max-w-[200px]">{receiptData.campaignTitle}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Valor Doado:</span>
                  <span className="font-bold text-blue-800 text-sm">
                    {formatCurrency(receiptData.amount, receiptData.currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Doador:</span>
                  <span>{receiptData.donorName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Data e Hora:</span>
                  <span>{receiptData.date}</span>
                </div>
              </div>

              <div className="pt-3 flex justify-center space-x-3">
                <button
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-semibold rounded-xl"
                >
                  Imprimir Recibo
                </button>
                <button
                  onClick={onClose}
                  className="px-6 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-xl"
                >
                  Fechar
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleProcessDonation} className="space-y-4 text-xs sm:text-sm">
              {/* Select Campaign */}
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  Campanha / Causa Destinatária
                </label>
                <select
                  value={selectedCampaignId}
                  onChange={(e) => setSelectedCampaignId(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl p-2.5 text-xs text-stone-800 font-semibold focus:ring-2 focus:ring-blue-600"
                >
                  {campaigns.map((camp) => (
                    <option key={camp.id} value={camp.id}>
                      {camp.title} ({camp.organizationName})
                    </option>
                  ))}
                </select>
              </div>

              {/* Type: Financial vs Food */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDonationType('financial')}
                  className={`p-3 rounded-xl border text-center font-bold text-xs transition ${
                    donationType === 'financial'
                      ? 'border-blue-700 bg-blue-50 text-blue-900'
                      : 'border-stone-200 text-stone-600 hover:bg-stone-50'
                  }`}
                >
                  Doação Financeira
                </button>
                <button
                  type="button"
                  onClick={() => setDonationType('food')}
                  className={`p-3 rounded-xl border text-center font-bold text-xs transition ${
                    donationType === 'food'
                      ? 'border-blue-700 bg-blue-50 text-blue-900'
                      : 'border-stone-200 text-stone-600 hover:bg-stone-50'
                  }`}
                >
                  Doar Bens / Materiais
                </button>
              </div>

              {donationType === 'financial' ? (
                <>
                  {/* Preset Amounts */}
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1.5">
                      Selecione o Valor ({currentCurrency})
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {presetAmounts.map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setAmount(val)}
                          className={`p-2 rounded-xl text-xs font-bold border transition ${
                            amount === val
                              ? 'bg-stone-900 text-white border-stone-900 shadow-sm'
                              : 'bg-stone-50 text-stone-800 border-stone-200 hover:bg-stone-100'
                          }`}
                        >
                          {formatCurrency(val, currentCurrency)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Payment Methods */}
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1.5">
                      Método de Pagamento
                    </label>
                    <div className="space-y-2">
                      <label className="flex items-center justify-between p-2.5 rounded-xl border border-stone-200 cursor-pointer hover:bg-stone-50">
                        <div className="flex items-center space-x-2">
                          <input
                            type="radio"
                            name="payment"
                            checked={paymentMethod === 'multicaixa_express'}
                            onChange={() => setPaymentMethod('multicaixa_express')}
                          />
                          <span className="font-bold text-stone-900 text-xs">
                            Multicaixa Express (Angola)
                          </span>
                        </div>
                        <span className="text-[10px] bg-red-100 text-red-800 font-bold px-1.5 py-0.5 rounded">
                          Instantâneo
                        </span>
                      </label>

                      {paymentMethod === 'multicaixa_express' && (
                        <div className="p-3 bg-stone-50 rounded-xl border border-stone-200 space-y-2">
                          <label className="block text-[11px] font-semibold text-stone-600">
                            Número de Telemóvel associado ao Multicaixa Express
                          </label>
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-stone-400">
                              +244
                            </span>
                            <input
                              type="tel"
                              value={mcxPhone}
                              onChange={(e) => setMcxPhone(e.target.value)}
                              placeholder="923 000 000"
                              className="w-full pl-14 pr-3 py-1.5 bg-white border border-stone-200 rounded-lg text-xs font-bold"
                            />
                          </div>
                          <p className="text-[10px] text-stone-500">
                            Receberá uma notificação no seu aplicativo Multicaixa Express para confirmar.
                          </p>
                        </div>
                      )}

                      <label className="flex items-center justify-between p-2.5 rounded-xl border border-stone-200 cursor-pointer hover:bg-stone-50">
                        <div className="flex items-center space-x-2">
                          <input
                            type="radio"
                            name="payment"
                            checked={paymentMethod === 'multicaixa_ref'}
                            onChange={() => setPaymentMethod('multicaixa_ref')}
                          />
                          <span className="font-semibold text-stone-900 text-xs">
                            Pagamento por Referência Multicaixa
                          </span>
                        </div>
                        <span className="text-[10px] text-stone-500">ATM / Homebanking</span>
                      </label>

                      {paymentMethod === 'multicaixa_ref' && (
                        <div className="p-3 bg-stone-50 rounded-xl border border-stone-200 text-xs space-y-1 text-stone-700">
                          <div><strong>Entidade:</strong> 00142 (MapaJuda Angola)</div>
                          <div><strong>Referência:</strong> 942 810 541</div>
                          <div><strong>Montante:</strong> {formatCurrency(amount, currentCurrency)}</div>
                        </div>
                      )}

                      <label className="flex items-center justify-between p-2.5 rounded-xl border border-stone-200 cursor-pointer hover:bg-stone-50">
                        <div className="flex items-center space-x-2">
                          <input
                            type="radio"
                            name="payment"
                            checked={paymentMethod === 'bank_transfer'}
                            onChange={() => setPaymentMethod('bank_transfer')}
                          />
                          <span className="font-semibold text-stone-900 text-xs">
                            Transferência Bancária (IBAN BAI / BFA)
                          </span>
                        </div>
                        <span className="text-[10px] text-stone-500">Comprovativo</span>
                      </label>

                      {paymentMethod === 'bank_transfer' && (
                        <div className="p-3 bg-stone-50 rounded-xl border border-stone-200 text-xs space-y-1 text-stone-700">
                          <div><strong>Banco BAI:</strong> AO06 0040 0000 9182 3910 1012 3</div>
                          <div><strong>Banco BFA:</strong> AO06 0006 0000 8124 9912 1019 8</div>
                          <div><strong>Beneficiário:</strong> Fundo Solidário MapaJuda Angola</div>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Descrição dos Alimentos ou Géneros a Entregar
                  </label>
                  <textarea
                    required
                    value={foodDescription}
                    onChange={(e) => setFoodDescription(e.target.value)}
                    rows={3}
                    placeholder="Ex: 5 sacos de arroz de 25kg, 10 caixas de leite em pó para entregar no centro do Cazenga..."
                    className="w-full bg-stone-50 border border-stone-200 rounded-xl p-2.5 text-xs text-stone-800"
                  />
                  <p className="text-[11px] text-stone-500 mt-1">
                    A organização entrará em contacto para agendar o transporte ou a receção no centro de triagem.
                  </p>
                </div>
              )}

              {/* Donor Name & Contact */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">O Seu Nome</label>
                  <input
                    type="text"
                    value={donorName}
                    onChange={(e) => setDonorName(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-200 rounded-xl p-2 text-xs text-stone-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">E-mail para Recibo</label>
                  <input
                    type="email"
                    value={donorEmail}
                    onChange={(e) => setDonorEmail(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-200 rounded-xl p-2 text-xs text-stone-800"
                  />
                </div>
              </div>

              {/* Submit CTA */}
              <div className="pt-3">
                <button
                  type="submit"
                  className="w-full bg-blue-700 hover:bg-blue-800 text-white font-bold py-3 px-6 rounded-xl text-sm transition flex items-center justify-center space-x-2 shadow-sm"
                >
                  <Heart className="w-4 h-4 fill-white" />
                  <span>
                    Confirmar Doação de {donationType === 'financial' ? formatCurrency(amount, currentCurrency) : 'Alimentos'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
