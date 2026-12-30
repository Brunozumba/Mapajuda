import React, { useState } from 'react';
import {
  X,
  Building2,
  HeartHandshake,
  Landmark,
  User,
  Lock,
  Mail,
  CheckCircle2,
  MapPin,
  Users,
  Church,
  Briefcase,
} from 'lucide-react';
import type { AccountRole, AccountUser, EntityCategoryType, SocialCategory } from '../types';
import { mapaJudaApi } from '../services/api';
import { authClient, setBetterAuthToken } from '../lib/authClient';
import { REGIONS_ANGOLA, getMunicipalitiesForProvince } from '../services/territory';
import { SOCIAL_CATEGORIES } from '../services/categories';

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: 'login' | 'register';
  googleAuthEnabled?: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, user: AccountUser) => void;
  onOpenLegalDoc?: (doc: 'privacy' | 'terms') => void;
}

type PublicRole = Exclude<AccountRole, 'admin'>;

const ENTITY_TYPE_OPTIONS: {
  id: EntityCategoryType;
  role: PublicRole;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'ong',
    role: 'ong',
    label: 'ONG',
    desc: 'Organização não governamental humanitária',
    icon: HeartHandshake,
  },
  {
    id: 'associacao',
    role: 'ong',
    label: 'Associação / Comissão',
    desc: 'Associação juvenil ou comissão de moradores',
    icon: Users,
  },
  {
    id: 'cooperativa',
    role: 'ong',
    label: 'Cooperativa',
    desc: 'Cooperativa comunitária ou agrícola',
    icon: Briefcase,
  },
  {
    id: 'empresa',
    role: 'empresa',
    label: 'Empresa (RSE)',
    desc: 'Responsabilidade social, patrocínio e doações',
    icon: Building2,
  },
  {
    id: 'igreja_comunidade',
    role: 'ong',
    label: 'Igreja / Grupo Comunitário',
    desc: 'Paróquia, igreja ou iniciativa solidária local',
    icon: Church,
  },
  {
    id: 'governo',
    role: 'governo',
    label: 'Governo / Administração Local',
    desc: 'Administração municipal, ação social ou proteção civil',
    icon: Landmark,
  },
  {
    id: 'outro',
    role: 'ong',
    label: 'Outra Iniciativa',
    desc: 'Projeto social, fundação ou coletivo cívico',
    icon: HeartHandshake,
  },
  {
    id: 'cidadao',
    role: 'cidadao',
    label: 'Voluntário Individual',
    desc: 'Opcional — cidadãos comuns não precisam de conta',
    icon: User,
  },
];

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialMode = 'register',
  googleAuthEnabled = false,
  onClose,
  onAuthenticated,
  onOpenLegalDoc,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [entityType, setEntityType] = useState<EntityCategoryType>('ong');
  const [name, setName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [registrationCode, setRegistrationCode] = useState('');
  const [focusAreas, setFocusAreas] = useState<SocialCategory[]>(['alimentacao']);
  const [hasPhysicalPoint, setHasPhysicalPoint] = useState(false);
  const [physicalAddress, setPhysicalAddress] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+244 ');
  const [province, setProvince] = useState('Luanda');
  const [municipality, setMunicipality] = useState('Cazenga');
  const [password, setPassword] = useState('');
  const [acceptedLegalTerms, setAcceptedLegalTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const selectedEntityOption =
    ENTITY_TYPE_OPTIONS.find((opt) => opt.id === entityType) || ENTITY_TYPE_OPTIONS[0];
  const role: PublicRole = selectedEntityOption.role;
  const isInstitution = entityType !== 'cidadao';
  const municipalities = getMunicipalitiesForProvince(province);

  const handleProvinceChange = (nextProvince: string) => {
    setProvince(nextProvince);
    const list = getMunicipalitiesForProvince(nextProvince);
    setMunicipality(list[0] || nextProvince);
  };

  const toggleFocusArea = (cat: SocialCategory) => {
    setFocusAreas((prev) =>
      prev.includes(cat) ? prev.filter((item) => item !== cat) : [...prev, cat]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'register' && !acceptedLegalTerms) {
      setError('É obrigatório concordar com os Termos de Uso e a Política de Privacidade.');
      return;
    }

    setIsSubmitting(true);

    try {
      if (mode === 'login') {
        const res = await mapaJudaApi.loginAccount(email, password);
        setBetterAuthToken(res.token);
        onAuthenticated(res.token, res.user);
        onClose();
      } else {
        const res = await mapaJudaApi.registerAccount({
          name,
          organizationName: isInstitution ? organizationName : undefined,
          entityType,
          focusAreas: focusAreas.length > 0 ? focusAreas : ['alimentacao'],
          hasPhysicalPoint: isInstitution ? hasPhysicalPoint : false,
          physicalAddress: isInstitution && hasPhysicalPoint ? physicalAddress.trim() : undefined,
          registrationCode: isInstitution ? registrationCode : undefined,
          email,
          phone,
          password,
          role,
          province,
          municipality,
        });
        setBetterAuthToken(res.token);
        onAuthenticated(res.token, res.user);
        onClose();
      }
    } catch (err) {
      setError((err as Error).message || 'Não foi possível concluir o acesso.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl my-6 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-950">
              {mode === 'login'
                ? 'Entrar no Painel Institucional'
                : 'Registo de Organizações & Parceiros'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cidadãos comuns usam o MapaJuda 100% anónimos sem conta. Este registo é para ONGs, Igrejas, Empresas, Cooperativas e Governo.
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

        {/* Mode Switcher */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 rounded-lg transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Cadastrar Organização / Iniciativa
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 rounded-lg transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Já tenho conta (Entrar)
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[76vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
              {error}
            </div>
          )}

          {mode === 'register' && (
            <>
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  1. Tipo de Entidade / Iniciativa
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ENTITY_TYPE_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = entityType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setEntityType(opt.id)}
                        className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer flex items-start gap-2.5 ${
                          active
                            ? 'border-blue-700 bg-blue-50/70 ring-1 ring-blue-700'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            active ? 'text-blue-700' : 'text-slate-500'
                          }`}
                        />
                        <div>
                          <div className="text-xs font-bold text-slate-900">{opt.label}</div>
                          <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                            {opt.desc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {isInstitution && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nome da Entidade / Iniciativa *
                    </label>
                    <input
                      type="text"
                      required
                      value={organizationName}
                      onChange={(e) => setOrganizationName(e.target.value)}
                      placeholder="Ex: Associação Solidária de Viana"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      NIF ou Registo Institucional (opcional)
                    </label>
                    <input
                      type="text"
                      value={registrationCode}
                      onChange={(e) => setRegistrationCode(e.target.value)}
                      placeholder="Acelera a verificação pela equipa"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nome do representante responsável *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Maria Domingos"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Telefone / WhatsApp institucional *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+244 923 000 000"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Província de atuação *
                  </label>
                  <select
                    value={province}
                    onChange={(e) => handleProvinceChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {REGIONS_ANGOLA.map((r) => (
                      <option key={r.id} value={r.name}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Município de atuação *
                  </label>
                  <select
                    value={municipality}
                    onChange={(e) => setMunicipality(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {municipalities.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Áreas de foco (pode escolher várias)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {SOCIAL_CATEGORIES.map((cat) => {
                    const active = focusAreas.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => toggleFocusArea(cat.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {cat.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {isInstitution && (
                <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-3 space-y-2.5">
                  <label className="flex items-start gap-2.5 text-xs font-semibold text-blue-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasPhysicalPoint}
                      onChange={(e) => setHasPhysicalPoint(e.target.checked)}
                      className="mt-0.5 rounded border-blue-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                      <span>
                        Temos ponto físico de atendimento/recolha (ganha marcador Azul fixo no mapa após verificação)
                      </span>
                    </span>
                  </label>
                  {hasPhysicalPoint && (
                    <input
                      type="text"
                      value={physicalAddress}
                      onChange={(e) => setPhysicalAddress(e.target.value)}
                      placeholder="Morada do ponto de recolha / atendimento (ex: Rua do Mercado, Viana)"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-blue-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  )}
                </div>
              )}
            </>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                E-mail institucional *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="contacto@entidade.ao"
                  className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Senha {mode === 'register' && '(mín. 6 caracteres)'} *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          {mode === 'register' && (
            <div className="space-y-2.5 pt-1">
              {isInstitution && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  Novas contas institucionais entram como <strong>Pendente de Aprovação</strong> até validação da equipa de moderação, quando recebem o selo <strong>Entidade Verificada ✓</strong>.
                </p>
              )}

              <label className="flex items-start gap-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedLegalTerms}
                  onChange={(e) => setAcceptedLegalTerms(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span className="leading-relaxed">
                  Li e concordo com os{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegalDoc?.('terms')}
                    className="font-semibold text-blue-700 underline hover:text-blue-900 cursor-pointer"
                  >
                    Termos de Uso
                  </button>{' '}
                  e a{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegalDoc?.('privacy')}
                    className="font-semibold text-blue-700 underline hover:text-blue-900 cursor-pointer"
                  >
                    Política de Privacidade (Lei n.º 22/11)
                  </button>
                  .
                </span>
              </label>
            </div>
          )}

          {googleAuthEnabled && (
            <div className="pt-1">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  setError(null);
                  setIsSubmitting(true);
                  try {
                    await authClient.signIn.social({
                      provider: 'google',
                      callbackURL: window.location.origin,
                    });
                  } catch (err) {
                    setError(
                      err instanceof Error
                        ? err.message
                        : 'Não foi possível iniciar sessão com Google.'
                    );
                    setIsSubmitting(false);
                  }
                }}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                <span>Continuar com Google</span>
              </button>
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
              <CheckCircle2 className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              Better Auth · Sessão encriptada · Lei n.º 22/11 (Angola)
            </span>
            <button
              type="submit"
              disabled={isSubmitting || (mode === 'register' && !acceptedLegalTerms)}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting
                ? 'A processar...'
                : mode === 'login'
                ? 'Entrar no Painel'
                : 'Submeter Registo Institucional'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
