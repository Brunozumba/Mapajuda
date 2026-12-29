import React, { useEffect, useState } from 'react';
import { X, Heart, Users } from 'lucide-react';
import type { AccountUser, Campaign, HelpGroup, SocialCategory } from '../types';
import { SOCIAL_CATEGORIES } from '../services/categories';
import { REGIONS_ANGOLA, getMunicipalitiesForProvince } from '../services/territory';
import { mapaJudaApi } from '../services/api';
import { useFirebase } from '../context/FirebaseProvider';
import {
  createCampaignInFirestore,
  createHelpGroupInFirestore,
} from '../services/firestoreService';

interface CreateCampaignGroupModalProps {
  isOpen: boolean;
  initialTab?: 'campaign' | 'group';
  currentUser: AccountUser | null;
  authToken: string | null;
  onClose: () => void;
  onRequireAuth: () => void;
  onCampaignCreated: (campaign: Campaign) => void;
  onGroupCreated: (group: HelpGroup) => void;
}

export const CreateCampaignGroupModal: React.FC<CreateCampaignGroupModalProps> = ({
  isOpen,
  initialTab = 'campaign',
  currentUser,
  authToken,
  onClose,
  onRequireAuth,
  onCampaignCreated,
  onGroupCreated,
}) => {
  const [tab, setTab] = useState<'campaign' | 'group'>(initialTab);
  const [category, setCategory] = useState<SocialCategory>('alimentacao');
  const [province, setProvince] = useState(currentUser?.province || 'Luanda');
  const [municipality, setMunicipality] = useState(currentUser?.municipality || 'Cazenga');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { firebaseUser } = useFirebase();

  // Campaign fields
  const [campTitle, setCampTitle] = useState('');
  const [campDesc, setCampDesc] = useState('');
  const [financialGoal, setFinancialGoal] = useState('1500000');
  const [foodGoalUnits, setFoodGoalUnits] = useState('200');
  const [foodUnitLabel, setFoodUnitLabel] = useState('cestas básicas');
  const [beneficiaries, setBeneficiaries] = useState('500');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [collectionPoint, setCollectionPoint] = useState('');

  // Group fields
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [meetingPoint, setMeetingPoint] = useState('');
  const [itemsText, setItemsText] = useState('Arroz, fuba, óleo alimentar, roupas');
  const [whatsappLink, setWhatsappLink] = useState('');

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen || (!currentUser && !firebaseUser) || (!authToken && !firebaseUser)) return null;

  const municipalities = getMunicipalitiesForProvince(province);

  const handleProvinceChange = (nextProvince: string) => {
    setProvince(nextProvince);
    const list = getMunicipalitiesForProvince(nextProvince);
    setMunicipality(list[0] || nextProvince);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken && !firebaseUser) {
      onRequireAuth();
      return;
    }
    setError(null);
    setIsSubmitting(true);

    try {
      const useFirestoreDirect = Boolean(firebaseUser && (!authToken || authToken === 'firebase'));
      if (tab === 'campaign') {
        const campaignPayload = {
          category,
          title: campTitle,
          description: campDesc,
          organizationName:
            currentUser?.organizationName ||
            currentUser?.name ||
            firebaseUser?.displayName ||
            'Parceiro MapaJuda',
          financialGoal: Number(financialGoal) || 500000,
          foodGoalUnits: Number(foodGoalUnits) || 100,
          foodUnitLabel,
          province,
          municipality,
          expectedBeneficiaries: Number(beneficiaries) || 200,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          collectionPoint: collectionPoint.trim() || undefined,
        };
        const createdCampaign = useFirestoreDirect && firebaseUser
          ? await createCampaignInFirestore(campaignPayload, firebaseUser.uid)
          : (await mapaJudaApi.createCampaign(campaignPayload, authToken || '')).campaign;

        onCampaignCreated(createdCampaign);
        setCampTitle('');
        setCampDesc('');
        setCollectionPoint('');
        onClose();
      } else {
        const itemsCollecting = itemsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const createdGroup = useFirestoreDirect && firebaseUser
          ? await createHelpGroupInFirestore(
              {
                category,
                name: groupName,
                description: groupDesc,
                organizerName:
                  currentUser?.organizationName ||
                  currentUser?.name ||
                  firebaseUser.displayName ||
                  'Organizador',
                organizerRole: currentUser?.role || 'cidadao',
                province,
                municipality,
                meetingPoint,
                itemsCollecting,
              },
              firebaseUser.uid
            )
          : (
              await mapaJudaApi.createHelpGroup(
                {
                  category,
                  name: groupName,
                  description: groupDesc,
                  province,
                  municipality,
                  meetingPoint,
                  itemsCollecting,
                  whatsappLink: whatsappLink.trim() || undefined,
                },
                authToken || ''
              )
            ).group;

        onGroupCreated(createdGroup);
        setGroupName('');
        setGroupDesc('');
        setMeetingPoint('');
        onClose();
      }
    } catch (err) {
      setError((err as Error).message || 'Não foi possível publicar.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-xl my-6 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-950">Criar Iniciativa Solidária</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Lance uma campanha de doação ou um grupo local de recolha de donativos.
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-4">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setTab('campaign')}
                  className={`py-2 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    tab === 'campaign'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Heart className="w-3.5 h-3.5" />
                  <span>Campanha de Doação</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('group')}
                  className={`py-2 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    tab === 'group'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Grupo de Recolha</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[72vh] overflow-y-auto">
              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Área Social</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SocialCategory)}
                    className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {SOCIAL_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Província</label>
                  <select
                    value={province}
                    onChange={(e) => handleProvinceChange(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {REGIONS_ANGOLA.map((r) => (
                      <option key={r.id} value={r.name}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Município</label>
                  <select
                    value={municipality}
                    onChange={(e) => setMunicipality(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {municipalities.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {tab === 'campaign' ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Título da Campanha
                    </label>
                    <input
                      type="text"
                      required
                      value={campTitle}
                      onChange={(e) => setCampTitle(e.target.value)}
                      placeholder="Ex: Cestas Básicas para Famílias do Zango 4"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Explicação simples de como os donativos serão usados
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={campDesc}
                      onChange={(e) => setCampDesc(e.target.value)}
                      placeholder="Explique quem vai receber a ajuda e como será feita a entrega..."
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Meta em Kwanzas (AOA)
                      </label>
                      <input
                        type="number"
                        min={50000}
                        step={10000}
                        value={financialGoal}
                        onChange={(e) => setFinancialGoal(e.target.value)}
                        className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Meta de unidades/kits
                      </label>
                      <input
                        type="number"
                        min={10}
                        value={foodGoalUnits}
                        onChange={(e) => setFoodGoalUnits(e.target.value)}
                        className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Pessoas beneficiadas
                      </label>
                      <input
                        type="number"
                        min={5}
                        value={beneficiaries}
                        onChange={(e) => setBeneficiaries(e.target.value)}
                        className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tipo de item (ex: cestas básicas, mochilas, bidões de água)
                    </label>
                    <input
                      type="text"
                      value={foodUnitLabel}
                      onChange={(e) => setFoodUnitLabel(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Data de início
                      </label>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Data de fim (opcional)
                      </label>
                      <input
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Ponto físico de recolha / entrega (destaque Azul no mapa)
                    </label>
                    <input
                      type="text"
                      value={collectionPoint}
                      onChange={(e) => setCollectionPoint(e.target.value)}
                      placeholder="Ex: Sede da Associação, Rua 12, Viana (09h–16h)"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nome do Grupo de Ajuda ou Recolha
                    </label>
                    <input
                      type="text"
                      required
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      placeholder="Ex: Grupo de Recolha de Agasalhos e Alimentos — Viana"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Objetivo do grupo
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={groupDesc}
                      onChange={(e) => setGroupDesc(e.target.value)}
                      placeholder="Descreva o que o grupo recolhe, dias de encontro e como novos membros podem participar..."
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Local e horário de recolha / encontro
                    </label>
                    <input
                      type="text"
                      required
                      value={meetingPoint}
                      onChange={(e) => setMeetingPoint(e.target.value)}
                      placeholder="Ex: Largo da Escola 1020, Sábados das 09h às 13h"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Itens que estão a recolher (separados por vírgula)
                    </label>
                    <input
                      type="text"
                      value={itemsText}
                      onChange={(e) => setItemsText(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Link do Grupo WhatsApp (opcional)
                    </label>
                    <input
                      type="url"
                      value={whatsappLink}
                      onChange={(e) => setWhatsappLink(e.target.value)}
                      placeholder="https://chat.whatsapp.com/..."
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                    />
                  </div>
                </>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                >
                  {isSubmitting
                    ? 'A publicar...'
                    : tab === 'campaign'
                    ? 'Publicar Campanha'
                    : 'Criar Grupo de Ajuda'}
                </button>
              </div>
            </form>
      </div>
    </div>
  );
};
