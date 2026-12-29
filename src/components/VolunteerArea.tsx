import React, { useState } from 'react';
import { CheckCircle2, Calendar, MapPin, Car, Users } from 'lucide-react';
import type { Volunteer, VolunteerTask } from '../types';
import { REGIONS_ANGOLA, getMunicipalitiesForProvince } from '../services/territory';
import { getCategoryMeta } from '../services/categories';

interface VolunteerAreaProps {
  volunteers: Volunteer[];
  volunteerTasks: VolunteerTask[];
  sectionTitle?: string;
  sectionSubtitle?: string;
  onRegisterVolunteer: (vol: Partial<Volunteer>) => Promise<void> | void;
  onApplyTask: (taskId: string) => Promise<void> | void;
}

const INTEREST_OPTIONS = [
  'Entrega de cestas básicas',
  'Apoio em água potável',
  'Saúde comunitária e triagem',
  'Explicações e apoio escolar',
  'Apoio a idosos e mobilidade',
  'Apoio comunitário em água e luz',
  'Transporte com viatura própria',
];

export const VolunteerArea: React.FC<VolunteerAreaProps> = ({
  volunteers = [],
  volunteerTasks = [],
  sectionTitle,
  sectionSubtitle,
  onRegisterVolunteer,
  onApplyTask,
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [province, setProvince] = useState('Luanda');
  const [municipality, setMunicipality] = useState('Cazenga');
  const [hasVehicle, setHasVehicle] = useState(false);
  const [selectedInterests, setSelectedInterests] = useState<string[]>([
    'Entrega de cestas básicas',
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [appliedTasks, setAppliedTasks] = useState<Record<string, boolean>>({});

  const municipalities = getMunicipalitiesForProvince(province);

  const handleProvinceChange = (nextProvince: string) => {
    setProvince(nextProvince);
    const list = getMunicipalitiesForProvince(nextProvince);
    setMunicipality(list[0] || nextProvince);
  };

  const toggleInterest = (opt: string) => {
    setSelectedInterests((prev) =>
      prev.includes(opt) ? prev.filter((item) => item !== opt) : [...prev, opt]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    setSubmitting(true);
    try {
      const region = REGIONS_ANGOLA.find((r) => r.name === province) || REGIONS_ANGOLA[0];
      await onRegisterVolunteer({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        province,
        municipality,
        lat: region.centerLat,
        lng: region.centerLng,
        radiusKm: 15,
        interests: selectedInterests.length > 0 ? selectedInterests : ['Apoio comunitário'],
        hasVehicle,
      });
      setSubmitted(true);
      setName('');
      setPhone('');
      setEmail('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApply = async (taskId: string) => {
    await onApplyTask(taskId);
    setAppliedTasks((prev) => ({ ...prev, [taskId]: true }));
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="pb-6 border-b border-slate-200 space-y-1.5 max-w-2xl">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-950">
          {sectionTitle?.trim() || 'Voluntariado em Angola'}
        </h1>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
          {sectionSubtitle?.trim() ||
            'Participe em ações presenciais no seu município ou inscreva-se para ser avisado quando uma família perto de si precisar de apoio.'}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Open Missions */}
        <section className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-950">
              Missões Comunitárias Abertas ({volunteerTasks.length})
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {volunteers.length + 312} voluntários ativos na rede
            </span>
          </div>

          <div className="space-y-3">
            {volunteerTasks.map((task) => {
              const meta = getCategoryMeta(task.category);
              const isApplied = appliedTasks[task.id];
              const isFull = task.volunteersAssigned >= task.volunteersNeeded;

              return (
                <article
                  key={task.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 mb-1">
                      <span className={`font-semibold ${meta.textColor}`}>{meta.shortLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{task.organizationName}</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-950">{task.title}</h3>
                  </div>

                  <p className="text-sm text-slate-600 leading-relaxed">{task.description}</p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      {task.municipality}, {task.province}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      {task.date} ({task.estimatedHours}h)
                    </span>
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      {task.volunteersAssigned} / {task.volunteersNeeded} vagas preenchidas
                    </span>
                  </div>

                  <div className="pt-2">
                    <button
                      type="button"
                      disabled={isApplied || isFull}
                      onClick={() => handleApply(task.id)}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        isApplied
                          ? 'bg-blue-50 text-blue-800 border border-blue-200'
                          : isFull
                            ? 'bg-slate-100 text-slate-500 cursor-not-allowed'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {isApplied
                        ? 'Inscrição confirmada nesta missão'
                        : isFull
                          ? 'Vagas completas'
                          : 'Quero participar'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Right: Simple Registration Form */}
        <aside className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-950">Inscrever-se como Voluntário</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Leva menos de 1 minuto. Escolha como prefere ajudar no seu bairro.
            </p>
          </div>

          {submitted ? (
            <div className="py-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-950">Obrigado por se juntar ao MapaJuda!</h3>
              <p className="text-sm text-slate-600">
                O seu registo foi guardado. As equipas locais do seu município poderão contactá-lo para ações próximas.
              </p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-800 hover:bg-slate-200 cursor-pointer"
              >
                Registar outro voluntário
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome completo *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Ana Paula Mateus"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    WhatsApp / Telefone *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="923 000 000"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email (opcional)
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nome@exemplo.ao"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Província
                  </label>
                  <select
                    value={province}
                    onChange={(e) => handleProvinceChange(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                    Município
                  </label>
                  <select
                    value={municipality}
                    onChange={(e) => setMunicipality(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Como prefere ajudar?
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {INTEREST_OPTIONS.map((opt) => {
                    const active = selectedInterests.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => toggleInterest(opt)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-700 text-white font-semibold'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={hasVehicle}
                  onChange={(e) => setHasVehicle(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <Car className="w-4 h-4 text-slate-500" />
                <span>Tenho viatura ou motorizada para ajudar em entregas</span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'A guardar...' : 'Confirmar Inscrição'}
              </button>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
};
