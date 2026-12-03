import { FaUserTie } from 'react-icons/fa6';

export default function AboutPortraitPlaceholder({ className = '', label = 'Profile photo placeholder' }: {
    className?: string;
    label?: string;
}) {
    return (
        <div role="img" aria-label={label} className={`relative grid place-items-center overflow-hidden bg-gradient-to-br from-violet-100 via-fuchsia-50 to-amber-100 ${className}`}>
            <div className="absolute -left-8 -top-8 h-40 w-40 rounded-full bg-white/50 blur-2xl" />
            <div className="absolute -bottom-12 -right-8 h-48 w-48 rounded-full bg-violet-300/40 blur-2xl" />
            <FaUserTie aria-hidden="true" className="relative h-3/4 max-h-72 w-auto text-violet-500"/>
            <span className="absolute bottom-4 rounded-full border border-white/70 bg-white/75 px-3 py-1 text-[10px] font-bold uppercase tracking-[.18em] text-violet-800 backdrop-blur">Your portrait</span>
        </div>
    );
}
