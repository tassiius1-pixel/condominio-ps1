import React, { useState } from 'react';
import { useData } from '../hooks/useData';
import { useAuth } from '../hooks/useAuth';
import { Reservation, Role } from '../types';
import { ChevronLeftIcon, ChevronRightIcon } from './Icons';

import ConfirmModal from './ConfirmModal';
import AdminReservationModal from './reservations/AdminReservationModal';
import CalendarGrid from './reservations/CalendarGrid';
import FacilityList from './reservations/FacilityList';
import Skeleton from './Skeleton';
import { requestPushPermission } from '../services/pushNotifications';
import { iosNeedsInstall } from '../utils/pushSupport';

interface ReservationsProps {
    setView?: (view: any) => void;
}

const Reservations: React.FC<ReservationsProps> = ({ setView }) => {
    const { reservations, addReservation, cancelReservation, addToast, loading, waitlist, joinWaitlist, leaveWaitlist, confirmReservation } = useData();
    const { currentUser } = useAuth();
    const [currentDate, setCurrentDate] = useState(new Date());
    const [selectedDate, setSelectedDate] = useState<Date | null>(null);
    const [reservationToCancel, setReservationToCancel] = useState<Reservation | null>(null);
    const detailsRef = React.useRef<HTMLDivElement>(null);

    // Admin Modal State
    const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
    const [pendingArea, setPendingArea] = useState<'churrasco1' | 'churrasco2' | 'salao_festas' | null>(null);
    const [direction, setDirection] = useState<'forward' | 'backward' | null>(null);

    React.useEffect(() => {
        if (selectedDate && detailsRef.current) {
            setTimeout(() => {
                detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }, 100);
        }
    }, [selectedDate]);

    const handlePrevMonth = () => {
        setDirection('backward');
        setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
    };

    const handleNextMonth = () => {
        setDirection('forward');
        setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
    };

    const isDateDisabled = (date: Date, type: 'churrasco' | 'salao') => {
        // Admin, Sindico and Subsindico bypass all date restrictions
        if (currentUser?.role === Role.ADMIN || currentUser?.role === Role.SINDICO || currentUser?.role === Role.SUBSINDICO) return false;

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const checkDate = new Date(date);
        checkDate.setHours(0, 0, 0, 0);

        // Apenas datas passadas ficam bloqueadas (sem limite de antecedência)
        return checkDate < today;
    };

    const getReservationsForDate = (date: Date) => {
        const dateString = date.toISOString().split('T')[0];
        return reservations.filter(r => r.date === dateString);
    };

    const getWaitlistForDate = (date: Date) => {
        const dateString = date.toISOString().split('T')[0];
        return waitlist.filter(w => w.date === dateString);
    };

    // Garante que este celular está registrado para receber o aviso
    const ensurePushEnabled = async () => {
        if (!currentUser) return;
        if (iosNeedsInstall()) {
            addToast('No iPhone, para receber o aviso no celular, adicione o app à Tela de Início (botão Compartilhar → "Adicionar à Tela de Início"). Enquanto isso, o aviso aparece no sino do app.', 'info');
            return;
        }
        try {
            const result = await requestPushPermission(currentUser.id);
            if (result.status !== 'granted') {
                addToast('As notificações estão desativadas neste aparelho. Você verá o aviso apenas no sino do app. Ative as notificações nas configurações do celular.', 'info');
            }
        } catch (err) {
            console.error('Erro ao ativar notificações:', err);
        }
    };

    const handleJoinWaitlist = async (area: 'churrasco1' | 'churrasco2' | 'salao_festas') => {
        if (!selectedDate || !currentUser) return;
        const ok = await joinWaitlist({
            area,
            date: selectedDate.toISOString().split('T')[0],
            userId: currentUser.id,
            userName: currentUser.name,
            houseNumber: currentUser.houseNumber,
        });
        if (ok) await ensurePushEnabled();
    };

    const myPendingConfirmations = reservations
        .filter(r => r.userId === currentUser?.id && !r.confirmedAt && r.confirmationRequestedAt)
        .sort((a, b) => a.date.localeCompare(b.date));

    const isAdminRole = !!currentUser && [Role.ADMIN, Role.SINDICO, Role.SUBSINDICO].includes(currentUser.role);
    const todayStr = new Date().toISOString().split('T')[0];
    const unconfirmedForAdmin = isAdminRole
        ? reservations
            .filter(r => !r.confirmedAt && r.confirmationRequestedAt && r.date >= todayStr &&
                waitlist.some(w => w.date === r.date && w.area === r.area))
            .sort((a, b) => a.date.localeCompare(b.date))
        : [];
    const hoursSince = (iso?: string | null) =>
        iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 3600000) : 0;

    const formatArea = (area: string) =>
        area === 'salao_festas' ? 'Salão de Festas' : area === 'churrasco1' ? 'Churrasqueira 1' : 'Churrasqueira 2';

    const processReservation = async (area: 'churrasco1' | 'churrasco2' | 'salao_festas', houseNumber: number, userName: string) => {
        if (!selectedDate || !currentUser) return;

        const dateString = selectedDate.toISOString().split('T')[0];
        const existingReservations = getReservationsForDate(selectedDate);

        // Regra de Exclusividade (Por Casa) - Desabilitada para perfis administrativos
        const isAdminOrSindicoOrSub = currentUser.role === Role.ADMIN || currentUser.role === Role.SINDICO || currentUser.role === Role.SUBSINDICO;
        const myHouseReservations = existingReservations.filter(r => r.houseNumber === houseNumber);

        if (!isAdminOrSindicoOrSub) {
            if (area === 'salao_festas') {
                if (myHouseReservations.some(r => r.area.includes('churrasco'))) {
                    addToast('Esta unidade já reservou uma churrasqueira para este dia.', 'error');
                    return;
                }
            } else {
                if (myHouseReservations.some(r => r.area === 'salao_festas')) {
                    addToast('Esta unidade já reservou o Salão de Festas para este dia.', 'error');
                    return;
                }
            }
        }

        // Verificar disponibilidade da área específica
        if (existingReservations.some(r => r.area === area)) {
            addToast('Esta área já está reservada para este dia.', 'error');
            return;
        }

        await addReservation({
            userId: currentUser.id,
            userName: userName,
            houseNumber: houseNumber,
            date: dateString,
            area,
        });

        // Close modal if it was open
        setIsAdminModalOpen(false);
        setPendingArea(null);
    };

    const handleReserve = async (area: 'churrasco1' | 'churrasco2' | 'salao_festas') => {
        if (!selectedDate || !currentUser) return;

        // Admin, Sindico and Subsindico logic
        if (currentUser.role === Role.ADMIN || currentUser.role === Role.SINDICO || currentUser.role === Role.SUBSINDICO) {
            setPendingArea(area);
            setIsAdminModalOpen(true);
            return;
        }

        // Resident logic
        await processReservation(area, currentUser.houseNumber, currentUser.name);
    };

    const handleAdminConfirm = (houseNumber: number, userName: string) => {
        if (pendingArea) {
            processReservation(pendingArea, houseNumber, userName);
        }
    };

    const handleCancelClick = (reservation: Reservation) => {
        if (!currentUser) return;

        const isOwner = reservation.userId === currentUser.id;
        const canCancelAny = [Role.ADMIN, Role.SINDICO, Role.SUBSINDICO].includes(currentUser.role);

        if (isOwner || canCancelAny) {
            setReservationToCancel(reservation);
        } else {
            addToast('Você não tem permissão para cancelar esta reserva.', 'error');
        }
    };

    const confirmCancel = async () => {
        if (reservationToCancel) {
            await cancelReservation(reservationToCancel.id);
            setReservationToCancel(null);
        }
    };

    if (loading) {
        return (
            <div className="space-y-8 animate-pulse pb-10">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-2">
                        <Skeleton className="h-8 w-48 rounded-lg" />
                        <Skeleton className="h-4 w-64 rounded-lg" />
                    </div>
                    <Skeleton className="h-12 w-48 rounded-xl" />
                </div>
                <div className="flex flex-col lg:flex-row gap-8">
                    <Skeleton className="flex-1 h-[500px] rounded-3xl" />
                    <div className="w-full lg:w-96 space-y-4">
                        <Skeleton className="h-48 w-full rounded-3xl" />
                        <Skeleton className="h-48 w-full rounded-3xl" />
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-8 animate-in fade-in duration-500 pb-10">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 border-b border-gray-200 pb-5">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                    {setView && (
                        <button
                            onClick={() => setView('home')}
                            className="p-2 -ml-2 text-gray-600 hover:bg-gray-100 rounded-xl transition-colors active:scale-95 touch-active shrink-0"
                            title="Voltar para o Início"
                        >
                            <ChevronLeftIcon className="w-6 h-6" />
                        </button>
                    )}
                    <div className="min-w-0">
                        <h1 className="text-2xl md:text-3xl font-black text-gray-900 tracking-tight">Reservas</h1>
                        <p className="text-gray-500 text-[10px] md:text-sm mt-1 font-semibold leading-tight">Gerencie e visualize a disponibilidade das áreas comuns.</p>
                    </div>
                </div>

                {/* Month Navigation */}
                <div className="flex items-center gap-2 self-start md:self-auto">
                    <button
                        onClick={() => {
                            setDirection(null);
                            setCurrentDate(new Date());
                            setSelectedDate(new Date());
                        }}
                        className="px-4 py-2 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold uppercase tracking-wider rounded-xl border border-gray-200 transition-all shadow-sm active:scale-95"
                    >
                        Hoje
                    </button>
                    <div className="flex items-center bg-white rounded-xl shadow-sm border border-gray-200 p-1">
                        <button onClick={handlePrevMonth} className="p-2 hover:bg-gray-50 rounded-lg text-gray-600 transition active:scale-90">
                            <ChevronLeftIcon className="w-5 h-5" />
                        </button>
                        <span className="px-4 text-sm font-bold text-gray-800 min-w-[140px] text-center capitalize">
                            {currentDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
                        </span>
                        <button onClick={handleNextMonth} className="p-2 hover:bg-gray-50 rounded-lg text-gray-600 transition active:scale-90">
                            <ChevronRightIcon className="w-5 h-5" />
                        </button>
                    </div>
                </div>
            </div>

            {/* Reservas aguardando confirmação */}
            {myPendingConfirmations.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
                    <div>
                        <h3 className="text-sm font-black text-amber-900">⏳ Confirme sua reserva</h3>
                        <p className="text-xs text-amber-800 mt-0.5">
                            Toque em "Confirmar" para avisar a administração que você vai usar o espaço.
                        </p>
                    </div>
                    {myPendingConfirmations.map(r => (
                        <div key={r.id} className="flex items-center justify-between gap-3 bg-white rounded-xl border border-amber-100 p-3">
                            <p className="text-xs font-bold text-gray-800">
                                {formatArea(r.area)} • {new Date(r.date + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })}
                            </p>
                            <button
                                onClick={() => confirmReservation(r.id)}
                                className="px-3 py-1.5 bg-green-600 text-white rounded-lg text-xs font-bold uppercase tracking-wide hover:bg-green-700 active:scale-95 transition-all"
                            >
                                Confirmar
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {/* Administração: reservas não confirmadas */}
            {unconfirmedForAdmin.length > 0 && (
                <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3">
                    <div>
                        <h3 className="text-sm font-black text-gray-900">📋 Reservas não confirmadas com lista de espera ({unconfirmedForAdmin.length})</h3>
                        <p className="text-xs text-gray-500 mt-0.5">
                            Reservas sem confirmação com pessoas na lista de espera. Entre em contato com o morador e confirme ou cancele (ao cancelar, a vaga passa para o 1º da fila).
                        </p>
                    </div>
                    {unconfirmedForAdmin.map(r => {
                        const queue = waitlist.filter(w => w.date === r.date && w.area === r.area).length;
                        const hours = hoursSince(r.confirmationRequestedAt);
                        return (
                            <div key={r.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-gray-100 bg-gray-50 p-3">
                                <div>
                                    <p className="text-xs font-bold text-gray-800">
                                        Casa {r.houseNumber} • {r.userName.split(' ')[0]} — {formatArea(r.area)} • {new Date(r.date + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })}
                                    </p>
                                    <p className={`text-[11px] mt-0.5 ${hours >= 48 ? 'text-red-600 font-bold' : 'text-gray-500'}`}>
                                        Aviso enviado há {hours < 1 ? 'menos de 1h' : `${hours}h`}
                                        {queue > 0 && <span className="text-indigo-600 font-bold"> • {queue} na lista de espera</span>}
                                    </p>
                                </div>
                                <div className="flex gap-2 shrink-0">
                                    <button
                                        onClick={() => confirmReservation(r.id)}
                                        className="px-3 py-1.5 bg-green-600 text-white rounded-lg text-[11px] font-bold uppercase tracking-wide hover:bg-green-700 active:scale-95 transition-all"
                                    >
                                        Confirmar
                                    </button>
                                    <button
                                        onClick={() => handleCancelClick(r)}
                                        className="px-3 py-1.5 bg-red-50 text-red-600 rounded-lg text-[11px] font-bold uppercase tracking-wide hover:bg-red-100 active:scale-95 transition-all"
                                    >
                                        Cancelar
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            <div className="flex flex-col lg:flex-row gap-8">
                {/* Calendar Grid */}
                <CalendarGrid
                    currentDate={currentDate}
                    selectedDate={selectedDate}
                    reservations={reservations}
                    currentUser={currentUser}
                    onPrevMonth={handlePrevMonth}
                    onNextMonth={handleNextMonth}
                    onSelectDate={setSelectedDate}
                />

                {/* Sidebar / Details Panel */}
                <div className="w-full lg:w-96" ref={detailsRef}>
                    <FacilityList
                        selectedDate={selectedDate}
                        dateReservations={selectedDate ? getReservationsForDate(selectedDate) : []}
                        currentUser={currentUser}
                        onReserve={handleReserve}
                        onCancel={handleCancelClick}
                        isDateDisabled={isDateDisabled}
                        dateWaitlist={selectedDate ? getWaitlistForDate(selectedDate) : []}
                        onJoinWaitlist={handleJoinWaitlist}
                        onLeaveWaitlist={leaveWaitlist}
                        onConfirm={(r) => confirmReservation(r.id)}
                    />
                </div>
            </div>

            <ConfirmModal
                isOpen={!!reservationToCancel}
                onClose={() => setReservationToCancel(null)}
                onConfirm={confirmCancel}
                title="Cancelar Reserva"
                message={reservationToCancel && getWaitlistForDate(new Date(reservationToCancel.date + 'T12:00:00')).some(w => w.area === reservationToCancel.area)
                    ? "Tem certeza que deseja cancelar esta reserva? Há pessoas na lista de espera: a vaga passará automaticamente para a próxima da fila."
                    : "Tem certeza que deseja cancelar esta reserva? Esta ação não pode ser desfeita."}
                confirmText="Sim, Cancelar"
                cancelText="Não, Manter"
            />

            <AdminReservationModal
                isOpen={isAdminModalOpen}
                onClose={() => setIsAdminModalOpen(false)}
                onConfirm={handleAdminConfirm}
            />
        </div>
    );
};

export default Reservations;
