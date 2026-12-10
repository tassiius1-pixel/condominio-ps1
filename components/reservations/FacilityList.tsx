import React from 'react';
import { Reservation, Role, WaitlistEntry } from '../../types';
import { ChevronLeftIcon, TrashIcon } from '../Icons';

interface FacilityProps {
    area: 'churrasco1' | 'churrasco2' | 'salao_festas';
    label: string;
    icon: React.FC<{ className?: string }>;
    colorClass: string;
    btnColorClass: string;
    isReserved: boolean;
    isDisabled: boolean;
    onReserve: (area: any) => void;
    waitlistCount: number;
    myWaitlistPosition: number | null;
    canJoinWaitlist: boolean;
    onJoinWaitlist: (area: any) => void;
    onLeaveWaitlist: () => void;
    waitlistBlockedReason?: string | null;
}

const FacilityCard: React.FC<FacilityProps> = ({
    area,
    label,
    icon: Icon,
    colorClass,
    btnColorClass,
    isReserved,
    isDisabled,
    onReserve,
    waitlistCount,
    myWaitlistPosition,
    canJoinWaitlist,
    onJoinWaitlist,
    onLeaveWaitlist,
    waitlistBlockedReason
}) => (
    <div className={`relative overflow-hidden rounded-xl border transition-all duration-300 ${isReserved ? 'bg-gray-50 border-gray-200' : 'bg-white border-gray-200 hover:shadow-md hover:border-gray-300'}`}>
        <div className={`p-4 flex items-center justify-between ${isReserved ? 'opacity-60' : ''}`}>
            <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${colorClass}`}>
                    <Icon className="w-5 h-5" />
                </div>
                <div>
                    <h4 className="text-sm font-bold text-gray-900">{label}</h4>
                    <p className="text-xs text-gray-500">
                        {isReserved ? 'Indisponível' : 'Disponível'}
                    </p>
                </div>
            </div>

            {!isReserved && !isDisabled && (
                <button
                    onClick={() => onReserve(area)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wide transition-colors ${btnColorClass}`}
                >
                    Reservar
                </button>
            )}

            {isReserved && (
                <span className="px-2 py-1 bg-gray-200 text-gray-500 text-[10px] font-bold uppercase rounded">
                    Ocupado
                </span>
            )}
        </div>

        {/* Lista de espera */}
        {isReserved && (myWaitlistPosition !== null || canJoinWaitlist || waitlistCount > 0 || !!waitlistBlockedReason) && (
            <div className="px-4 pb-4">
                <div className={`flex items-center gap-3 rounded-xl border p-3 ${myWaitlistPosition !== null
                    ? 'bg-emerald-50 border-emerald-100'
                    : 'bg-white border-gray-200'}`}>
                    {/* Ícone / posição */}
                    <div className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-sm font-black ${myWaitlistPosition !== null
                        ? 'bg-emerald-500 text-white'
                        : 'bg-indigo-50 text-indigo-600'}`}>
                        {myWaitlistPosition !== null ? `${myWaitlistPosition}º` : '⏳'}
                    </div>

                    {/* Texto */}
                    <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-gray-800 leading-tight whitespace-nowrap">
                            {myWaitlistPosition !== null ? 'Você está na fila' : 'Lista de espera'}
                        </p>
                        <p className="text-[11px] text-gray-500 leading-tight mt-0.5">
                            {myWaitlistPosition !== null
                                ? 'Se liberar, a vaga é sua. Você será avisado.'
                                : !canJoinWaitlist && waitlistBlockedReason
                                    ? waitlistBlockedReason
                                    : waitlistCount > 0
                                        ? `${waitlistCount} na fila`
                                        : 'Ninguém na fila ainda'}
                        </p>
                    </div>

                    {/* Ação */}
                    {myWaitlistPosition !== null ? (
                        <button
                            onClick={onLeaveWaitlist}
                            className="shrink-0 px-3 py-2 rounded-lg text-xs font-bold text-emerald-700 bg-white border border-emerald-200 hover:text-red-600 hover:border-red-200 transition-colors"
                        >
                            Sair
                        </button>
                    ) : canJoinWaitlist && (
                        <button
                            onClick={() => onJoinWaitlist(area)}
                            className="shrink-0 px-3.5 py-2 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm transition-colors"
                        >
                            Entrar na fila
                        </button>
                    )}
                </div>
            </div>
        )}
        {/* Progress Bar Style Indicator */}
        <div className={`h-1 w-full ${isReserved ? 'bg-gray-300' : (area === 'salao_festas' ? 'bg-purple-500' : 'bg-orange-500')}`}></div>
    </div>
);

interface FacilityListProps {
    selectedDate: Date | null;
    dateReservations: Reservation[]; // Should be pre-filtered for the selected date
    currentUser: any;
    onReserve: (area: 'churrasco1' | 'churrasco2' | 'salao_festas') => void;
    onCancel: (reservation: Reservation) => void;
    isDateDisabled: (date: Date, type: 'churrasco' | 'salao') => boolean;
    dateWaitlist: WaitlistEntry[]; // Lista de espera já filtrada para a data selecionada
    onJoinWaitlist: (area: 'churrasco1' | 'churrasco2' | 'salao_festas') => void;
    onLeaveWaitlist: (entryId: string) => void;
    onConfirm: (reservation: Reservation) => void;
}

const FacilityList: React.FC<FacilityListProps> = ({
    selectedDate,
    dateReservations,
    currentUser,
    onReserve,
    onCancel,
    isDateDisabled,
    dateWaitlist,
    onJoinWaitlist,
    onLeaveWaitlist,
    onConfirm
}) => {
    // Helper to check if current user has booked specific types for this date
    // Note: This logic was inside FacilityCard calls in Reservations.tsx
    const isAdminOrSindico = currentUser?.role === Role.ADMIN || currentUser?.role === Role.SINDICO || currentUser?.role === Role.SUBSINDICO;
    const userHasSalao = !isAdminOrSindico && dateReservations.some(r => r.houseNumber === currentUser?.houseNumber && r.area === 'salao_festas');
    const userHasChurrasco = !isAdminOrSindico && dateReservations.some(r => r.houseNumber === currentUser?.houseNumber && r.area.includes('churrasco'));

    // Dados da lista de espera de cada área
    const waitlistProps = (area: 'churrasco1' | 'churrasco2' | 'salao_festas') => {
        const queue = dateWaitlist.filter(w => w.area === area);
        const myIndex = queue.findIndex(w => w.userId === currentUser?.id);
        const reservation = dateReservations.find(r => r.area === area);
        // A reserva é "minha" se for da minha casa. Reservas que o síndico/admin
        // fez em nome de outra casa NÃO contam como dele.
        const myHouse = currentUser?.houseNumber;
        const isMine = !!reservation && (
            (myHouse !== undefined && myHouse !== null && Number(reservation.houseNumber) === Number(myHouse)) ||
            (!isAdminOrSindico && reservation.userId === currentUser?.id)
        );
        const pastOrBlocked = !selectedDate || isDateDisabled(selectedDate, area === 'salao_festas' ? 'salao' : 'churrasco');
        const conflict = area === 'salao_festas' ? userHasChurrasco : userHasSalao;
        return {
            waitlistCount: queue.length,
            myWaitlistPosition: myIndex >= 0 ? myIndex + 1 : null,
            canJoinWaitlist: !!currentUser && !isMine && !pastOrBlocked && !conflict,
            waitlistBlockedReason: !currentUser || isMine || pastOrBlocked ? null
                : conflict ? (area === 'salao_festas'
                    ? 'Sua casa já tem churrasqueira neste dia'
                    : 'Sua casa já tem o Salão neste dia')
                    : null,
            onJoinWaitlist,
            onLeaveWaitlist: () => myIndex >= 0 && onLeaveWaitlist(queue[myIndex].id),
        };
    };

    return (
        <div className="space-y-6">
            {/* Selected Date Info */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden sticky top-6">
                <div className="p-6 border-b border-gray-100 bg-gray-50/30">
                    <h3 className="text-lg font-bold text-gray-900">
                        {selectedDate ? (
                            selectedDate.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
                        ) : (
                            <span className="text-gray-400">Selecione uma data</span>
                        )}
                    </h3>
                    {selectedDate && (
                        <p className="text-xs text-gray-500 mt-1 font-medium uppercase tracking-wide">
                            Status e Disponibilidade
                        </p>
                    )}
                </div>

                <div className="p-6 space-y-4">
                    {!selectedDate ? (
                        <div className="text-center py-10">
                            <div className="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center mx-auto mb-4">
                                <ChevronLeftIcon className="w-6 h-6 text-blue-300 rotate-90 md:rotate-0" />
                            </div>
                            <p className="text-sm text-gray-500">
                                Clique em um dia no calendário para ver os detalhes.
                            </p>
                        </div>
                    ) : (
                        <>
                            {/* Facilities List */}
                            <div className="space-y-3">
                                <FacilityCard
                                    area="salao_festas"
                                    label="Salão de Festas"
                                    icon={(props: any) => <div {...props}>🎉</div>}
                                    colorClass="bg-purple-100 text-purple-600"
                                    btnColorClass="bg-purple-600 text-white hover:bg-purple-700"
                                    isReserved={dateReservations.some(r => r.area === 'salao_festas')}
                                    {...waitlistProps('salao_festas')}
                                    isDisabled={isDateDisabled(selectedDate, 'salao') || userHasChurrasco}
                                    onReserve={onReserve}
                                />

                                <FacilityCard
                                    area="churrasco1"
                                    label="Churrasqueira 1"
                                    icon={(props: any) => <div {...props}>🍖</div>}
                                    colorClass="bg-orange-100 text-orange-600"
                                    btnColorClass="bg-orange-600 text-white hover:bg-orange-700"
                                    isReserved={dateReservations.some(r => r.area === 'churrasco1')}
                                    {...waitlistProps('churrasco1')}
                                    isDisabled={isDateDisabled(selectedDate, 'churrasco') || userHasSalao}
                                    onReserve={onReserve}
                                />

                                <FacilityCard
                                    area="churrasco2"
                                    label="Churrasqueira 2"
                                    icon={(props: any) => <div {...props}>🔥</div>}
                                    colorClass="bg-amber-100 text-amber-600"
                                    btnColorClass="bg-amber-500 text-white hover:bg-amber-600"
                                    isReserved={dateReservations.some(r => r.area === 'churrasco2')}
                                    {...waitlistProps('churrasco2')}
                                    isDisabled={isDateDisabled(selectedDate, 'churrasco') || userHasSalao}
                                    onReserve={onReserve}
                                />
                            </div>

                            {/* Current Reservations List */}
                            {dateReservations.length > 0 && (
                                <div className="pt-6 border-t border-gray-100">
                                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Reservas Confirmadas</h4>
                                    <div className="space-y-2">
                                        {dateReservations.map(res => (
                                            <div key={res.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl border border-gray-100">
                                                <div className="flex items-center gap-3">
                                                    <div className={`w-2 h-8 rounded-full ${res.area === 'salao_festas' ? 'bg-purple-500' :
                                                        res.area === 'churrasco1' ? 'bg-orange-500' : 'bg-amber-400'
                                                        }`}></div>
                                                    <div>
                                                        <p className="text-xs font-bold text-gray-700">
                                                            Casa {res.houseNumber}
                                                        </p>
                                                        <p className="text-[10px] text-gray-500">
                                                            {res.userName.split(' ')[0]} • {res.area === 'salao_festas' ? 'Salão' : res.area === 'churrasco1' ? 'Churrasq. 1' : 'Churrasq. 2'}
                                                        </p>
                                                        {res.confirmedAt ? (
                                                            <p className="text-[10px] font-bold text-green-600 mt-0.5">✓ Confirmada</p>
                                                        ) : res.confirmationRequestedAt ? (
                                                            <p className="text-[10px] font-bold text-amber-600 mt-0.5">⏳ Aguardando confirmação</p>
                                                        ) : (
                                                            <p className="text-[10px] text-gray-400 mt-0.5">Confirmação 7 dias antes</p>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-1">
                                                {!res.confirmedAt && res.confirmationRequestedAt && currentUser?.id === res.userId && (
                                                    <button
                                                        onClick={() => onConfirm(res)}
                                                        className="px-2.5 py-1.5 bg-green-600 text-white rounded-lg text-[10px] font-bold uppercase tracking-wide hover:bg-green-700 active:scale-95 transition-all"
                                                    >
                                                        Confirmar
                                                    </button>
                                                )}

                                                {(currentUser?.id === res.userId || [Role.ADMIN, Role.SINDICO, Role.SUBSINDICO].includes(currentUser?.role || Role.PROPRIETARIO)) && (
                                                    <button
                                                        onClick={() => onCancel(res)}
                                                        className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all active:scale-95 duration-200"
                                                        title="Cancelar Reserva"
                                                    >
                                                        <TrashIcon className="w-4 h-4" />
                                                    </button>
                                                )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* Rules Card */}
            <div className="bg-blue-50 rounded-2xl p-6 border border-blue-100">
                <h4 className="text-sm font-bold text-blue-900 mb-3 flex items-center gap-2">
                    <span className="text-lg">ℹ️</span> Regras Importantes
                </h4>
                <ul className="text-xs text-blue-800 space-y-2 leading-relaxed">
                    <li className="flex gap-2">
                        <span className="font-bold">•</span>
                        <span><strong>Exclusividade:</strong> Não é permitido reservar Salão e Churrasqueira no mesmo dia.</span>
                    </li>
                    <li className="flex gap-2">
                        <span className="font-bold">•</span>
                        <span><strong>Confirmação:</strong> 7 dias antes da data você recebe um aviso para confirmar no app. Se não confirmar e houver lista de espera, a administração entra em contato.</span>
                    </li>
                    <li className="flex gap-2">
                        <span className="font-bold">•</span>
                        <span><strong>Lista de espera:</strong> se a área estiver ocupada, entre na fila. Se a reserva for cancelada, ela passa automaticamente para o 1º da fila, que é avisado no celular.</span>
                    </li>
                    {(currentUser?.role === Role.ADMIN || currentUser?.role === Role.SINDICO || currentUser?.role === Role.SUBSINDICO) && (
                        <li className="flex gap-2 text-red-600 font-bold mt-2 pt-2 border-t border-blue-200">
                            <span>•</span>
                            <span>ADMIN/SÍNDICO/SUBSÍNDICO: Acesso irrestrito a datas e casas.</span>
                        </li>
                    )}
                </ul>
            </div>
        </div>
    );
};

export default FacilityList;
